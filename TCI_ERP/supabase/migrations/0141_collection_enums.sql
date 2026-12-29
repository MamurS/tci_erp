-- 0141_collection_enums.sql
--
-- What: the Agenda types of debt collection: a paid claim nobody is collecting
--       on, a step that is due, a limitation period running out.
-- Why:  a new enum value cannot be used in the transaction that adds it; 0142
--       uses them.

alter type tci.task_type add value if not exists 'collection_to_open';
alter type tci.task_type add value if not exists 'collection_step_due';
alter type tci.task_type add value if not exists 'collection_limitation';
