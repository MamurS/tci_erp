-- 0131_early_warning_enum.sql
--
-- What: the Agenda type of the early warning: a buyer we cover shows signs of
--       getting worse and nobody has looked yet.
-- Why:  a new enum value cannot be used in the transaction that adds it; 0132
--       uses it.

alter type tci.task_type add value if not exists 'buyer_early_warning';
