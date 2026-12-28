---
id: credit-workbench
title: Credit limits: the section's views
roles: [credit_underwriter, credit_analyst, sales, commercial_underwriter]
order: 2
---

{{ui:nav.limits}} is the credit desk's workplace. The views switch with the tabs under the title:

| View | What it shows |
|---|---|
| {{ui:limits.views.overview}} | The limit book: amounts by currency, rating band and country. |
| {{ui:limits.views.queue}} | Requests to decide: band, amount in UZS, "within my authority". |
| {{ui:limits.views.inforce}} | The register of active limits, with filters. |
| {{ui:limits.views.debt}} | What buyers owe now and how much of the limit is taken up: over the limit, nearly full, hardly used. |
| {{ui:limits.views.signals}} | Buyers with limits where something got worse: overdues, statements, rating, country, group. |
| {{ui:limits.views.monitoring}} | Reviews ≤ 30 days and overdue, a grade worse than at the decision, open overdue notifications, groups near their cap. |
| {{ui:limits.views.groups}} | Groups and their limits. |
| {{ui:limits.views.authority}} | Your authority by band. |
| {{ui:limits.views.auto}} | Auto decisions under ADT. Whoever has the section «{{ui:nav.ratings}}» sees them there. |

The views depend on the role: sales and commercial underwriting see the queue and the register; a credit analyst sees the analysis views without the decision queue.

## Decision deadline

The {{ui:limits.deadline.decideBy}} column in the queue is the day by which the request must be decided. The closest deadline stands first and a late one is red. It is counted in working days from the moment the request can be decided: it does not run while the buyer's data are being gathered, and a new amount or new payment terms start it again. The Agenda task carries the same date.
