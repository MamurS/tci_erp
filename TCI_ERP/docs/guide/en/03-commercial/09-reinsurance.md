---
id: commercial-reinsurance
title: Reinsurance
roles: [commercial_underwriter, credit_underwriter, claims, admin]
pages: ["/reinsurance", "/reinsurance/:treatyId"]
order: 9
---

## When to use it

To record a treaty with reinsurers, see how much of each buyer's risk stays with the company, and pass on what falls outside the treaty.

## What is on the screen

| Tab | What it shows |
|---|---|
| {{ui:reinsurance.views.treaties}} | active, past and planned treaties, the reinsurers' premium and their share of losses |
| {{ui:reinsurance.views.buyers}} | the risk on each buyer: what reinsurers take and what we bear |
| {{ui:reinsurance.views.claims}} | who bears the loss of each claim |

## A new treaty

Commercial underwriting keeps the treaties. Credit underwriting, claims and admin read them.

1. {{ui:nav.reinsurance}} → {{ui:reinsurance.actions.new}}.
2. Choose the type of treaty.
3. Fill in the terms. The right side shows what the treaty takes on one buyer.
4. Name the reinsurers: the shares add up to 100% and one of them leads.
5. {{ui:reinsurance.form.save}}. A draft can be completed over time.
6. Once the treaty is signed, press {{ui:reinsurance.actions.activate}} on its page and enter the reference of the signed treaty.

| Type | What reinsurers take |
|---|---|
| {{ui:reinsurance.kinds.quota_share}} | the same share of every risk, up to the capacity per buyer |
| {{ui:reinsurance.kinds.excess_of_loss}} | the loss on a buyer above the retention, within the layers |
| {{ui:reinsurance.kinds.stop_loss}} | the year's losses above the loss ratio threshold |

The quota share applies first, then the excess of loss to what is left.

## A buyer outside the programme

The {{ui:reinsurance.views.buyers}} tab lists first the buyers whose risk stays with us: the amount is above the capacity, the country is excluded or the payment terms are too long. If the reinsurers agree to take such a buyer, press {{ui:reinsurance.actions.accept}} and record the amount, the period and the number of their letter.

When you decide a limit, {{ui:reinsurance.note.title}} is shown under the group's bar. It is a hint and does not stop the decision.

## Common mistakes

- **Changing an active treaty.** It cannot be edited: terminate it and activate a new one.
- **Two treaties of one type for the same period.** The system will not activate the second.
- **A reinsurer under sanctions.** A treaty with it cannot be activated.
