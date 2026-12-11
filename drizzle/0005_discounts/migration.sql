-- 0005_discounts: rule-based discounts (commerce) (ADR-044).
--
-- Additive only: one new table, nothing existing changes.
--
--   * A discount takes a percentage or a fixed amount off the price, on everything, one category
--     (with its subcategories) or one product, optionally between two moments and optionally only
--     with a code. Without a code it applies by itself. Discounts never stack: the best one wins.
--   * The application role may read, insert and update, never delete: a discount is paused.

CREATE TABLE discounts (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  name        text NOT NULL,
  code        text,
  kind        text NOT NULL,
  value       bigint NOT NULL,
  scope       text NOT NULL,
  category_id uuid REFERENCES categories (id) ON DELETE RESTRICT,
  product_id  uuid REFERENCES products (id) ON DELETE RESTRICT,
  starts_at   timestamptz,
  ends_at     timestamptz,
  status      text NOT NULL DEFAULT 'active',
  version     integer NOT NULL DEFAULT 1,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT discounts_name_length CHECK (length(name) BETWEEN 1 AND 120),
  CONSTRAINT discounts_code_unique UNIQUE (code),
  CONSTRAINT discounts_code_format CHECK (code IS NULL OR code ~ '^[A-Z0-9_-]{3,24}$'),
  CONSTRAINT discounts_kind_valid CHECK (kind IN ('percent', 'amount')),
  CONSTRAINT discounts_value_range CHECK (
    (kind = 'percent' AND value BETWEEN 1 AND 90) OR (kind = 'amount' AND value > 0 AND value <= 1000000000000000)
  ),
  CONSTRAINT discounts_scope_target CHECK (
    (scope = 'all' AND category_id IS NULL AND product_id IS NULL)
    OR (scope = 'category' AND category_id IS NOT NULL AND product_id IS NULL)
    OR (scope = 'product' AND product_id IS NOT NULL AND category_id IS NULL)
  ),
  CONSTRAINT discounts_dates_ordered CHECK (starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at),
  CONSTRAINT discounts_status_valid CHECK (status IN ('active', 'paused')),
  CONSTRAINT discounts_version_positive CHECK (version > 0)
);

SELECT fc_app_grant('discounts', 'SELECT, INSERT, UPDATE');
