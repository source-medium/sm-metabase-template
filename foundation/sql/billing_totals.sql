WITH
-- @include billing_states
-- Every charge in each state, before the list's limit.
SELECT billing_state, charge_currency_code AS currency, COUNT(*) AS charges, SUM(charge_amount) AS amount_due
FROM states GROUP BY billing_state, currency ORDER BY billing_state, charges DESC, currency
