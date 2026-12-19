-- Reverts 0006_orders. Each DROP TABLE is preceded by a guard that aborts the whole transaction if
-- the table still holds rows, so this only succeeds before any order or payment setting exists.

DROP FUNCTION inventory_sell_hold(uuid, uuid, text);
DROP FUNCTION inventory_release_hold(uuid);
DROP FUNCTION inventory_keep_hold(uuid);
DROP FUNCTION inventory_hold(uuid, uuid[], integer[], integer);
DROP FUNCTION inventory_settle_partial(uuid);
DROP FUNCTION inventory_release_expired(uuid[]);

SELECT fc_assert_table_empty('stock_holds');
DROP TABLE stock_holds;

SELECT fc_assert_table_empty('order_lines');
DROP TABLE order_lines;

SELECT fc_assert_table_empty('orders');
DROP TABLE orders;

SELECT fc_assert_table_empty('payment_settings');
DROP TABLE payment_settings;
