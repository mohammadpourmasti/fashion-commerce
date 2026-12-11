-- Reverts 0005_discounts. The guard aborts the transaction if any discount exists.

SELECT fc_assert_table_empty('discounts');
DROP TABLE discounts;
