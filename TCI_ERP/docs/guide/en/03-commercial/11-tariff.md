---
id: commercial-tariff
title: Pricing
roles: [commercial_underwriter, sales, admin]
order: 11
---

## When to use it

Check that the premium rate covers expected losses, costs and profit before you offer it to the client.

## Where to find it

- The submission page → {{ui:tariff.title}}.
- The terms form of a submission, a draft policy, a renewal or an endorsement → {{ui:tariff.question}} The calculation follows the terms as you type.
- The policy page → the {{ui:policies.tabs.terms}} tab.

## Steps

1. Fill in the estimated annual turnover, the insured percentage and the maximum payment terms.
2. Compare your rate with the recommended one.
3. Press {{ui:tariff.showHow}} to see the calculation by buyer.
4. If you offer a different rate, press {{ui:tariff.keep.action}} and say why.

## Result

| Reading | What it means |
|---|---|
| {{ui:tariff.verdicts.enough}} | the rate covers losses, costs and profit |
| {{ui:tariff.verdicts.thin}} | losses and costs are covered, but not all of the profit |
| {{ui:tariff.verdicts.short}} | the rate does not cover losses and costs |

A calculation is also saved by itself: when the commercial review finishes and when a policy starts.

## How the rate is calculated

1. **Debt.** Turnover × payment terms ÷ 365 is what buyers owe on an ordinary day. Part of it is owed by buyers with limits, the rest by small buyers under the discretionary limit.
2. **Expected losses.** Debt × the probability of default for the grade, with the sector and country loading. The policy terms are then applied: the NQL threshold, the insured percentage, the deductibles, the maximum liability. Recoveries are taken off.
3. **Own record.** The policyholder's past losses on its turnover. The more years and turnover, the more it weighs.
4. **Loadings.** Safety margin, reinsurance, expenses, commission and profit.

## Common mistakes

- **Treating the recommended rate as binding.** Nothing is refused; the commercial underwriter decides.
- **Showing the calculation to the client.** It is internal: neither the portal nor the commercial offer carries it.
- **Leaving the assumptions as they are.** The starting probabilities were set without the company's own statistics. The administrator changes them: {{ui:nav.admin}} → {{ui:tariff.tab}}.
