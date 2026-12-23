-- 0101_endorsement_renewal_enums.sql
--
-- What: the two Agenda types of policy endorsements and renewals.
-- Why:  a new enum value cannot be used in the transaction that adds it, so
--       the values come first and 0102 / 0103 use them.

alter type tci.task_type add value if not exists 'endorsement_answered';
alter type tci.task_type add value if not exists 'policy_renewal_due';
