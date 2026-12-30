---
id: analysis-rating
title: The grade: calculate, confirm, manual rating
roles: [credit_analyst, credit_underwriter]
order: 3
---

## When to use it

A buyer has no grade, new statements have arrived or the grade is stale.

## Steps

1. Company card › {{ui:entities.tabs.rating}} › calculate. The figures are taken from the card, and the result is saved by itself and cannot be edited. A grade and an ADT can also be set at once: {{ui:entities.actions.setRating}} and {{ui:limits.adt.actions.set}} at the top of the card. The model gives the {{term:recommended-grade|recommended grade}} and the {{term:recommended-limit|recommended limit}} with a breakdown by factor. The limit is the smallest of three: a share of the buyer's tangible equity, a share of what it owes its suppliers, and the ceiling for its grade. A loss, a fall in profit, revenue or equity, unaudited statements and a free-zone registration with no owners on the card lower it.
2. **Confirm as is** — {{ui:rating.confirmation.confirm}}. Whoever calculated a grade never confirms it.
3. **Your own grade** — build the {{term:scorecard|scorecard}}: four pillars (general, equity and debt, profit and loss, payment behaviour), each with a sub-grade, a weight and a standard reason. Each grade shows its interval of scores (0–100, lower is better). The system computes the weighted grade; the overall grade may differ from it only with a reason of the matching direction. A justification is required. The statement figures and the payment record are shown in each pillar; press the grade and the reason, and simply skip a pillar you cannot judge. The result is recalculated on the right.
4. Choose how it is approved:
   - **approve myself** — the grade is in force at once (if you may both rate and confirm);
   - **to a colleague** — a named colleague, or anyone who confirms ratings;
   - **up the authority levels** — {{term:escalate|escalate}} rank by rank up to the committee.
5. Without statements you may propose a {{term:manual-rating|manual rating}} — with a required reason. A manual rating has no recommended limit, so no auto decision ever rests on it.

## Result

The scale runs from 1 to 10, as at Allianz Trade (formerly Euler Hermes):

| Grade | Meaning | Score |
|---|---|---|
| 1 | Exceptional | 0–25 |
| 2 | Very strong | 25–30 |
| 3 | Strong | 30–38 |
| 4 | Good | 38–46 |
| 5 | Average | 46–55 |
| 6 | Watch | 55–65 |
| 7 | Weak | 65–75 |
| 8 | Distressed | 75–85 |
| 9 | Near bankruptcy | 85–100 |
| 10 | Bankrupt | — |

Grade 10 is a default, liquidation or bankruptcy that has happened: a person sets it, a calculation never does.

The {{term:grade|grade}} comes into force — and with it the {{term:rating-band|rating band}} that sets the authority for limit decisions.

The score stands beside the grade everywhere: “5 (47)”. A grade a person set, or one capped by the group, has no score of its own and is shown alone.

How well the grade separates sound companies from weak ones was checked on public bankruptcy data (the US and Poland, 122 thousand statements). Bankruptcies in the following year:

| Grade | US | Poland |
|---|---|---|
| 1–3 | under 0.1% | 1–1.5% |
| 4–5 | 0.1–0.2% | 2–2.5% |
| 6 | 0.5% | 5% |
| 7 | 1.4% | 11% |
| 8–9 | 3% | 32% |

Read the order of the grades, not the percentages: these are other markets. The data says nothing of late payment without bankruptcy.

## Common mistakes

- **“The data changed during the calculation”.** Someone corrected the statement or the card in the same minute. Nothing was saved: calculate again.
- **A grade above the group rating.** When the group has a rating, no member's grade may be better: the system lowers a calculated grade and refuses a proposal above it.
- **Two proposals on one buyer.** Only one rating proposal per buyer may be pending.
