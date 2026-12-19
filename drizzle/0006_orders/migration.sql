-- 0006_orders: card-to-card orders (commerce) and stock holds (inventory) (ADR-048).
--
-- Additive only: new tables and functions, nothing existing changes.
--
--   * payment_settings: one row, the card shoppers are asked to pay to, the shipping fee and
--     whether ordering is open. Edited in the Command Center.
--   * orders / order_lines: what a shopper ordered, at the prices they saw. The shopper reaches
--     their order with a secret link; only the link's SHA-256 is stored.
--   * stock_holds: pieces kept aside for an order. A hold has an end time until the shopper says
--     they have paid; it is released when the order is cancelled or the time runs out, and becomes
--     a sale when staff confirm the payment. The application role may only read holds; every change
--     goes through the owner-owned functions below, which lock stock_levels rows in variant order.
--   * A sale is recorded in stock_movements as an 'adjustment' whose note names the order.

CREATE TABLE payment_settings (
  id             boolean PRIMARY KEY DEFAULT true,
  card_number    text NOT NULL,
  holder_name    text NOT NULL,
  bank_name      text NOT NULL DEFAULT '',
  shipping_minor bigint NOT NULL DEFAULT 0,
  contact        text NOT NULL DEFAULT '',
  enabled        boolean NOT NULL DEFAULT false,
  version        integer NOT NULL DEFAULT 1,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_settings_single_row CHECK (id),
  CONSTRAINT payment_settings_card_format CHECK (card_number ~ '^[0-9]{16}$'),
  CONSTRAINT payment_settings_holder_length CHECK (length(holder_name) BETWEEN 1 AND 120),
  CONSTRAINT payment_settings_bank_length CHECK (length(bank_name) <= 120),
  CONSTRAINT payment_settings_contact_length CHECK (length(contact) <= 200),
  CONSTRAINT payment_settings_contact_when_open CHECK (NOT enabled OR length(contact) > 0),
  CONSTRAINT payment_settings_shipping_range CHECK (shipping_minor BETWEEN 0 AND 1000000000000000)
);

SELECT fc_app_grant('payment_settings', 'SELECT, INSERT, UPDATE');

CREATE TABLE orders (
  id                uuid PRIMARY KEY DEFAULT uuidv7(),
  number            bigint GENERATED ALWAYS AS IDENTITY (START WITH 1001),
  token_hash        text NOT NULL,
  status            text NOT NULL DEFAULT 'awaiting_payment',
  customer_name     text NOT NULL,
  phone             text NOT NULL,
  city              text NOT NULL,
  address           text NOT NULL,
  postal_code       text NOT NULL,
  note              text NOT NULL DEFAULT '',
  subtotal_minor    bigint NOT NULL,
  shipping_minor    bigint NOT NULL,
  total_minor       bigint NOT NULL,
  payment_reference text NOT NULL DEFAULT '',
  expires_at        timestamptz NOT NULL,
  version           integer NOT NULL DEFAULT 1,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT orders_number_unique UNIQUE (number),
  CONSTRAINT orders_token_hash_unique UNIQUE (token_hash),
  CONSTRAINT orders_token_hash_format CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT orders_status_valid CHECK (status IN ('awaiting_payment', 'payment_review', 'confirmed', 'shipped', 'cancelled')),
  CONSTRAINT orders_name_length CHECK (length(customer_name) BETWEEN 1 AND 120),
  CONSTRAINT orders_phone_format CHECK (phone ~ '^09[0-9]{9}$'),
  CONSTRAINT orders_city_length CHECK (length(city) BETWEEN 1 AND 120),
  CONSTRAINT orders_address_length CHECK (length(address) BETWEEN 1 AND 500),
  CONSTRAINT orders_postal_code_format CHECK (postal_code ~ '^[0-9]{10}$'),
  CONSTRAINT orders_note_length CHECK (length(note) <= 500),
  CONSTRAINT orders_reference_length CHECK (length(payment_reference) <= 40),
  CONSTRAINT orders_amounts CHECK (subtotal_minor > 0 AND shipping_minor >= 0 AND total_minor = subtotal_minor + shipping_minor)
);
CREATE INDEX orders_status_idx ON orders (status, created_at DESC);
CREATE INDEX orders_phone_idx ON orders (phone, status);

SELECT fc_app_grant('orders', 'SELECT, INSERT, UPDATE');

