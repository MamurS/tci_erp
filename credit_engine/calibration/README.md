# Calibration of the rating model

Measures the model on companies whose fate is known, with the engine's own
code. It changes nothing: a table, a weight or a bound is moved by a person,
in a new engine version, with the report before and after.

```sh
cd credit_engine
uv run python -m calibration --us us.csv --polish folder --own corpus.csv
```

How to read it. **AUC** — the chance that a company that failed scored worse
than one that did not: 0.5 is a coin, 0.8 is good for financial statements
alone. **Failure rate by grade** must rise from 1 to 9; the 95% column says
how far to trust it (three failures are not a rate).

## The corpora (downloaded by hand, never committed)

| Option | Source | What it is |
|---|---|---|
| `--us` | [sowide/bankruptcy_dataset](https://github.com/sowide/bankruptcy_dataset), `american_bankruptcy_dataset.csv` | 78,682 company-years of listed US companies, 1999–2018; failed = Chapter 7 / 11 in the following year |
| `--polish` | [UCI 365](https://archive.ics.uci.edu/dataset/365/polish+companies+bankruptcy+data), unpacked | 43,405 statements of Polish companies, 2000–2013, one to five years before the outcome |
| `--own` | `export.sql`, run on canonical, saved as CSV | our insured buyers: a claim, or an account unpaid 90 days past due |

## Result of 2026-12 (engine 0.3.0 → 0.4.0)

| Sample | AUC before | AUC after | 95% of the gain |
|---|---:|---:|---|
| US 1999–2011 | 0.788 | 0.794 | 0.001…0.011 |
| US 2012–2018 | 0.822 | 0.832 | 0.004…0.018 |
| Poland, 1 year ahead | 0.783 | 0.798 | 0.010…0.018 |
| Poland, 2 years | 0.697 | 0.712 | 0.012…0.018 |
| Poland, 3 years | 0.672 | 0.684 | 0.009…0.018 |
| Poland, 4 years | 0.626 | 0.636 | 0.006…0.015 |
| Poland, 5 years | 0.676 | 0.686 | 0.006…0.015 |

| Grade | Score | US: share | US: failed in a year | Poland: failed in a year |
|---|---|---:|---:|---:|
| 1–2 | ≤ 30 | 3% | 0.13% | 1.0% |
| 3 | ≤ 38 | 10% | 0.05% | 1.4% |
| 4 | ≤ 46 | 18% | 0.10% | 2.2% |
| 5 | ≤ 55 | 19% | 0.20% | 2.5% |
| 6 | ≤ 65 | 20% | 0.54% | 4.8% |
| 7 | ≤ 75 | 16% | 1.39% | 10.9% |
| 8–9 | > 75 | 13% | 2.90% | 32.1% |

Since 0.6.0 the ends are split, the middle keeps its bounds: 1 to 25, 2 to 30;
8 to 85, 9 above. In Poland 26% of the 8s and 49% of the 9s failed within the
year; the US file does not tell them apart (3.1% and 2.5%), nor 1 from 2.

What changed in 0.4.0 (in the letters of the time: A1 = 1–2, A2 = 3, B1 = 4,
B2 = 5, C1 = 6, C2 = 7, D = 8–9), each step because both countries agree on it:

* **Weights.** Profitability, equity, liquidity and the asset trend up;
  debt/EBIT, interest coverage and debt/equity down.
* **Tables.** Liquidity below 1 counts for more; a small fall in assets is not
  a large one; growth above 50% a year is no longer the best mark.
* **Grade bounds.** A1 (≤ 10) could not be reached and A2 held 0.1% of
  companies. A1, A2 and B1 moved to 30 / 38 / 46; B2, C1, C2 and D stayed.
* **Limit coefficients** followed (1.2 / 1.0 / 0.85 / 0.7 …), so that a score
  keeps about its limit: on average +6% (US) and +3% (Poland), and no more
  than before to the companies that later failed.

## What it does not show

* **Not our market.** The order of the grades carries over; the rates do not.
  Polish failures were oversampled, US companies are listed and large. The
  default rates of the tariff (`tariff_assumptions`) are therefore NOT set from
  this table.
* **The weights were chosen on the same samples** they are reported on, by hand
  and in round numbers, not fitted; the seven samples agreeing is the evidence.
* **1, 2 and 3 are not told apart** by these data: seven failures in both.
* **Debt is incomplete** in both files (long-term only), interest is missing in
  the US one, age in both: those factors' weights rest on judgement.
* **Protracted default** — the usual cause of loss in trade credit — is not
  bankruptcy, and no public data has it.

Repeat with `--own` once about 50 failures are known; until then the report on
our own data shows chance, not the model.
