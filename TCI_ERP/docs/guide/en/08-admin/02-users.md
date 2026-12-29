---
id: admin-users
title: Users and roles
roles: [admin]
pages: ["/admin"]
order: 2
---

## When to use it

A new colleague, a change of duties, a forgotten password, a lockout.

## Steps

1. {{ui:nav.admin}} › {{ui:admin.tabs.users}}.

{{shot:admin-users}}

2. Roles: tick one or several. The client role is never combined with another. A user works in one role at a time and switches through the workspaces — unless you joined the roles.

   **{{ui:admin.roleGrouping.title}}** (the card above the list): {{ui:admin.roleGrouping.options.separate.title}}, {{ui:admin.roleGrouping.options.credit.title}} or {{ui:admin.roleGrouping.options.underwriting.title}}. In a small team join the jobs: a person then acts in all the roles they hold in the joined block, in one workspace. Where roles are missing, tick in the dialog who should get them.
3. A credit analyst may be marked "senior" — they set group ratings and approve internal country categories.
4. The person's manager, ban and unban, password reset (the user changes the temporary password at sign-in).
5. {{ui:provisioning.createUser}} makes a new user. The temporary password is shown once — hand it over safely. A client is easier to invite from the policyholder’s card, tab {{ui:entities.tabs.access}}.
6. **Somebody leaves.** Let them hand their tasks over first, in {{ui:nav.agenda}}. Then choose {{ui:provisioning.disable}} in their menu: access closes at once. If tasks are left, a dialog opens where you choose a colleague for each department; the same dialog is in the menu — {{ui:admin.handOver.action}}. Validation steps are not handed on: another person with the authority answers them.

## Result

The user sees the workspaces of their roles.

## Common mistakes

- **Giving yourself a business role to "fix" something.** Business actions belong to the departments: that is what keeps the four-eyes rule.
