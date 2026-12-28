---
id: credit-monitoring
title: Monitoring, overdue accounts and revoking a limit
roles: [credit_underwriter, credit_analyst, commercial_underwriter, claims, sales]
pages: ["/overdues", "/overdues/:id"]
order: 6
---

## When to use it

A limit review, a worse grade, or an {{term:noa|overdue notification}} from the policyholder.

## Steps

1. {{ui:nav.limits}} › {{ui:limits.views.monitoring}} — what needs attention.
2. {{ui:nav.overdues}}: the policyholder (in the portal) or a member of staff files the overdue notification. On filing, the limit on the buyer is **suspended automatically** and the policyholder sees that at once.
3. Payment of the debt closes the notification as {{ui:overdues.statuses.resolved_paid}}, but does **not** reinstate the limit: the next limit is a fresh credit decision.
4. If the debt is still unpaid when the waiting period ends, the notification becomes a claim.
5. The risk has worsened — {{ui:limits.actions.revoke}}: a revocation reaches the policyholder at once, bypassing the commercial stage and the sales window.

## What buyers owe

{{ui:limits.views.debt}} compares the limit with what the buyer really owes. The policyholder reports the amounts in the portal; a list they sent you can be entered by you — {{ui:debt.enter}}.

- The latest report counts. A buyer left out of it is “{{ui:debt.silent}}”, not zero.
- {{ui:debt.filters.over}} is a reason to contact the policyholder: the part above the limit is not insured. It also arrives in {{ui:limits.views.signals}}.
- {{ui:debt.filters.low}} is a limit that can be reduced without harm to the policyholder.
- The same amount stands on the buyer's card, in the dossier and in the form “{{ui:entities.actions.setLimit}}”.

The debt informs, it is not a rule: it forbids nothing and changes no limit by itself.

## Early signals

{{ui:limits.views.signals}} lists buyers with active limits where something got worse: an open or repeated overdue account, a claim, amounts past due reported by the policyholder, a loss, falling revenue or equity, a downgrade, trouble in the group, a worse country or sector, several policyholders asking for more at once. All policies count, so it shows what no single policyholder knows.

1. Press a row. On the left is what happened; each entry leads to its source.
2. Choose the answer: {{ui:limits.signals.outcomes.keep.title}}, {{ui:limits.signals.outcomes.watch.title}} (name the day to look again) or {{ui:limits.signals.outcomes.cut.title}} — then the buyer's limits open and the decision is made there.
3. Say why.

The buyer comes back when something new happens or on the day you named. {{ui:limits.signals.levels.note}} needs no answer. “{{ui:limits.signals.levels.act}}” and “{{ui:limits.signals.levels.watch}}” open a task in the Agenda; the answer closes it. The credit underwriter answers; the credit analyst sees the same signals. A signal by itself changes no limit and forbids no decision.

## Result

A revocation or a new decision is recorded as new rows of the history; earlier decisions never change.

## Common mistakes

- **Thinking a revocation withdraws cover for goods already shipped.** Cover is judged at the shipment date, by the decision in force then.
