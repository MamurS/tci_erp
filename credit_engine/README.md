# Credit Engine

Credit rating, credit limit and financial analysis engine for the TCI ERP
(Mosaic Insurance Group). A ground-up rewrite of the legacy "Fineye" core:
same underwriting model, modern implementation.

**Pure domain library.** No database, no HTTP, no queues, no files. Input:
canonical financial statements. Output: a structured, explainable
`CreditAssessment`. Data ingestion, storage and PDF rendering live outside
this package (TCI ERP / future report module).

## Quick start

```python
from credit_engine import CompanyFinancials, FinancialPeriod, assess

company = CompanyFinancials(
    name="Example Trade LLC",
    age_years=12,
    currency="UZS",
    exchange_rate_usd=12_500,          # UZS per 1 USD
    periods=[
        FinancialPeriod(year=2024, total_assets=..., equity=..., revenue=..., ...),
        FinancialPeriod(year=2025, total_assets=..., equity=..., revenue=..., ...),
    ],
)

result = assess(company, language="ru")   # "en" | "ru" | "uz"

result.rating.score            # 42.7  (scale 1..100, LOWER IS BETTER)
result.rating.grade            # "B2"
result.rating.factors          # per-factor score, weight, band, status
result.rating.adjustments      # named rules that changed the rating
result.limit.recommended_limit # in statement currency
result.limit.models            # the three capacities with their components
result.findings                # structured strengths / weaknesses
result.commentary              # narrative paragraphs per report section
result.model_dump_json()       # everything is JSON-serializable
```

Development:

```bash
uv sync            # create venv, install deps
uv run pytest
uv run ruff check .
uv run mypy        # strict
```

## Model methodology

### 1. Financial ratios (`ratios.py`)

~30 ratios per period (liquidity, leverage, profitability, turnover,
coverage) plus year-over-year dynamics. Division by zero or a missing input
yields `None` — never `inf` sentinels. EBIT = PBT + |interest expense| −
|interest income|, falling back to operating profit.

### 2. Credit rating (`scoring/`)

Scale **1..100, lower is better** (inherited so that all calibrated
threshold tables stay valid).

Thirteen factors, each scored via a threshold table and combined in a
weighted average:

| Factor | Base weight | Factor | Base weight |
|---|---|---|---|
| equity_ratio | 9 | current_ratio | 6 |
| net_profitability | 9 | revenue_usd (scale) | 3 |
| interest_coverage | 5 | total_assets_dynamic | 5 |
| revenue_dynamic | 5 | debt_to_equity | 1 |
| debt_to_ebit | 2 | cash_conversion_cycle | 2 |
| | | interest_coverage_dynamic | 2 |
| | | debt_to_assets | 1 |
| | | age_years | 1 |

Dynamic weight rules (from the legacy model, now explicit):

* equity ratio < 3% → equity weight +7; > 60% → +1
* asset collapse ≤ −50% → assets-trend weight +5
* net loss → revenue-trend weight +3; profitability > 15% → −2
* **revenue collapse ≤ −50% → revenue-trend weight +50** (crisis dominates)
* implied interest rate < 1% of debt → leverage weights ×0.5
  (non-market/intragroup financing)

Conditional tables: strong interest coverage (>6x) softens the
debt-to-equity bands; an asset collapse hardens the debt-to-assets bands.

Post-processing rules, each recorded as a named `Adjustment`:

| Rule | Effect |
|---|---|
| `weak_equity_dominance` | bad equity score outweighs an otherwise good rating |
| `negative_equity` | rating pulled toward 74 |
| `negative_equity_with_loss` | rating pulled toward 84 |
| `new_company` (age ≤ 1.5y) | rating floored near 74 — **only ever worsens** |
| `litigation_pressure` | defendant claims > 50% of revenue or > 50 cases → toward 74 |
| `insufficient_data` | < 50% of factor weight scored → floor at 70 |

Grade bands:

| Score | Grade | RC | | Score | Grade | RC |
|---|---|---|---|---|---|---|
| ≤25 | A1 exceptional | 1.2 | | ≤65 | C1 watch | 0.4 |
| ≤30 | A2 very strong | 1.2 | | ≤75 | C2 weak | 0.15 |
| ≤38 | A3 strong | 1.0 | | ≤85 | D1 distressed | 0 — no credit |
| ≤46 | B1 good | 0.85 | | ≤100 | D2 uninsurable | 0 — no credit |
| ≤55 | B2 average | 0.7 | | never | D3 failed | 0 — no credit |

