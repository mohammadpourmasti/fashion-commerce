-- 0004_pricing_inventory: variant prices (commerce) and stock (inventory) (ADR-042).
--
-- Additive only: new tables and functions, nothing existing changes.
--
--   * variant_prices: one price per variant and currency, in integer minor units (ADR-007,
--     ADR-021). `compare_at_minor` is the earlier price shown struck through; when set it must be
--     higher than the price. The application role may read, insert and update, never delete.
--   * stock_levels / stock_movements: an append-only ledger and its projection (ADR-019). The
--     application role may only read them; every change goes through inventory_set_on_hand(), an
--     owner-owned SECURITY DEFINER function with a fixed search_path, which locks the level row,
--     records the movement and updates the level in one transaction. A repeated idempotency key
--     returns the first result and changes nothing.
--   * One location for now ('main'); more locations, reservations and transfers come later.
--   * movements name the acting user by id only: no module references identity's tables (ADR-015).

-- ---------------------------------------------------------------------------
-- Helper: grant EXECUTE on a function to the application role (fc_app_grant covers tables only)
-- ---------------------------------------------------------------------------

CREATE FUNCTION fc_app_grant_execute(fn regprocedure) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  app_role text := nullif(current_setting('app.role', true), '');
BEGIN
  IF app_role IS NULL THEN
    RETURN;
  END IF;
  EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %I', fn, app_role);
END
$$;

REVOKE ALL ON FUNCTION fc_app_grant_execute(regprocedure) FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- Prices (commerce)
-- ---------------------------------------------------------------------------

CREATE TABLE variant_prices (
  variant_id       uuid NOT NULL REFERENCES variants (id) ON DELETE RESTRICT,
  currency         text NOT NULL,
  amount_minor     bigint NOT NULL,
  compare_at_minor bigint,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT variant_prices_pkey PRIMARY KEY (variant_id, currency),
  CONSTRAINT variant_prices_currency_format CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT variant_prices_amount_positive CHECK (amount_minor > 0 AND amount_minor <= 1000000000000000),
  CONSTRAINT variant_prices_compare_at_higher CHECK (compare_at_minor IS NULL OR (compare_at_minor > amount_minor AND compare_at_minor <= 1000000000000000))
);

SELECT fc_app_grant('variant_prices', 'SELECT, INSERT, UPDATE');

-- ---------------------------------------------------------------------------
-- Stock (inventory)
-- ---------------------------------------------------------------------------

CREATE TABLE stock_levels (
  variant_id uuid NOT NULL REFERENCES variants (id) ON DELETE RESTRICT,
  location   text NOT NULL DEFAULT 'main',
  on_hand    integer NOT NULL DEFAULT 0,
  reserved   integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT stock_levels_pkey PRIMARY KEY (variant_id, location),
  CONSTRAINT stock_levels_location_format CHECK (location ~ '^[a-z][a-z0-9_-]{0,31}$'),
  CONSTRAINT stock_levels_on_hand_range CHECK (on_hand BETWEEN 0 AND 1000000),
  CONSTRAINT stock_levels_reserved_range CHECK (reserved >= 0 AND reserved <= on_hand)
);

CREATE TABLE stock_movements (
  id              uuid PRIMARY KEY DEFAULT uuidv7(),
  variant_id      uuid NOT NULL,
  location        text NOT NULL,
  kind            text NOT NULL,
  delta_on_hand   integer NOT NULL,
  on_hand_after   integer NOT NULL,
  idempotency_key text NOT NULL,
  actor_user_id   uuid,
  note            text NOT NULL DEFAULT '',
  occurred_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT stock_movements_level_fk FOREIGN KEY (variant_id, location) REFERENCES stock_levels (variant_id, location) ON DELETE RESTRICT,
  CONSTRAINT stock_movements_kind_valid CHECK (kind IN ('receipt', 'adjustment', 'stocktake', 'damage', 'return')),
  CONSTRAINT stock_movements_idempotency_key_unique UNIQUE (idempotency_key),
  CONSTRAINT stock_movements_idempotency_key_format CHECK (length(idempotency_key) BETWEEN 8 AND 100),
  CONSTRAINT stock_movements_note_length CHECK (length(note) <= 500),
  CONSTRAINT stock_movements_after_range CHECK (on_hand_after BETWEEN 0 AND 1000000)
);
CREATE INDEX stock_movements_level_idx ON stock_movements (variant_id, location, occurred_at);

