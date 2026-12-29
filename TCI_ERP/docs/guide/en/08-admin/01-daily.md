---
id: admin-daily
title: A day in administration
roles: [admin]
order: 1
---

## When to use it

Daily and when colleagues ask.

## Steps

1. {{ui:nav.agenda}}: your own tasks — the reminder to update the OECD list and other technical ones.
2. {{ui:nav.admin}} › {{ui:admin.tabs.security}}: sign-in lockouts, alerts, sessions.
3. Colleagues' requests: new users, roles, password resets, unlocking.
4. Exchange rates and reference data as needed.
5. {{ui:nav.admin}} › {{ui:admin.tabs.security}} › {{ui:accessLog.title}}: after a «far more than usual» warning or a complaint, look at which records and documents the person opened, printed and exported. The company card leads there with {{ui:accessLog.whoOpened}}.
6. {{ui:nav.admin}} › {{ui:admin.tabs.security}} › {{ui:idle.section}}: the longest time without activity for everybody, clients included. Usually 30 minutes at most.

## Result

Everyone works in their roles; no account is locked without a reason.

## Common mistakes

- **Trying to "help" with a limit decision.** The administrator makes no decisions — the database refuses.
- **Taking the access log for complete proof.** It shows what a person opened in the application. Requests made to the database past the application are only in the Supabase logs. Entries older than three years are removed by themselves.
