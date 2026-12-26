-- 0123_receivable_enums.sql
--
-- What: the Agenda types of premium settlements and a payment kind: money
--       returned to the policyholder.
-- Why:  a new enum value cannot be used in the transaction that adds it, so
--       they come first and 0124 uses them.

alter type tci.task_type add value if not exists 'additional_premium_due';
alter type tci.task_type add value if not exists 'premium_promise_broken';
alter type tci.task_type add value if not exists 'premium_statement_disputed';
alter type tci.premium_payment_kind add value if not exists 'refund';
