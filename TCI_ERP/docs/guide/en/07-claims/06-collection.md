---
id: claims-collection
title: Collecting the debt from the buyer
roles: [claims, commercial_underwriter, credit_underwriter]
pages: ["/claims/collection/:caseId"]
order: 5
---

## When to use it

We paid a claim and want the money back, or a buyer does not pay and it is time to act before there is a claim.

## Open a case

1. Open the claim or the overdue notification → {{ui:collection.open.submit}}.
2. Say who collects: our department, an outside firm or the policyholder.
3. Write what comes next and by which day.

A case opened on a notification moves to the claim by itself once one is filed.

## Work the case

All cases are here: {{ui:nav.claims}} → {{ui:collection.views.collection}}. Those that need action come first.

1. {{ui:collection.step.title}}: a letter, a call, a lawsuit, a judgment. The stage and the next step are set there too.
2. Tick {{ui:collection.step.shared}} if the step should appear in the portal. Only staff see the rest.
3. {{ui:collection.plan.title}}: the number of payments and the first day, the system works out the rest. Money that comes in after the agreement pays them in order.
4. {{ui:collection.costs.title}}: court fees, lawyers, an outside firm.

## Record the money

- **The case has a claim.** {{ui:claims.actions.recordRecovery}}: costs not yet covered are filled in, and the rest is split between us and the policyholder.
- **There is no claim yet.** The debtor pays the policyholder: record the step {{ui:collection.kinds.debtor_paid}}.

## The limitation period

The system counts three years from the oldest unpaid due date and reminds you 90 days before. If another law governs the contract or the debtor acknowledged the debt in writing, set your own date and say why. A lawyer checks the date: the system only reminds.

## Close the case

{{ui:collection.close.title}} → how it ended. {{ui:collection.outcomes.paid}} is available only when the whole amount came back. A closed case can be reopened.

## Common mistakes

- **The firm is refused.** It is under sanctions, or a match with a sanctions list has not been reviewed.
- **There is already a case.** One debt has one open case.