CREATE TABLE order_lines (
  order_id   uuid NOT NULL REFERENCES orders (id) ON DELETE RESTRICT,
  line       smallint NOT NULL,
  variant_id uuid NOT NULL REFERENCES variants (id) ON DELETE RESTRICT,
  sku        text NOT NULL,
  name_fa    text NOT NULL,
  name_en    text NOT NULL,
  options_fa text NOT NULL DEFAULT '',
  options_en text NOT NULL DEFAULT '',
  quantity   integer NOT NULL,
  unit_minor bigint NOT NULL,
  CONSTRAINT order_lines_pkey PRIMARY KEY (order_id, line),
  CONSTRAINT order_lines_variant_unique UNIQUE (order_id, variant_id),
  CONSTRAINT order_lines_quantity_range CHECK (quantity BETWEEN 1 AND 10),
  CONSTRAINT order_lines_unit_range CHECK (unit_minor > 0 AND unit_minor <= 1000000000000000)
);

SELECT fc_app_grant('order_lines', 'SELECT, INSERT');

-- ---------------------------------------------------------------------------
-- Stock holds (inventory). `reference` is the holder's id (an order); inventory does not know orders.
-- ---------------------------------------------------------------------------

CREATE TABLE stock_holds (
  reference  uuid NOT NULL,
  variant_id uuid NOT NULL,
  location   text NOT NULL DEFAULT 'main',
  quantity   integer NOT NULL,
  state      text NOT NULL DEFAULT 'held',
  expires_at timestamptz,
  CONSTRAINT stock_holds_pkey PRIMARY KEY (reference, variant_id, location),
  CONSTRAINT stock_holds_level_fk FOREIGN KEY (variant_id, location) REFERENCES stock_levels (variant_id, location) ON DELETE RESTRICT,
  CONSTRAINT stock_holds_quantity_positive CHECK (quantity > 0),
  CONSTRAINT stock_holds_state_valid CHECK (state IN ('held', 'released', 'sold'))
);
CREATE INDEX stock_holds_variant_idx ON stock_holds (variant_id, location) WHERE state = 'held';

SELECT fc_app_grant('stock_holds', 'SELECT');

-- Releases holds on these variants whose time has run out.
CREATE FUNCTION inventory_release_expired(p_variants uuid[]) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  PERFORM 1 FROM stock_levels
   WHERE location = 'main' AND variant_id = ANY (p_variants)
   ORDER BY variant_id FOR UPDATE;
  WITH gone AS (
    UPDATE stock_holds SET state = 'released'
     WHERE location = 'main' AND variant_id = ANY (p_variants)
       AND state = 'held' AND expires_at < now()
    RETURNING variant_id, quantity
  ), freed AS (
    SELECT variant_id, sum(quantity)::integer AS quantity FROM gone GROUP BY variant_id
  )
  UPDATE stock_levels l SET reserved = l.reserved - f.quantity, updated_at = now()
    FROM freed f
   WHERE l.variant_id = f.variant_id AND l.location = 'main';
END
$$;

-- A hold is all or nothing for its whole life. Expiry releases rows variant by variant, so a
-- reference can be left with some rows held and some released: this gives the rest back, and the
-- caller then treats the reference as not held. Internal: the application role cannot call it.
CREATE FUNCTION inventory_settle_partial(p_reference uuid) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  PERFORM 1 FROM stock_levels
   WHERE location = 'main' AND variant_id IN (SELECT variant_id FROM stock_holds WHERE reference = p_reference)
   ORDER BY variant_id FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM stock_holds WHERE reference = p_reference AND state = 'released') THEN
    RETURN;
  END IF;
  WITH gone AS (
    UPDATE stock_holds SET state = 'released'
     WHERE reference = p_reference AND state = 'held'
    RETURNING variant_id, quantity
  )
  UPDATE stock_levels l SET reserved = l.reserved - g.quantity, updated_at = now()
    FROM gone g
   WHERE l.variant_id = g.variant_id AND l.location = 'main';
END
$$;

