---
id: sales-submissions
title: A submission: from draft to policy
roles: [sales]
pages: ["/requests", "/requests/:id"]
order: 2
---

## When to use it

A client wants to insure trade receivables, or a client filed a submission in the portal.

## Steps

1. {{ui:nav.requests}} › {{ui:requests.actions.create}}. Choose the applicant (or ask for the company if it is not there) and the currency of the limits.

{{shot:sales-submissions}}

2. Put together the **buyer package**: a limit and payment terms for each. {{ui:requests.edit.paste}} takes a ready list: copy the rows of a table and buyers in the registry are matched by themselves. Type a buyer who is not in the registry by name. Until underwriting the package is changed with {{ui:requests.edit.open}}, and names are linked to companies with one press — by you or the information manager.
3. Submit. From here it moves by itself: {{ui:requests.statuses.entity_resolution}} → {{ui:requests.statuses.underwriting}} (credit underwriting: ratings and limits) → {{ui:requests.statuses.commercial_review}} (policy terms) → {{ui:requests.statuses.sales_confirmation}}.
4. The submission page shows its stages at the top and, on the right of every tab, the panel {{ui:requests.case.title}}: the year's premium, what is ready, who has the submission now and which step is open.
5. At {{ui:requests.statuses.sales_confirmation}} check the terms and the limit decisions and send the client an offer — the submission moves to {{ui:requests.statuses.client_review}}.
6. The client accepts the offer in the portal (or you record their answer). The submission becomes {{ui:requests.statuses.accepted}}.
7. {{ui:requests.bind.action}}: enter the number, the inception and expiry dates. The system copies the agreed terms into the policy, adopts the package's limits onto it and moves the submission to {{ui:requests.statuses.bound}}.

## Result

A policy exists with every term and limit of the submission; the policyholder sees it in the portal.

## Common mistakes

- **The client asks for other terms.** The submission goes back from {{ui:requests.statuses.client_review}} to {{ui:requests.statuses.sales_confirmation}} with the client's comment in your Agenda.
- **The offer has expired.** An expired offer cannot be accepted, neither in the portal nor through "My submissions"; prepare a new version.
