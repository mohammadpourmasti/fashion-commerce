-- 0007_phone_checks: SMS codes that confirm a shopper's mobile number, and the owner's number for
-- news of new orders (ADR-049).
--
-- Additive only.
--
--   * payment_settings.notify_phone: the mobile number that gets an SMS when a shopper reports a
--     payment. Empty means nobody is told.
--   * payment_settings.verify_phone: whether a shopper must confirm their mobile number with an SMS
--     code before an order is placed.
--   * phone_codes: one row per code sent. Only a hash of the code is kept. When the right code is
--     entered the row gets the hash of a ticket the shopper's browser holds; the ticket is what an
--     order is placed with, once.

ALTER TABLE payment_settings
  ADD COLUMN notify_phone text NOT NULL DEFAULT '',
  ADD COLUMN verify_phone boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT payment_settings_notify_phone_format CHECK (notify_phone ~ '^(09[0-9]{9})?$');

CREATE TABLE phone_codes (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  phone       text NOT NULL,
  code_hash   text NOT NULL,
  attempts    smallint NOT NULL DEFAULT 0,
  ticket_hash text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  verified_at timestamptz,
  used_at     timestamptz,
  CONSTRAINT phone_codes_phone_format CHECK (phone ~ '^09[0-9]{9}$'),
  CONSTRAINT phone_codes_hash_format CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT phone_codes_ticket_format CHECK (ticket_hash IS NULL OR ticket_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT phone_codes_ticket_unique UNIQUE (ticket_hash)
);
CREATE INDEX phone_codes_phone_idx ON phone_codes (phone, created_at DESC);
CREATE INDEX phone_codes_created_idx ON phone_codes (created_at DESC);

SELECT fc_app_grant('phone_codes', 'SELECT, INSERT, UPDATE');
