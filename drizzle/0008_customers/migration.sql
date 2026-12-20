-- 0008_customers: shoppers who sign in with a code texted to their mobile number (ADR-050).
--
-- Additive only. Customers are not staff: they have their own tables and their own cookie, so a
-- shopper's session can never open the Command Center and a staff session is never a shopper's.
--
--   * customers: one row per mobile number that has signed in. The number was proved with a code.
--   * customer_sessions: a signed-in browser. Only the SHA-256 of the 256-bit token is kept.

CREATE TABLE customers (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  phone         text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customers_phone_format CHECK (phone ~ '^09[0-9]{9}$'),
  CONSTRAINT customers_phone_unique UNIQUE (phone)
);

CREATE TABLE customer_sessions (
  id           uuid PRIMARY KEY DEFAULT uuidv7(),
  customer_id  uuid NOT NULL REFERENCES customers (id) ON DELETE RESTRICT,
  token_hash   text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz,
  CONSTRAINT customer_sessions_token_hash_format CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT customer_sessions_token_hash_unique UNIQUE (token_hash)
);
CREATE INDEX customer_sessions_customer_idx ON customer_sessions (customer_id);

SELECT fc_app_grant('customers', 'SELECT, INSERT, UPDATE');
SELECT fc_app_grant('customer_sessions', 'SELECT, INSERT, UPDATE');
