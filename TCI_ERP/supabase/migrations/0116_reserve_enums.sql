-- 0116_reserve_enums.sql
--
-- What: the Agenda type of the quarterly calculation of reserves.
-- Why:  a new enum value cannot be used in the transaction that adds it, so
--       it comes first and 0117 uses it.

alter type tci.task_type add value if not exists 'reserve_valuation_due';
