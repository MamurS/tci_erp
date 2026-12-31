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
3. **Your own grade** — build the {{term:scorecard|scorecard}}: four pillars (general, equity and debt, profit and loss, payment behaviour), each with a sub-grade, a weight and a standard reason. Each grade shows its number. The system multiplies the numbers by the weights and shows the average; a half belongs to the worse grade; the overall grade may differ from it only with a reason of the matching direction. The form opens with a draft: sub-grades from the model's calculation or the last assessment, payment behaviour from our own experience of the buyer, reasons and justification from the facts. A justification is required. The statement figures and the payment record are shown in each pillar; press the grade and the reason, and simply skip a pillar you cannot judge. The result is recalculated on the right.
4. Choose how it is approved:
   - **approve myself** — the grade is in force at once (if you may both rate and confirm);
   - **to a colleague** — a named colleague, or anyone who confirms ratings;
   - **up the authority levels** — {{term:escalate|escalate}} rank by rank up to the committee.
5. Without statements you may propose a {{term:manual-rating|manual rating}} — with a required reason. A manual rating has no recommended limit, so no auto decision ever rests on it.

## Result

The {{term:grade|grade}} comes into force — and with it the {{term:rating-band|rating band}} that sets the authority for limit decisions.

The scale has ten grades, as at Allianz Trade (formerly Euler Hermes), each with a number from 1 to 10:

| Grade | Number | Meaning | Shown as | Score |
|---|---|---|---|---|
| A1 | 1 | Exceptional | 1.0–1.4 | 0–25 |
| A2 | 2 | Very strong | 1.5–2.4 | 25–30 |
| A3 | 3 | Strong | 2.5–3.4 | 30–38 |
| B1 | 4 | Good | 3.5–4.4 | 38–46 |
| B2 | 5 | Average | 4.5–5.4 | 46–55 |
| C1 | 6 | Watch | 5.5–6.4 | 55–65 |
| C2 | 7 | Weak | 6.5–7.4 | 65–75 |
| D1 | 8 | Distressed | 7.5–8.4 | 75–85 |
| D2 | 9 | Near bankruptcy | 8.5–9.4 | 85–100 |
| D3 | 10 | Bankrupt | 9.5–10 | — |

The number stands beside the grade everywhere: “B2 · 4.6” is close to B1, “B2 · 5.4” close to C1. Where a person set the grade it is the average of the four pillars by weight; where the model calculated it, the place of the score inside the interval. A final grade changed by hand shows its own number: “C1 · 6.0”.

D3 is a default, liquidation or bankruptcy that has happened: a person sets it, a calculation never does. The model gives D2 by itself when the score is above 85.

How well the grade separates sound companies from weak ones was checked on public bankruptcy data (the US and Poland, 122 thousand statements). Bankruptcies in the following year:

| Grade | US | Poland |
|---|---|---|
| A1–A2 | under 0.2% | 1% |
| A3 | 0.05% | 1.4% |
| B1–B2 | 0.1–0.2% | 2–2.5% |
| C1 | 0.5% | 5% |
| C2 | 1.4% | 11% |
| D1–D2 | 3% | 32% |

Read the order of the grades, not the percentages: these are other markets. The data says nothing of late payment without bankruptcy.

## Common mistakes

- **“The data changed during the calculation”.** Someone corrected the statement or the card in the same minute. Nothing was saved: calculate again.
- **A grade above the group rating.** When the group has a rating, no member's grade may be better: the system lowers a calculated grade and refuses a proposal above it.
- **Two proposals on one buyer.** Only one rating proposal per buyer may be pending.
