---
id: admin-incident
title: Break-in, leak, outage: what the administrator does
roles: [admin]
order: 6
---

## When to use it

Somebody else signed in to an account, an employee took data away, the system is down. The full plan with roles, deadlines and ready letters is with the owner of the system, on paper.

## Steps

1. Call the person who leads the response. Write down the time and what you saw.
2. {{ui:nav.admin}} › {{ui:admin.tabs.security}}: press {{ui:admin.security.sessions.revoke}} for the person.
3. {{ui:nav.admin}} › {{ui:admin.tabs.users}}: choose {{ui:provisioning.resetPassword}} in the person's menu. This is the step that closes the data **at once**, even in a window already open.
4. In the same menu choose {{ui:provisioning.disable}}, so the person cannot sign in again.
5. {{ui:nav.admin}} › {{ui:admin.tabs.security}} › {{ui:accessLog.title}}: see what was opened, printed and exported.
6. Check whether new accounts or roles have appeared.
7. Give what you found to the person who leads. Wrong decisions and payments are undone by the departments.

## Result

The outsider sees nothing more, the traces are kept, and the size of the case is known.

## Common mistakes

- **Only disabling the account.** A sign-in already open lives for up to an hour. All three actions are needed.
- **Deleting records or files.** They are needed for the review.
- **Signing in to the broken account to have a look.** The outsider's traces would mix with yours.
