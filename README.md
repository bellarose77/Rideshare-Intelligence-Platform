# Marketplace Pricing & ML

A data-science portfolio project built for a **rideshare marketplace / pricing**
role. It is a simulated ride-hail marketplace — built on published ride-hail
marketplace equations, calibrated to elasticities from peer-reviewed studies of
major rideshare platforms' data — used as a test bed where the right answer is
known.

It ships in two halves:

- a **live pipeline** you can run from the browser. Press a button and a Python
  engine generates a fresh market, then works through six decisions — forecast,
  elasticity, pricing, experiment design, dispatch — trying a ladder of
  approaches at each one, scoring them, picking a winner and handing that winner
  to the next step. Progress streams back as it happens. Roughly 35 seconds in
  quick mode, 90 in full.
- a **deep reference**: the same methods run offline at much greater length, with
  the diagnostics that are too slow to watch, written to JSON and rendered as
  eight study pages.

Nothing in the dashboard is illustrative. Every number is either computed live by
the engine in `server/`, precomputed by the Python in `analysis/`, or quoted from
a linked primary source.

## Quick start (Windows)

Clone the repository, then double-click **`start.bat`**. On first run it sets up
a Python virtual environment and installs the engine's dependencies (a few
minutes); after that it launches straight away, opening the Python engine and the
dashboard together. See [Running it](#running-it) below for macOS/Linux and other
options.

---

## Executive summary

**Five questions a pricing team has to answer, asked in a place where the right
answer is known.** In every one, the obvious approach is not merely imprecise —
it is wrong in a specific, measurable direction.

| The obvious approach | What it costs | The better approach |
|---|---|---|
| A/B test riders 50/50 | overstates the effect by **131%** | switchback on time blocks, analysed at the block level |
| Repeat last week (seasonal naive) | **60%** more forecast error | LightGBM with a Poisson objective |
| One well-chosen flat fare | **31%** fewer rides | a PrimeTime-style controller |
| Regress rides on price | elasticity **+19%** biased | a randomised price perturbation |
| Send the nearest free driver | **9%** fewer riders matched | batch bipartite matching |

**Three findings I did not expect.**

1. **Under-pricing destroys trips, it does not just leave money on the table.** In
   a supply-starved zone, raising the price from 1.00× to 2.40× took
   completed trips from 63 to 136 per hour. Cheap rides nobody can
   be matched to are not rides.
2. **The textbook instrument is invalid in a marketplace.** A driver-supply shock
   is the classic way to identify a demand curve; here supply also moves rider
   conversion directly through wait time, so the exclusion restriction fails and
   the estimate lands +37% high.
3. **There is no single price elasticity.** Four legitimate definitions differ by
   4.0×, from 0.32 (city-wide, after supply re-enters) to
   1.31 (structural, wait time held fixed).

**Three things that did not work,** reported because a benchmark that only shows
the wins is not a benchmark: burn-in periods made the switchback worse
(20% more variance); a finer value-function state space made dispatch
worse; and the value-function dispatch gain is an order of magnitude below the
−13% unavailability the industry reports in production.

## The live pipeline

The six stages are a dependency chain, not a portfolio of exercises:

```
generate -> forecast -> elasticity -> pricing -> experiment -> dispatch
              |            |            |           |
              |            |            |           +- tests the chosen policy
              |            |            +- prices against the forecast error
              |            |               and the chosen elasticity
              |            +- 7 estimators graded on bias against a known truth
              +- 8 forecasters, rolling-origin backtest, scored on MASE
```

Each stage picks its winner by a rule fixed before the run:

| Stage | Ladder | Selection rule |
|---|---|---|
| Forecast | 8 approaches, naive → LightGBM Poisson | lowest MASE over rolling-origin folds |
| Elasticity | 7 estimators, OLS → randomised experiment | interval must cover the truth; then bias; then experimental beats quasi-experimental beats observational |
| Pricing | 6 policies, flat fare → PTv3 | highest total welfare (rider + driver + platform) |
| Experiment | 5 designs, rider A/B → switchback + CUPED | ≥ 80% interval coverage first, then RMSE |
| Dispatch | 3 matchers, greedy → learned value function | share of requests served, on an identical rider stream |

The last thing the run reports is the counterfactual that matters: the same
winning pricing policy re-run on deliberately naive inputs — a seasonal-naive
forecast and the uncorrected OLS elasticity. On a typical quick run that costs
about **4.5% of rides and 5.8% of welfare**, which is the upstream work measured
rather than asserted.

## Why a simulator

A causal estimator cannot be graded on real data, because the true parameter is
unknown. Here it is known by construction, so the project can answer questions
that a normal case study cannot:

- Which elasticity estimator is actually **unbiased**, not just precise?
- Which experiment design **recovers an effect we can independently compute**?
- How much is a better elasticity estimate **worth in rides and bookings**?

## What is in it

The dashboard's own **Guide** page explains all of this in both a plain-English
and a technical register, with flow charts, and the **Data specification** page
documents every column the simulator writes and every field each stage returns.

| # | Deep-reference page | Question | Headline result |
|---|---------|----------|-----------------|
| 01 | Surge pricing engine | What should the price be right now? | Dynamic pricing beats the revenue-optimal **static** price on every axis: **+46% rides**, +5.4% bookings, +25% rider surplus. Pricing 30% below the optimum costs **45% of welfare**; 30% above costs 11% |
| 02 | Demand forecasting | How many requests are coming, and how sure are we? | LightGBM (Poisson) at **MASE 0.597**, 37% better than seasonal naive; conformal calibration lifts 80% interval coverage from 70.5% → **80.1%** |
| 03 | Price elasticity | How much does demand respond to price? | The textbook supply-shifter IV is **+37% biased** because the exclusion restriction fails in a congested market; a randomised price experiment lands **+0.3%**. Four distinct elasticities differ by **4.0×** |
| 04 | Experiment design | How do we measure a pricing change honestly? | Rider-level A/B overstates a -2.82% effect as -6.50%; a naive geo split gets the **sign wrong 52%** of the time; switchback + CUPED cuts variance **94%** |
| 05 | Dispatch & matching | Which driver should take this ride? | Bipartite matching **+8.6% rides** over greedy; an online TD value function adds a further **+1.3% rides** and **-6.2% unavailability** — an order of magnitude below what the industry reports, and the section says why |
| 06 | Literature review | What is already known? | 32 primary sources, 94 verified facts and figures, plus an explicit list of widely repeated numbers that could **not** be verified |

## Repository layout

```
start.bat               Windows: double-click to set up both halves and launch
                        them (Python engine + dashboard)
build.bat               Windows: produce dist/ and a single-file dist-single/

server/                 the live engine
  app.py                FastAPI: run registry, one background thread per run,
                        server-sent events with replay, and it serves the built
                        dashboard too
  pipeline.py           the six stages, the ladders they run, and the selection
                        rule for each
  methods.py            the approach catalogue: every method's plain-English and
                        technical explanation, and where it breaks
  dataspec.py           the data dictionary the Data specification page renders
  requirements.txt      pinned engine dependencies

analysis/
  simulator.py          the marketplace: demand, supply, wait-time law,
                        conversion curve, PTv0-PTv3 pricing policies, and the
                        experiment hooks (rider split, geo/time masks,
                        randomised price perturbation, surge rounding)
  bench_pricing.py      policy comparison, static-price grid search, the wild
                        goose chase, the service-level frontier, the price
                        deviation / welfare asymmetry curve
  bench_forecast.py     feature construction, rolling-origin backtest, 9 models
                        x 6 horizons, quantile heads + split-conformal
  bench_elasticity.py   8 estimators scored on bias, the four-estimand ladder,
                        segment heterogeneity, and the policy-value replay
  bench_experiment.py   ground-truth global treatment effect, 11 designs x 60
                        randomisation draws with Monte-Carlo standard errors,
                        block-length sweep, carryover profile, burn-in, CUPED
  bench_dispatch.py     discrete-event city, 3 matching policies, online TD
                        value learning, batch-window and fleet-size sweeps

dashboard/
  src/sections/         one file per dashboard page, including LiveRun (the live
                        pipeline), Guide and DataSpec
  src/live/             the engine client: api.js, RunContext.jsx (EventSource
                        state), StageViews.jsx (one chart set per stage)
  src/components/       shared UI, plus PipelineFlow and SystemDiagram
  src/data/*.json       written directly by the benchmark scripts
  src/data/literature.js  the annotated bibliography
  src/theme.js          the chart palette (validated for colour-vision
                        deficiency in both light and dark modes)
```

## Running it

**Windows** — double-click **`start.bat`**. On first run it creates a Python
virtual environment and installs the engine's dependencies (a few minutes), then
starts the engine in its own window and the dashboard in this one. Later runs
skip straight to launching both. `build.bat` produces a static site and a single
self-contained HTML file.

**macOS / Linux** — two terminals:

```bash
# 1. the engine
python -m venv .venv && source .venv/bin/activate
pip install -r server/requirements.txt
cd server && uvicorn app:app --port 8000

# 2. the dashboard
cd dashboard && npm install && npm run dev     # http://localhost:5173
```

Vite proxies `/api` to port 8000, so the two halves find each other with no
configuration. Point them somewhere else with `VITE_ENGINE`.

**One process instead of two.** `npm run build` writes `dashboard/dist`, and the
engine serves it: with only `uvicorn app:app --port 8000` running, the whole
dashboard, live page included, is at <http://127.0.0.1:8000>.

**No Python at all.** The dashboard still runs. The live page will say the engine
is offline; every other page is precomputed and works exactly as before.

## Reproducing the numbers

The live pipeline needs nothing extra — it is seeded, so the same mode and seed
reproduce the same run. What follows regenerates the **deep-reference** JSON that
the eight study pages read.

Requires Python 3.11+ and Node 20+.

```bash
pip install -r server/requirements.txt

cd analysis
python bench_pricing.py       # ~95s
python bench_forecast.py      # ~8m
python bench_elasticity.py    # ~2m10s
python bench_experiment.py    # ~5m
python bench_dispatch.py      # ~80s

cd ../dashboard
npm install
npm run dev                   # http://localhost:5173
npm run build                 # static site in dist/
npm run build:single          # one self-contained HTML in dist-single/
```

Every script fixes its seeds, so a clean run on the same library versions
reproduces the published figures. The live engine is seeded the same way: the
run bar shows the seed it used, and re-entering it reproduces that run exactly. Results are not bit-identical across
numpy / pandas / LightGBM upgrades. Total runtime is about eighteen minutes.

## Where the model comes from

| Component | Form | Source |
|---|---|---|
| Conversion curve | `C(p, w) = α·(p/p₀)^(−β)·exp(−β_w·w)` | PTv1, rideshare-industry engineering literature (2020) |
| Wait-time law | `ETA(a) = √(π/(γ·a))` | PTv2, rideshare-industry engineering literature (2020) |
| Capacity identity | `L = I + (t+T)·Q` | Castillo, Knoepfle & Weyl, EC 2017 |
| Price elasticity range | 0.88–1.42 at peak, ×1.18 off-peak | Peak band from List, Muir, Pope & Sun, *RESTUD* 90(6); the off-peak scaling is a modelling choice |
| Driver labour supply elasticity | 1.20 | Angrist, Caldwell & Hall, *AEJ:Applied* 13(3) |
| Spatial supply response | softmax on zone earnings | Besbes, Castro & Lobel, *Management Science* |
| Platform take rate | 14% | Rideshare-platform disclosure, "Let's talk about rideshare pricing" (2026) |

Full citations, with the figures read off each source, are in the dashboard's
literature section and in `dashboard/src/data/literature.js`.

## Scope and limitations

- **No proprietary or real rideshare company data is used.** Everything is
  synthetic. The numbers describe a simulator, not a business. What transfers is
  the method.
- Results are conditional on the simulator's functional form. The conversion
  curve is iso-elastic and the wait-time law is a spatial-Poisson approximation;
  both come from published rideshare-marketplace descriptions, but a real market
  has heterogeneous rider patience, multi-product substitution, driver rejection
  behaviour and competing platforms, none of which are modelled.
- One city, six zones, one product. No pooled rides, scheduled rides, airport
  queueing rules, bikes or scooters.
- This is a design study, not production engineering. Serving a pricing model at
  real-world rideshare-platform scale is a separate discipline.

## Design notes

- Charts never use two y-scales for a comparison; where two measures of
  different magnitude belong together they are either indexed to a common base
  or drawn as stacked panels sharing one x-axis.
- The categorical palette and its slot ordering were run through a
  colour-vision-deficiency validator (adjacent-pair ΔE ≥ 8, normal-vision
  ΔE ≥ 15) in both light and dark modes.
- Negative results are reported: the burn-in arm cost 20% in variance, a finer
  value-function state space made dispatch worse, recency weighting traded
  accuracy for lower bias, and the value-function dispatch gain is an order of
  magnitude below what the industry reports in production.
- The project was put through two adversarial correctness reviews, and the
  numbers here are the corrected ones. The offline benchmarks gave up three real
  bugs: a fuzzy RD centred on the displayed surge level rather than the rounding
  boundary (both sides faced the same price), 2SLS standard errors formed from
  fitted rather than actual regressors, and a dispatch comparison in which each
  policy drew its own demand stream. The live engine gave up six more:
  - every peak-hour elasticity cell silently fell back to the pooled estimate in
    the default mode, because a fixed row threshold does not survive peak hours
    being 7 of 24 on weekdays only;
  - the geo-split designs reported standard errors computed over ~1,300
    zone-hours when the randomisation unit is the *zone*, understating the spread
    about twelvefold and making a hopeless design look precise;
  - the treated and control arms of the ground-truth counterfactual desynchronised,
    because Poisson draws consume a variable number of uniforms and so shifted
    every structural shock drawn after them; the outcome draws now come from a
    separate stream, which restores common random numbers;
  - the constant-fare benchmark was grid-searched on revenue while the stage
    selected on welfare, handicapping the baseline;
  - the value of the weather and event features was measured against the ladder
    winner rather than the matched ablation, overstating it by ~60%;
  - and two selection rules quietly dropped their own eligibility requirement when
    nothing qualified. They now say so, in red, when it happens.
