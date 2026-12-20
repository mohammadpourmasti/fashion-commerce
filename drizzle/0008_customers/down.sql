-- Reverts 0008_customers. The guards abort the transaction while any customer or session exists.

SELECT fc_assert_table_empty('customer_sessions');
DROP TABLE customer_sessions;

SELECT fc_assert_table_empty('customers');
DROP TABLE customers;
