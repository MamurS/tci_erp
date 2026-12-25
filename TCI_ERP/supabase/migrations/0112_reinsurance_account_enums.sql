-- 0112_reinsurance_account_enums.sql
--
-- What: the three Agenda types of the settlement with reinsurers.
-- Why:  a new enum value cannot be used in the transaction that adds it, so
--       the values come first and 0113 uses them.

alter type tci.task_type add value if not exists 'reinsurance_account_due';
alter type tci.task_type add value if not exists 'reinsurance_payment_due';
alter type tci.task_type add value if not exists 'reinsurance_treaty_ending';
