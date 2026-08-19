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
| 01 | Surge pricing engine | What should the price be right now? | Dynamic pricing serves **+52% more rides** than the revenue-optimal *static* price at +3.1% bookings; under-pricing 30% costs **52% of welfare**, over-pricing 30% costs 6% |
| 02 | Demand forecasting | How many requests are coming, and how sure are we? | LightGBM (Poisson) at **MASE 0.599**, 37% better than seasonal naive; conformal calibration lifts 80% interval coverage from 69.8% → **82.4%** |
| 03 | Price elasticity | How much does demand respond to price? | Naive OLS **+19% biased**, double ML still **+3.0%**, randomised price experiment **+0.6%**; four distinct elasticities differ by ~4× |
| 04 | Experiment design | How do we measure a pricing change honestly? | Rider-level A/B overstates a −2.82% effect as −6.50%; a naive geo split gets the **sign wrong 58%** of the time; switchback + CUPED cuts variance **91%** |
| 05 | Dispatch & matching | Which driver should take this ride? | Bipartite matching **+12.7% rides** over greedy; an online TD value function adds **+1.7% rides** and **−7.6% unavailability** on top |
| 06 | Literature review | What is already known? | 31 primary sources, 90 verified figures, plus an explicit list of widely repeated numbers that could **not** be verified |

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
  bench_forecast.py     feature construction, rolling-origin backtest, 8 models
                        x 6 horizons, quantile heads + split-conformal
  bench_elasticity.py   7 estimators scored on bias, the four-estimand ladder,
                        segment heterogeneity, and the policy-value replay
  bench_experiment.py   ground-truth global treatment effect, 11 designs x 24
                        randomisation draws, block-length sweep, carryover
                        profile, burn-in and CUPED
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
pip install numpy pandas scipy scikit-learn lightgbm statsmodels

cd analysis
python bench_pricing.py       # ~70s
python bench_forecast.py      # ~5m
python bench_elasticity.py    # ~60s
python bench_experiment.py    # ~2m40s
python bench_dispatch.py      # ~2m

cd ../dashboard
npm install
npm run dev                   # http://localhost:5173
npm run build                 # static site in dist/
npm run build:single          # one self-contained HTML in dist-single/
```

Every script fixes its seeds, so a clean run reproduces the published figures
exactly. Total runtime is about twelve minutes.

## Where the model comes from

| Component | Form | Source |
|---|---|---|
| Conversion curve | `C(p, w) = α·(p/p₀)^(−β)·exp(−β_w·w)` | PTv1, Lyft Engineering (2020) |
| Wait-time law | `ETA(a) = √(π/(γ·a))` | PTv2, Lyft Engineering (2020) |
| Capacity identity | `L = I + (t+T)·Q` | Castillo, Knoepfle & Weyl, EC 2017 |
| Price elasticity range | 0.88–1.68 by zone × peak | List, Muir, Pope & Sun, *RESTUD* 90(6) |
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
- Negative results are reported: the burn-in arm did not help, a finer
  value-function state space made dispatch worse, and recency weighting traded
  accuracy for lower bias.
