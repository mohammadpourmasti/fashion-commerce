-- Reverts 0004_pricing_inventory. Each DROP TABLE is preceded by a guard that aborts the whole
-- transaction if the table still holds rows, so this only succeeds before any price or stock exists.

DROP FUNCTION inventory_set_on_hand(uuid, text, integer, text, text, uuid, text, integer);

SELECT fc_assert_table_empty('stock_movements');
DROP TABLE stock_movements;

SELECT fc_assert_table_empty('stock_levels');
DROP TABLE stock_levels;

SELECT fc_assert_table_empty('variant_prices');
DROP TABLE variant_prices;

DROP FUNCTION fc_app_grant_execute(regprocedure);
