-- 0147_payment_permit_enums.sql
--
-- What: two department roles — `general_director` and `finance_director` (the
--       CFO or chief accountant) — and the Agenda types of a payment permit.
-- Why:  a new enum value cannot be used in the transaction that adds it; 0148
--       uses them.

alter type tci.user_role add value if not exists 'general_director' after 'information_manager';
alter type tci.user_role add value if not exists 'finance_director' after 'general_director';

alter type tci.task_type add value if not exists 'payment_permit_general';
alter type tci.task_type add value if not exists 'payment_permit_finance';
alter type tci.task_type add value if not exists 'payment_permit_answered';
