# Marketplace Pricing & ML

A data-science portfolio project built for a **rideshare marketplace / pricing**
role. It is a simulated ride-hail marketplace — built on the equations Lyft has
actually published, calibrated to elasticities from peer-reviewed studies of Lyft
and Uber data — used as a test bed where the right answer is known, plus a React
dashboard that reads the computed results directly.

Nothing in the dashboard is illustrative. Every number is either produced by the
Python in `analysis/` or quoted from a linked primary source.

---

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

## Reproducing it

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