-- Keeps pieces aside for p_reference, all of them or none. False when there are not enough.
-- p_minutes is how long the hold lasts; null means until it is released or sold.
CREATE FUNCTION inventory_hold(p_reference uuid, p_variants uuid[], p_quantities integer[], p_minutes integer) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  enough integer;
BEGIN
  IF coalesce(cardinality(p_variants), 0) = 0 OR cardinality(p_variants) <> cardinality(p_quantities)
     OR EXISTS (SELECT 1 FROM unnest(p_quantities) q WHERE q IS NULL OR q < 1)
     OR (SELECT count(DISTINCT v) FROM unnest(p_variants) v) <> cardinality(p_variants) THEN
    RAISE EXCEPTION 'inventory_hold: invalid items' USING ERRCODE = '22023';
  END IF;

  PERFORM inventory_release_expired(p_variants);
  PERFORM inventory_settle_partial(p_reference);

  IF EXISTS (SELECT 1 FROM stock_holds WHERE reference = p_reference AND state = 'sold') THEN
    RETURN false;
  END IF;
  IF EXISTS (SELECT 1 FROM stock_holds WHERE reference = p_reference AND state = 'held') THEN
    RETURN true;
  END IF;

  SELECT count(*) INTO enough
    FROM unnest(p_variants, p_quantities) AS wanted (variant_id, quantity)
    JOIN stock_levels l ON l.variant_id = wanted.variant_id AND l.location = 'main'
   WHERE l.on_hand - l.reserved >= wanted.quantity;
  IF enough <> cardinality(p_variants) THEN
    RETURN false;
  END IF;

  UPDATE stock_levels l SET reserved = l.reserved + wanted.quantity, updated_at = now()
    FROM unnest(p_variants, p_quantities) AS wanted (variant_id, quantity)
   WHERE l.variant_id = wanted.variant_id AND l.location = 'main';
  INSERT INTO stock_holds (reference, variant_id, location, quantity, state, expires_at)
    SELECT p_reference, wanted.variant_id, 'main', wanted.quantity, 'held',
           CASE WHEN p_minutes IS NULL THEN NULL ELSE now() + make_interval(mins => p_minutes) END
      FROM unnest(p_variants, p_quantities) AS wanted (variant_id, quantity)
  ON CONFLICT (reference, variant_id, location)
    DO UPDATE SET state = 'held', quantity = excluded.quantity, expires_at = excluded.expires_at;
  RETURN true;
END
$$;

-- Takes the end time off a hold. False when the hold is no longer there.
CREATE FUNCTION inventory_keep_hold(p_reference uuid) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  PERFORM inventory_settle_partial(p_reference);
  UPDATE stock_holds SET expires_at = NULL WHERE reference = p_reference AND state = 'held';
  RETURN FOUND;
END
$$;

-- Gives held pieces back.
CREATE FUNCTION inventory_release_hold(p_reference uuid) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  PERFORM 1 FROM stock_levels
   WHERE location = 'main' AND variant_id IN (SELECT variant_id FROM stock_holds WHERE reference = p_reference)
   ORDER BY variant_id FOR UPDATE;
  WITH gone AS (
    UPDATE stock_holds SET state = 'released'
     WHERE reference = p_reference AND state = 'held'
    RETURNING variant_id, quantity
  )
  UPDATE stock_levels l SET reserved = l.reserved - g.quantity, updated_at = now()
    FROM gone g
   WHERE l.variant_id = g.variant_id AND l.location = 'main';
END
$$;

-- Turns a hold into a sale: the pieces leave the stock, with one movement each. False when nothing is held.
CREATE FUNCTION inventory_sell_hold(p_reference uuid, p_actor_user_id uuid, p_note text) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  held stock_holds%ROWTYPE;
  remaining integer;
  sold boolean := false;
BEGIN
  PERFORM inventory_settle_partial(p_reference);
  FOR held IN
    UPDATE stock_holds SET state = 'sold', expires_at = NULL
     WHERE reference = p_reference AND state = 'held'
    RETURNING *
  LOOP
    UPDATE stock_levels SET on_hand = on_hand - held.quantity, reserved = reserved - held.quantity, updated_at = now()
     WHERE variant_id = held.variant_id AND location = held.location
    RETURNING on_hand INTO remaining;
    INSERT INTO stock_movements (variant_id, location, kind, delta_on_hand, on_hand_after, idempotency_key, actor_user_id, note)
      VALUES (held.variant_id, held.location, 'adjustment', -held.quantity, remaining,
              'sale:' || p_reference || ':' || held.variant_id, p_actor_user_id, left(coalesce(p_note, ''), 500));
    sold := true;
  END LOOP;
  RETURN sold;
END
$$;

REVOKE ALL ON FUNCTION inventory_release_expired(uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION inventory_settle_partial(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION inventory_hold(uuid, uuid[], integer[], integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION inventory_keep_hold(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION inventory_release_hold(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION inventory_sell_hold(uuid, uuid, text) FROM PUBLIC;
SELECT fc_app_grant_execute('inventory_release_expired(uuid[])');
SELECT fc_app_grant_execute('inventory_hold(uuid, uuid[], integer[], integer)');
SELECT fc_app_grant_execute('inventory_keep_hold(uuid)');
SELECT fc_app_grant_execute('inventory_release_hold(uuid)');
SELECT fc_app_grant_execute('inventory_sell_hold(uuid, uuid, text)');