Since 0.6.0 ten grades, as at Allianz Trade (Euler Hermes), whose 1 … 10 they
are in this order; before, A1 = A1–A2, A2 = A3, D = D1–D2. Grade D3 is a
default, liquidation or bankruptcy that has happened: no score reaches it.

#### Sector grade and country risk category (`risk_context.py`, since 0.2.0)

After Allianz Trade practice, `assess(company, risk_context=...)` (and the
`risk_context` field of `/v1/assess` and of the analytics service's `/rating`
and `/credit-limit`) moves the grade the score maps to by the buyer's
**sector grade** (A–D) and its **country risk category** (OECD 0–7, or the
insurer's internal override). The caller passes the facts AND the
adjustment table (TCI ERP: `tci.risk_adjustment_settings`); the engine only
applies it:

1. total notch = sector row's notch + country row's notch (positive = a
   better grade; a missing row = 0). The country row is `"0"`…`"7"` when
   classified and `"unclassified"` when not — **unclassified is never
   category 0**; a category with `country_classified = false` is refused.
2. The grade moves that many steps along `GRADE_BANDS` (A1 … D2), clamped
   at both ends — once, on the total.
3. Caps: the grade can be no better than the WORST `cap_grade` of the rows
   that apply.

The score never moves; `base_grade` keeps the grade before the adjustment,
`grade` is the grade in force, and `effective_score` places the score in the
adjusted band (same relative position as in the base band, 1 decimal). The
limit is computed on `effective_score` - for a buyer creditable by its own
figures never on worse than 75, the last creditable score; an unchanged grade keeps its score exactly. `risk_adjustments` traces it:
`sector_adjustment` (when a sector grade is given), `country_adjustment`
(always) and `grade_cap` (only when a cap bit). Without a risk context none of
these fields is serialized and the output is byte-for-byte what 0.1.0
returned (`tests/golden/`).

### 3. Credit limit (`limits.py`)

How much ONE supplier may safely be owed (since 0.5.0). The limit is the
SMALLEST of three figures, each falling smoothly with the score:

| Score | share of tangible equity | share of trade payables | ceiling, USD |
|---|---|---|---|
| ≤ 30 | 18% | 22% | 12,000,000 |
| 38 | 15% | 18% | 10,000,000 |
| 46 | 12% | 15% | 7,000,000 |
| 55 | 9% | 11% | 4,000,000 |
| 65 | 4% | 5% | 1,000,000 |
| 75 | 1.5% | 2% | 300,000 |

Tangible equity is equity less intangible assets. Payables above 60 days of
purchases do not count - paying late must not raise a limit; unknown payables
are taken as 45 days of purchases.

Then the reductions, multiplied together but never below 0.35: a loss (0.5); a
profit down by half or more (0.8); revenue down by a fifth or more (0.85); an
equity ratio down by 10 points or more (0.85); unaudited statements (0.8); a
free-zone company whose owners are not known (0.7). Falls are measured against
the earliest of the last three periods of the same kind.

Hard zeros: score worse than 75, equity ≤ 0 or unknown, equity ratio < 1%, or a
result below the minimum ticket ($5,000 equivalent). A sector or country alone
never takes a creditable buyer to zero (`limit_score`). The result is rounded
DOWN to two significant digits.

The shares, ceilings and factors are underwriting judgement, not a statistical
fit. Until 0.4 the limit was a share of the buyer's own receivables - what
others owe IT - and gave a C2 company 1.5 million USD.

### 4. Findings & commentary (`commentary/`)

* `Finding` objects — language-independent, machine-readable strengths /
  weaknesses / adjustments / limit rationale. This is what the ERP stores,
  and it renders **independently of the AI layer** — the justification for
  the rating and limit is always available.
* A deterministic **English draft** covering income statement (revenue,
  gross profit, opex, margins, interest, net result), balance sheet
  (structure, current asset composition, equity, debt, payables, NWC),
  ratios with qualitative labels tied to the scoring tables, cash flow
  (CFO / capex / FCF, when provided) and a conclusion. The draft is the
  factual anchor for the AI layer, not end-user text.

### 5. AI narrative layer (`narrative.py`)

User-facing commentary in **any language** is produced by one Claude API
call per report (`narrate(assessment, "ru", completer)`): the model
receives the structured fact sheet + the English draft and rewrites it as
a professional underwriter would, directly in the target language.
Polish + translation in a single step avoids meaning drift and halves cost.

Guardrails (the legacy system relied on hope; this one checks):

* The prompt pins every figure to the fact sheet / draft.
* **Programmatic number validation**: every digit sequence in the model
  output must already exist in the facts (robust to locale reformatting,
  e.g. `21.4%` vs `21,4 %`). A violation triggers one retry with the
  rejection reason; a second failure fails the request.
* **Availability policy**: any failure (API down, malformed reply, failed
  validation) raises `NarrativeUnavailableError`
  (`message_key = "commentary.service_unavailable"`). The ERP then shows
  "service unavailable, try again later" for the narrative — while the
  rating, limit, factor breakdown and adjustments render as usual.

The Claude client is injected behind a one-method `Completer` protocol:
tests run on a fake, and the provider can later be swapped for an
open-source model without touching the engine. `AnthropicCompleter` is the
production adapter (`pip install credit-engine[ai]`, default model
`claude-opus-5`; note that sampling parameters like temperature are
removed on Claude 5 models — stylistic variation comes from the model).

```python
from credit_engine import AnthropicCompleter, NarrativeUnavailableError, assess, narrate

assessment = assess(company)                      # pure, always works
try:
    commentary = await narrate(assessment, "ru", AnthropicCompleter())
except NarrativeUnavailableError:
    commentary = None                             # show "service unavailable"
```

### Missing-data policy (explicit by design)

* **Core factors** (profitability, equity ratio, leverage, liquidity,
  revenue): missing input → penalized at score 90 with normal weight.
* Secondary factors: excluded from the weighted average, with a warning.
* Coverage below 50% of total weight → rating floored at 70.
* Nothing scorable at all → `score = None` ("not computable"), limit 0.

## Deliberate changes vs the legacy Fineye model

The legacy implementation diverged from its own intended design. This
rewrite fixes those divergences **on purpose** (approved: new system, no
live limits to preserve):

1. `total_assets_dynamic` now participates in the rating (legacy scored the
   wrong input and dropped the factor from the sum).
2. Missing-data penalties actually apply (legacy penalty method was never
   called; missing data was free).
3. The new-company rule only worsens a rating (legacy pulled bad ratings
   *up* toward 74 too).
4. Court-case thresholds use the assessed company's own revenue (legacy
   read a leftover loop variable — usually another company's revenue).
5. The limit subtracts **intangible assets** only from equity (legacy
   subtracted all non-current assets, crushing asset-heavy companies).
6. The low-interest-rate leverage relief triggers at interest/debt < 1%
   (legacy formula `interest/debt − 1 < 0.01` was true almost always).
7. At a net loss the revenue-trend weight increases by +3 (legacy applied
   +3 then an unconditional −4, neutralizing its own rule).
8. Weights are honest floats in a weighted average (legacy multiplied
   score-lists and averaged the concatenation).
9. Commentary is deterministic (legacy used `random.choice`) and free of
   `inf`/`nan` artifacts scrubbed with string replaces.
10. Concurrency-safe by construction: no module-level mutable state (legacy
    leaked one report's numbers into the next).

11. Debt over a negative EBIT or negative equity takes the worst score of its
    table (since 0.3.0; legacy read the ratio below zero as "minimal debt",
    better than any solvent borrower). Without debt nothing changes.
12. The weights, three tables and the grade bounds are calibrated on known
    failures (since 0.4.0, `calibration/README.md`): the legacy A1 could not
    be reached by any company, and the fastest growth was scored the best.
13. The credit limit rests on what the buyer owes and can lose, not on what
    it is owed (since 0.5.0, section 3).

## FastAPI service (`credit_engine_api`)

The engine ships with a thin HTTP wrapper:

```bash
uv run --extra service uvicorn credit_engine_api.app:app --port 8100
# interactive docs: http://127.0.0.1:8100/docs
```

| Endpoint | Purpose |
|---|---|
| `GET /health` | liveness + whether the narrative layer is configured |
| `POST /v1/assess` | financials in → assessment + narrative out |

Request body: `{"company": <CompanyFinancials>, "language": "ru", "narrative": true}`.
Response: `{"assessment": <CreditAssessment>, "narrative": {"status": "ok" | "unavailable" | "skipped", ...}}` —
on any AI failure `narrative.status = "unavailable"` with
`message_key = "commentary.service_unavailable"` while the assessment is
returned in full.

Environment: `ANTHROPIC_API_KEY` (narrative), `CREDIT_ENGINE_API_KEY`
(optional; when set, `/v1/*` requires the `X-API-Key` header),
`NARRATIVE_MODEL` (optional override, default `claude-opus-5`).

## Integration with TCI ERP

Designed for the Phase 5 analytics service (`CLAUDE.md`): wrap `assess()`
in FastAPI, map `tci` schema rows to `FinancialPeriod`, store
`CreditAssessment.model_dump()` alongside the credit limit request. The
future PDF module consumes `findings` + `commentary` + `ratio_reports` —
no recomputation needed.
