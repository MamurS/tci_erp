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
2. {{ui:nav.admin}} › {{ui:admin.tabs.users}}: choose {{ui:provisioning.disable}} in the person's menu. The data closes **at once**, in windows already open too, and they cannot sign in again.
3. If the outsider knows the password, choose {{ui:provisioning.resetPassword}} in the same menu before you enable the account again.
4. The work must go on: choose {{ui:admin.handOver.action}} in the person's menu.
5. {{ui:nav.admin}} › {{ui:admin.tabs.security}} › {{ui:accessLog.title}}: see what was opened, printed and exported.
6. Check whether new accounts or roles have appeared.
7. Give what you found to the person who leads. Wrong decisions and payments are undone by the departments.

## Result

The outsider sees nothing more, the traces are kept, and the size of the case is known.

## Common mistakes

- **Only ending the sessions.** Whoever knows the password signs in again. Disable the account or reset the password.
- **Deleting records or files.** They are needed for the review.
- **Signing in to the broken account to have a look.** The outsider's traces would mix with yours.
