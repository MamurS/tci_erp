---
id: commercial-premium
title: Premium accounts
roles: [commercial_underwriter, sales, admin]
pages: ["/premium", "/premium/statements/:statementId", "/premium/statements/:statementId/print"]
order: 12
---

## When to use it

See who owes premium and how much, bill additional premium, and agree the account with the policyholder.

## What is on the screen

| Tab | What it shows |
|---|---|
| {{ui:receivables.views.debtors}} | what each policyholder owes and how many days it is late |
| {{ui:receivables.views.bills}} | every unpaid bill, the oldest first |
| {{ui:receivables.views.additional}} | premium earned above what was billed |
| {{ui:receivables.views.statements}} | reconciliation statements and the answers to them |
| {{ui:receivables.views.payments}} | the import of bank statements, for commercial underwriting |

Commercial underwriting issues invoices and records payments. Sales sees the debts, records contacts with the policyholder and their answer on paper.

## Chase a debt

1. {{ui:receivables.views.debtors}} → press the policyholder's row.
2. {{ui:receivables.followup.open}}: how you contacted them, what was agreed, the day they promised to pay.
3. If nothing is paid by that day, a task appears in the Agenda.

## Bill additional premium

The minimum premium is paid by the schedule. When the declarations earn more, the difference appears on {{ui:receivables.views.additional}}. Press {{ui:premium.actions.invoice}} and enter the invoice number and the day to pay by.

## Agree the account

1. {{ui:receivables.views.statements}} → {{ui:receivables.statements.prepare}}.
2. Choose the policyholder and the period. Every bill, payment and the balance show at once.
3. {{ui:receivables.issue.submit}}. The statement appears in their portal, and can be printed.

If the policyholder disagrees, they say what differs and you get a task. Resolve it, withdraw the statement and prepare a new one.

## Common mistakes

- **Looking for a refund below the minimum premium.** The minimum is not returned. What is returned is the premium of an annulled policy, and money left over after a bill is cancelled.
- **Preparing a second statement while the first is open.** Only one statement per currency can wait for an answer.
