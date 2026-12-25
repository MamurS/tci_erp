---
id: commercial-reserves
title: Reserves
roles: [commercial_underwriter, claims, credit_underwriter, admin]
pages: ["/reserves", "/reserves/:valuationId"]
order: 10
---

## When to use

To see how much money the company must hold for future payments, and to keep the calculation for a reporting day.

## On the screen

| Tab | What it shows |
|---|---|
| {{ui:reserves.views.overview}} | the reserve by part: in total, the reinsurers’ part and ours, with the change since the last calculation |
| {{ui:reserves.views.claims}} | every claim and overdue account that needs money |
| {{ui:reserves.views.policies}} | premium still to be earned and losses not reported yet |
| {{ui:reserves.views.valuations}} | the calculations kept, and whether they were enough |

## Two ways to calculate

| Way | How it counts |
|---|---|
| {{ui:reserves.basis.statutory}} | under the Regulation on insurance reserves No. 1882: cautious, with a margin. The whole premium stays in reserve until the policy has expired |
| {{ui:reserves.basis.estimate}} | what we actually expect to pay: from the time passed, the claim estimates and the age of the overdue accounts |

The difference is the margin the regulation asks for. Expected recoveries do not reduce the reserve.

## The calculation for a reporting day

Commercial underwriting keeps the calculations. When a quarter ends, a task appears in “My agenda”.

1. {{ui:nav.reserves}} → {{ui:reserves.actions.fix}}.
2. Check the date and the amounts.
3. {{ui:reserves.fix.confirm}}. It never changes after that and can be exported to Excel.

If you find a mistake, cancel the latest calculation with a reason and make a new one.

## Claim estimate

The claims handler refines the reserve on the claim page: {{ui:reserves.claim.title}} → {{ui:reserves.claim.edit}}. Enter what we will most likely pay and, after a payment, what we expect back. Without an estimate the calculated indemnity is used.

## Common mistakes

- **No exchange rate for the day.** The calculation cannot be kept until the rate is added.
- **Reading a reserve as an answer to the policyholder.** It approves and declines nothing.
- **Leaving the assumptions unchanged.** The administrator changes them in {{ui:nav.admin}} → {{ui:nav.reserves}}.
