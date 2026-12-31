---
id: credit-decide
title: Deciding a limit request
roles: [credit_underwriter]
pages: ["/limits/:id"]
order: 3
---

## When to use it

A limit request waits for a credit decision.

## Steps

1. Open the request: on the right, the buyer, their grade, the recommended limit, other active limits, the group, open overdue notifications. {{ui:limits.dossier.title}} below the profile gathers the points against and for, overdue accounts and claims, three years of statements and past decisions. It is a hint by rules, not a decision.
2. Press {{ui:limits.actions.startReview}} — the request moves to {{ui:limits.statuses.under_review}}.
3. Press {{ui:limits.actions.decide}}: the form opens on the right, and the request, the buyer's statements, grade and earlier decisions stay beside it — switch the sections above the request. The form is already filled in with the system's draft and its reasons: correct it, confirm it or press {{ui:decisions.draft.clear}}. The decision is {{ui:limits.outcomes.approved}}, {{ui:limits.outcomes.partial}} or {{ui:limits.outcomes.declined}}. For a partial approval take the amount from a button (a share of the request, the recommended limit, the current limit) or type it. The term is {{ui:limits.decide.untilReview}}, 3, 6 or 12 months, or your own dates. Standard conditions are added with one press and can be reworded. Under the amount you see at once how the decision compares with the request, your authority and the group limit.
4. Record the decision with the button at the foot of the form. If the amount in UZS is above your authority for the rating band, nothing is recorded: the system offers {{ui:limits.validation.send}} (see {{link:credit-authority}}).
5. If the decision would exceed the {{term:group-limit|group limit}}, the request moves to {{ui:limits.statuses.escalated}} and the credit desk gets a task.

## Set a limit without a request

When you review a buyer yourself, no request is needed.

1. On the buyer's card press {{ui:entities.actions.setLimit}} — or {{ui:limits.set.change}} in a policy's row on the {{ui:entities.tabs.limits}} tab.
2. Choose the policyholder and the policy. If the policy already has an open request, decide that one: the form leads to it.
3. Enter the new limit, the payment terms, the validity and the reason. On the right: the current and the recommended limit, your authority, the group limit and the buyer dossier.
4. Within your authority the limit is decided at once; beyond it use {{ui:limits.validation.send}}. If a senior colleague refuses, the limit in force stays as it was.
5. The limit in force can be revoked there too: {{ui:limits.actions.revoke}}.

The history marks such a decision “{{ui:limits.set.ownInitiative}}”. The policyholder sees the limit, not a request.

## Result

A decision never changes: a new decision supersedes the old one, and the whole history is visible. An approval goes to the commercial stage and the sales window; a decline goes at once.

## Common mistakes

- **Expecting a reduction to wait for the sales window.** A reduction and a revocation ({{ui:limits.actions.revoke}}) reach the policyholder at once.
- **Deciding without a grade.** With no assessment the rating band is "unrated", and the authority for it is usually the smallest.