SELECT fc_app_grant('stock_levels', 'SELECT');
SELECT fc_app_grant('stock_movements', 'SELECT');

-- Sets the counted quantity of a variant at a location and records the difference as one movement.
-- Returns the quantity on hand afterwards and the movement's id. With an idempotency key that was
-- used before it returns that movement's result and changes nothing (variant, location and quantity
-- must match; kind, note and actor are not compared). `p_expected_on_hand`, when given, is the
-- quantity the person saw: if the stock changed since, nothing is written (FCS01), so a stale page
-- never overwrites a newer count.
CREATE FUNCTION inventory_set_on_hand(
  p_variant_id uuid,
  p_location text,
  p_quantity integer,
  p_kind text,
  p_idempotency_key text,
  p_actor_user_id uuid,
  p_note text,
  p_expected_on_hand integer
) RETURNS TABLE (on_hand integer, movement_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  previous stock_movements%ROWTYPE;
  current_on_hand integer;
  current_reserved integer;
  new_id uuid;
BEGIN
  IF p_kind NOT IN ('receipt', 'adjustment', 'stocktake', 'damage', 'return') THEN
    RAISE EXCEPTION 'inventory_set_on_hand: unknown kind' USING ERRCODE = '22023';
  END IF;
  IF p_quantity IS NULL OR p_quantity < 0 OR p_quantity > 1000000 THEN
    RAISE EXCEPTION 'inventory_set_on_hand: quantity out of range' USING ERRCODE = '22003';
  END IF;

  -- The level row exists before it is locked, so two first counts of one variant cannot both insert it.
  INSERT INTO stock_levels (variant_id, location) VALUES (p_variant_id, coalesce(p_location, 'main'))
    ON CONFLICT (variant_id, location) DO NOTHING;
  SELECT l.on_hand, l.reserved INTO current_on_hand, current_reserved
    FROM stock_levels l
   WHERE l.variant_id = p_variant_id AND l.location = coalesce(p_location, 'main')
   FOR UPDATE;

  -- Checked after the lock: a retry of the same request waits for the first one, then sees it.
  SELECT * INTO previous FROM stock_movements m WHERE m.idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF previous.variant_id <> p_variant_id OR previous.location <> coalesce(p_location, 'main') OR previous.on_hand_after <> p_quantity THEN
      RAISE EXCEPTION 'inventory_set_on_hand: idempotency key reused for another change' USING ERRCODE = '23505';
    END IF;
    RETURN QUERY SELECT previous.on_hand_after, previous.id;
    RETURN;
  END IF;

  IF p_expected_on_hand IS NOT NULL AND p_expected_on_hand <> current_on_hand THEN
    RAISE EXCEPTION 'inventory_set_on_hand: stock changed since it was read' USING ERRCODE = 'FCS01';
  END IF;
  IF p_quantity < current_reserved THEN
    RAISE EXCEPTION 'inventory_set_on_hand: below reserved quantity' USING ERRCODE = '23514';
  END IF;

  INSERT INTO stock_movements (variant_id, location, kind, delta_on_hand, on_hand_after, idempotency_key, actor_user_id, note)
    VALUES (p_variant_id, coalesce(p_location, 'main'), p_kind, p_quantity - current_on_hand, p_quantity, p_idempotency_key, p_actor_user_id, coalesce(p_note, ''))
    RETURNING id INTO new_id;
  UPDATE stock_levels SET on_hand = p_quantity, updated_at = now()
   WHERE variant_id = p_variant_id AND location = coalesce(p_location, 'main');
  RETURN QUERY SELECT p_quantity, new_id;
END
$$;

REVOKE ALL ON FUNCTION inventory_set_on_hand(uuid, text, integer, text, text, uuid, text, integer) FROM PUBLIC;
SELECT fc_app_grant_execute('inventory_set_on_hand(uuid, text, integer, text, text, uuid, text, integer)');
