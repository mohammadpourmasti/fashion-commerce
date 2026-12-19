-- Reverts 0007_phone_checks. The guards abort the transaction while any code or payment setting exists.

SELECT fc_assert_table_empty('phone_codes');
DROP TABLE phone_codes;

-- Both columns hold a value in every row, so these refuse while a payment setting exists.
SELECT fc_assert_column_empty('payment_settings', 'verify_phone');
SELECT fc_assert_column_empty('payment_settings', 'notify_phone');
ALTER TABLE payment_settings
  DROP CONSTRAINT payment_settings_notify_phone_format,
  DROP COLUMN verify_phone,
  DROP COLUMN notify_phone;
