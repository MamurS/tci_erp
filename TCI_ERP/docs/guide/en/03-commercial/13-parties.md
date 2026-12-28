---
id: commercial-parties
title: The bank as beneficiary, and the broker
roles: [commercial_underwriter, sales, claims]
order: 13
---

## When to use it

The policyholder assigned its right to claim payments to a bank, or came through a broker.

Open the policy → {{ui:policies.tabs.parties}}. Commercial underwriting enters and changes it; others can read it.

## Name a beneficiary

1. {{ui:parties.payee.add}} → choose the bank from the registry.
2. Say what it is entitled to: {{ui:parties.payee.all}} or {{ui:parties.payee.some}}.
3. Enter the assignment document and the day it holds from.

From that day claims on these sales are paid to the bank. To stop, press {{ui:parties.payee.end}} and give the ground: after the last day claims go to the policyholder again.

## Name a broker

1. {{ui:parties.broker.add}} → the company and its commission. Before there is a policy the broker is named on the submission, by sales too. It moves to the policy when the policy is issued, and to a renewal.
2. Commission is earned on every premium payment received. Premium returned reduces it.
3. Once premium was received, a change needs the day it starts: the earlier commission stays with the earlier period.

## Pay the broker

Premium accounts → {{ui:receivables.views.brokers}} → open a row. It shows which payments the commission comes from and what was paid. {{ui:parties.pay.open}}: never more than is due. A mistaken payment is reversed and stays in the history.

## Common mistakes

- **The company is refused.** It is under sanctions, or a possible sanctions match still waits for a credit analyst.
- **A bank already holds for the same sales.** End the earlier beneficiary first.
