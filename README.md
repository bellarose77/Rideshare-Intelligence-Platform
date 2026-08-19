# Marketplace Pricing & ML

A data-science portfolio project built for a **rideshare marketplace / pricing**
role. It is a simulated ride-hail marketplace — built on the equations Lyft has
actually published, calibrated to elasticities from peer-reviewed studies of Lyft
and Uber data — used as a test bed where the right answer is known, plus a React
dashboard that reads the computed results directly.

Nothing in the dashboard is illustrative. Every number is either produced by the
Python in `analysis/` or quoted from a linked primary source.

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
−13% unavailability Lyft reports in production.

## Why a simulator

A causal estimator cannot be graded on real data, because the true parameter is
unknown. Here it is known by construction, so the project can answer questions
that a normal case study cannot:

- Which elasticity estimator is actually **unbiased**, not just precise?
- Which experiment design **recovers an effect we can independently compute**?
- How much is a better elasticity estimate **worth in rides and bookings**?

## What is in it

| # | Section | Question | Headline result |
|---|---------|----------|-----------------|
| 01 | Surge pricing engine | What should the price be right now? | Dynamic pricing beats the revenue-optimal **static** price on every axis: **+46% rides**, +5.4% bookings, +25% rider surplus. Pricing 30% below the optimum costs **45% of welfare**; 30% above costs 11% |
| 02 | Demand forecasting | How many requests are coming, and how sure are we? | LightGBM (Poisson) at **MASE 0.597**, 37% better than seasonal naive; conformal calibration lifts 80% interval coverage from 70.5% → **80.1%** |
| 03 | Price elasticity | How much does demand respond to price? | The textbook supply-shifter IV is **+37% biased** because the exclusion restriction fails in a congested market; a randomised price experiment lands **+0.3%**. Four distinct elasticities differ by **4.0×** |
| 04 | Experiment design | How do we measure a pricing change honestly? | Rider-level A/B overstates a -2.82% effect as -6.50%; a naive geo split gets the **sign wrong 52%** of the time; switchback + CUPED cuts variance **94%** |
| 05 | Dispatch & matching | Which driver should take this ride? | Bipartite matching **+8.6% rides** over greedy; an online TD value function adds a further **+1.3% rides** and **-6.2% unavailability** — an order of magnitude below what Lyft reports, and the section says why |
| 06 | Literature review | What is already known? | 32 primary sources, 94 verified facts and figures, plus an explicit list of widely repeated numbers that could **not** be verified |

## Repository layout

```
start.bat               Windows: double-click to install deps and launch the
                        dashboard in your browser
build.bat               Windows: produce dist/ and a single-file dist-single/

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
  src/sections/         one file per dashboard section
  src/data/*.json       written directly by the benchmark scripts
  src/data/literature.js  the annotated bibliography
  src/theme.js          the chart palette (validated for colour-vision
                        deficiency in both light and dark modes)
```

## Running it

**Windows** — double-click **`start.bat`**. It checks for Node, installs the npm
dependencies on first run, and opens the dashboard in your browser. `build.bat`
produces a static site and a single self-contained HTML file.

**macOS / Linux**

```bash
cd dashboard && npm install && npm run dev
```

## Reproducing the numbers

Requires Python 3.11+ and Node 20+.

```bash
pip install numpy pandas scipy scikit-learn lightgbm statsmodels linearmodels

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
reproduces the published figures. Results are not bit-identical across
numpy / pandas / LightGBM upgrades. Total runtime is about eighteen minutes.

## Where the model comes from

| Component | Form | Source |
|---|---|---|
| Conversion curve | `C(p, w) = α·(p/p₀)^(−β)·exp(−β_w·w)` | PTv1, Lyft Engineering (2020) |
| Wait-time law | `ETA(a) = √(π/(γ·a))` | PTv2, Lyft Engineering (2020) |
| Capacity identity | `L = I + (t+T)·Q` | Castillo, Knoepfle & Weyl, EC 2017 |
| Price elasticity range | 0.88–1.42 at peak, ×1.18 off-peak | Peak band from List, Muir, Pope & Sun, *RESTUD* 90(6); the off-peak scaling is a modelling choice |
| Driver labour supply elasticity | 1.20 | Angrist, Caldwell & Hall, *AEJ:Applied* 13(3) |
| Spatial supply response | softmax on zone earnings | Besbes, Castro & Lobel, *Management Science* |
| Platform take rate | 14% | Lyft, "Let's talk about Lyft pricing" (2026) |

Full citations, with the figures read off each source, are in the dashboard's
literature section and in `dashboard/src/data/literature.js`.

## Scope and limitations

- **No proprietary or real Lyft data is used.** Everything is synthetic. The
  numbers describe a simulator, not a business. What transfers is the method.
- Results are conditional on the simulator's functional form. The conversion
  curve is iso-elastic and the wait-time law is a spatial-Poisson approximation;
  both come from Lyft's published description, but a real market has
  heterogeneous rider patience, multi-product substitution, driver rejection
  behaviour and competing platforms, none of which are modelled.
- One city, six zones, one product. No pooled rides, scheduled rides, airport
  queueing rules, bikes or scooters.
- This is a design study, not production engineering. Serving a pricing model at
  Lyft's published scale is a separate discipline.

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
  magnitude below what Lyft reports in production.
- The project was put through an adversarial correctness review. Three real
  bugs were found and fixed: a fuzzy RD centred on the displayed surge level
  rather than the rounding boundary (both sides faced the same price), 2SLS
  standard errors formed from fitted rather than actual regressors, and a
  dispatch comparison in which each policy drew its own demand stream. The
  numbers here are the corrected ones.
