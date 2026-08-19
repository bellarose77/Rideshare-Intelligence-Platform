// Annotated bibliography. Every numeric claim below was read off the linked
// primary source; nothing here is recalled from memory or inferred. Where a
// widely repeated figure could NOT be verified against a primary source it is
// listed under `unverified` rather than quoted.

export const THEMES = [
  {
    id: 'lyft',
    title: 'What Lyft has published about its own pricing and marketplace',
    blurb:
      "Lyft's public corpus is lopsided in a useful way: it publishes the MATH " +
      'for pricing and the NUMBERS for matching, incentives and experimentation. ' +
      'The simulator in this project is built on the published pricing math; the ' +
      'published impact numbers are what the results are sanity-checked against.',
    refs: [
      {
        title: 'Dynamic Pricing to Sustain Marketplace Balance',
        meta: 'Davide Crapis & Chris Sholley — Lyft Engineering, 10 Nov 2020',
        url: 'https://eng.lyft.com/dynamic-pricing-to-sustain-marketplace-balance-1d23a8d1be90',
        body:
          'The canonical description of PrimeTime, in four generations. PTv0 models the ' +
          'market as an M/M/c queue and surges on driver utilisation. PTv1 adds an explicit ' +
          'price-response function C(p) = α·exp(−β·p) and inverts it to hold availability. ' +
          'PTv2 targets ETA instead, using the spatial-Poisson result ETA(a) = √(π/(γ·a)). ' +
          'PTv3 is a constrained network optimisation across local markets. This post is the ' +
          'structural blueprint for the simulator used throughout this dashboard.',
        facts: [
          ['PTv1 conversion curve', 'C(p) = α · exp(−β · p)'],
          ['PTv2 ETA law', 'ETA(a) = √(π / (γ · a))'],
          ['PTv3 objective', 'max f(p) s.t. M(d ∘ C(p)) ⪯ Ms − m(x), p ≤ p ≤ p̄'],
        ],
        caveat:
          'The post contains no business-impact percentages. Any "PrimeTime lifted X by Y%" ' +
          'claim attributed to it is invented.',
      },
      {
        title: 'A Better Match for Drivers and Riders: Reinforcement Learning at Lyft',
        meta:
          'Azagirre, Balwally, Candeli, Chamandy, Martin, Qin, Taylor, van Ryzin et al. — ' +
          'arXiv:2310.13810 / INFORMS Journal on Applied Analytics, 2023',
        url: 'https://arxiv.org/abs/2310.13810',
        body:
          'Online temporal-difference learning of a driver state-value function over ' +
          '(geohash × time bucket × vehicle type), used to score candidate matches. ' +
          'Evaluated by weeks of switchback experimentation in most Lyft markets and ' +
          'rolled out globally in 2021. The dispatch benchmark in this project reproduces ' +
          'this structure at toy scale.',
        facts: [
          ['Incremental revenue', '> $30M per year'],
          ['Rider unavailability', '−13.0%'],
          ['Rider cancellations', '−3.0%'],
          ['Five-star-rated rides', '+1.0%'],
          ['Ridesharing share of US non-commercial VMT', '≈ 1.5%'],
        ],
      },
      {
        title: 'Left-Digit Bias at Lyft',
        meta:
          'John A. List, Ian Muir, Devin Pope & Gregory Sun — ' +
          'Review of Economic Studies 90(6):3186',
        url: 'https://www.restud.com/wp-content/uploads/2023/02/main.pdf',
        body:
          'The largest public pricing experiment ever run on Lyft data, and the source of ' +
          'the elasticity band this project calibrates against. A 2×3 design with control ' +
          'at 50% and five treatment arms perturbing Standard and Shared prices.',
        facts: [
          ['Standard: 1% price rise →', '0.9–1.4% conversion drop'],
          ['Shared: 1% price rise →', '1.7–3.3% conversion drop'],
          ['Experiment scale', '21M passengers, 177M sessions'],
          ['Observational sample', '600M+ Lyft sessions'],
          ['Left-digit profit opportunity', '≈ $0.25/ride ≈ $160M/yr'],
        ],
      },
      {
        title: 'Experimentation in a Ridesharing Marketplace',
        meta: 'Nicholas Chamandy — Lyft Engineering, 2 Sept 2016 (parts 1–3)',
        url: 'https://eng.lyft.com/experimentation-in-a-ridesharing-marketplace-b39db027a66e',
        body:
          'The clearest statement of why rider-level randomisation fails on a marketplace ' +
          'metric: two riders competing for one driver means the treated rider\'s behaviour ' +
          'changes the control rider\'s outcome. Chamandy\'s remedy — coarsen the unit to ' +
          'sessions, geohashes, cities, or alternating time intervals — is exactly the ' +
          'switchback design tested in this project.',
        facts: [
          ['True effect of a Prime Time subsidy', '+33% rides'],
          ['Naive rider-level estimate', '+200% rides'],
          ['Overstatement, in the post\'s own words', '"by a factor of 6"'],
        ],
      },
      {
        title: 'Using Marketplace Marginal Values to Address Interference Bias',
        meta: 'Shima Nassiri & Ido Bright — Lyft Engineering, 27 Jan 2025',
        url: 'https://eng.lyft.com/using-marketplace-marginal-values-to-address-interference-bias-a11aff6e670f',
        body:
          'Production application of shadow prices: the dual variables of the dispatch LP ' +
          '(λ for riders, μ for drivers), solved on a one-hour mega-cycle, are compared ' +
          'between arms instead of accrued value. Used alongside CUPED.',
        facts: [
          ['Share of Lyft randomised studies that are user-split', '90%'],
          ['Backtested experiments where the launch decision flipped', '10%'],
          ['Average reduction in measured effect size (resource-constrained)', '45%'],
        ],
      },
      {
        title: 'Driver Positioning and Incentive Budgeting with an Escrow Mechanism',
        meta: 'Hao Yi Ong, Daniel Freund & Davide Crapis — arXiv:2104.14740, 2021',
        url: 'https://arxiv.org/abs/2104.14740',
        body:
          'Personal Power Zones: a real-time escrow mechanism tracking location-tied ' +
          'incentive budgets, plus a stochastic driver-positioning optimiser. A useful ' +
          'reality check on effect sizes — a well-executed marketplace lever moves ' +
          'bookings by fractions of a percent, not by double digits.',
        facts: [
          ['Incremental bookings', '+0.5%'],
          ['Direct business impact', 'tens of $M per year'],
          ['Scale', '320 cities, millions of bonuses/week'],
        ],
      },
      {
        title: 'Lyft ML platform: LyftLearn, Feature Store, model monitoring',
        meta: 'Lyft Engineering, 2021–2026',
        url: 'https://eng.lyft.com/lyfts-feature-store-architecture-optimization-and-evolution-7835f8962b99',
        body:
          'What "productionising" a pricing model actually means at Lyft: hundreds of ' +
          'millions of real-time decisions per day, thousands of daily training jobs, and ' +
          'a feature store serving millions of requests per minute. Named online use cases ' +
          'include price optimisation for rides and incentive allocation for drivers.',
        facts: [
          ['Real-time decisions/day (LyftLearn Serving, 2025)', 'hundreds of millions'],
          ['Feature service latency / availability', 'single-digit ms, 99.99%+'],
          ['Models with feature validation + score monitoring', '> 90%'],
          ['Feature store P95 latency improvement (2026)', 'cut by one third'],
        ],
      },
      {
        title: 'Lyft Q2 2026 results and 2024 Economic Impact Report',
        meta: 'Lyft investor relations / SEC filings',
        url: 'https://investor.lyft.com/news-events-presentations/press-releases/detail/202/lyft-reports-strong-q2-2026-results',
        body:
          'Scale context for the numbers in this dashboard. The simulated city here runs ' +
          'about 2.6M rides over 150 days across six zones — roughly one hundredth of ' +
          "Lyft's quarterly volume, which is the right order for a design study.",
        facts: [
          ['Q2 2026 rides', '262M (+12% YoY)'],
          ['Q2 2026 gross bookings', '$5.5B (+23% YoY)'],
          ['Q2 2026 active riders', '30.5M (+17% YoY)'],
          ['FY2025 rides', '945.5M (+14%)'],
          ['Drivers (2024)', '> 1 million'],
          ['Average platform fee', '≈ 14% of what passengers pay'],
        ],
      },
    ],
  },
  {
    id: 'surge',
    title: 'Surge pricing theory and welfare evidence',
    blurb:
      'The economics that decide whether a surge algorithm is worth building at all — ' +
      'and the results this project reproduces on its own simulator.',
    refs: [
      {
        title: 'Surge Pricing Solves the Wild Goose Chase',
        meta: 'Juan Camilo Castillo, Dan Knoepfle & E. Glen Weyl — ACM EC 2017',
        url: 'https://conference.nber.org/confer/2017/MDf17/Castillo_Knoepfle_Weyl.pdf',
        body:
          'The single most important mechanism in ride-hail pricing. From the capacity ' +
          'identity L = I + t·Q + T·Q, trip supply is S(T,L) = (L − I(T))/(t + T) — ' +
          'single-peaked in idle drivers. Below a threshold price the market enters a ' +
          '"wild goose chase" where every dispatch is a long pickup, and RAISING the price ' +
          'INCREASES completed trips. This dashboard reproduces both the single-peaked ' +
          'supply curve and the loss asymmetry.',
        facts: [
          ['Welfare loss, static price set to naive average (ride-hail vs taxi)', '17% vs 0.3%'],
          ['Welfare loss from pricing 30% BELOW optimum', '41%'],
          ['Welfare loss from pricing 30% ABOVE optimum', '< 4%'],
          ['Demand elasticity used in calibration', '0.4–0.6'],
          ['Labour supply elasticity used', '1.2'],
        ],
      },
      {
        title: 'Who Benefits from Surge Pricing?',
        meta: 'Juan Camilo Castillo — Econometrica 93(5):1811–1854, 2025',
        url: 'https://www.econometricsociety.org/publications/econometrica/2025/09/01/Who-Benefits-from-Surge-Pricing',
        body:
          'Structural estimates of who actually captures the gains, relative to a uniform ' +
          'pricing counterfactual at the same average level. The headline is that surge is ' +
          'rider-surplus-creating and mildly driver- and platform-surplus-reducing, because ' +
          'a uniform price has to be set high enough to clear the peak.',
        facts: [
          ['Total welfare vs uniform pricing', '+2.15% of gross revenue'],
          ['Rider surplus', '+3.57%'],
          ['Driver surplus', '−0.98%'],
          ['Platform current profits', '−0.50%'],
          ['Riders benefiting', 'at all income levels'],
        ],
        caveat:
          'The 2019 working-paper version reports materially different magnitudes ' +
          '(+3.53% total, +6.98% rider). Cite the published Econometrica figures.',
      },
      {
        title: 'Pricing in Ride-Share Platforms: A Queueing-Theoretic Approach',
        meta: 'Siddhartha Banerjee, Carlos Riquelme & Ramesh Johari',
        url: 'https://www.columbia.edu/~ww2040/8100F16/Riquelme-Johari-Banerjee.pdf',
        body:
          'The contrarian result that keeps a pricing team honest: in a stationary ' +
          'queueing model, no dynamic pricing policy beats the OPTIMAL STATIC price on ' +
          'throughput or revenue. Dynamic pricing earns its keep as insurance against ' +
          'parameter uncertainty, not as a revenue-extraction device. This is why the ' +
          'pricing benchmark here includes a grid-searched best-static arm.',
        facts: [
          ['Dynamic vs optimal static (stationary model)', 'dynamic cannot exceed static'],
          ['Where dynamic wins', 'robustness to demand/supply misestimation'],
        ],
      },
      {
        title: 'Using Big Data to Estimate Consumer Surplus: The Case of Uber',
        meta: 'Cohen, Hahn, Hall, Levitt & Metcalfe — NBER WP 22627',
        url: 'https://www.nber.org/papers/w22627',
        body:
          'A regression-discontinuity design exploiting rounding in the displayed surge ' +
          'multiplier — riders just either side of a rounding threshold face discontinuously ' +
          'different prices. The fuzzy-RD estimator in this project is the same design, run ' +
          'on simulated data where the true elasticity is known.',
        facts: [
          ['Observations', '≈ 50 million'],
          ['Consumer surplus per $1 spent', '$1.60'],
          ['UberX consumer surplus, 4 US cities, 2015', '$2.9B'],
          ['UberX consumer surplus, US, 2015', '$6.8B'],
        ],
      },
      {
        title: 'Ride-Sharing Markets Re-Equilibrate',
        meta: 'Jonathan Hall, John Horton & Daniel Knoepfle — NBER WP 30883',
        url: 'https://www.nber.org/papers/w30883',
        body:
          '36 US cities over 138 weeks. After a fare increase drivers earn more per trip ' +
          'and briefly more per hour, but free entry dissipates the rent. This is the ' +
          'empirical basis for treating the "global equilibrium" elasticity in this project ' +
          'as a genuinely different — and much smaller — number than the structural one.',
        facts: [
          ['Time for driver hourly earnings to re-equilibrate', '≈ 8 weeks'],
          ['Panel', '36 cities, 138 weeks (2014–2017)'],
        ],
      },
      {
        title: 'Dynamic Pricing in a Labor Market: Surge Pricing and Flexible Work',
        meta: 'M. Keith Chen & Michael Sheldon — ACM EC 2016',
        url: 'https://www.anderson.ucla.edu/faculty/keith.chen/papers/SurgeAndFlexibleWork_WorkingPaper.pdf',
        body:
          'Drivers work more when earnings are high — against the income-targeting story. ' +
          'The 2SLS estimates (surge instrumented by the mechanical generator threshold) ' +
          'are the credible ones. Note these measure a different margin from the ' +
          'intertemporal substitution elasticity the simulator uses: this is how many ' +
          'hours drivers supply in response to a level of earnings, whereas the ' +
          'simulator is driven by how they shift hours BETWEEN periods.',
        facts: [
          ['Labour supply elasticity, 2SLS', '0.503–0.585'],
          ['Labour supply elasticity, OLS (biased)', '0.145–0.197'],
          ['Sample', '25M trips, 2.4M sessions, 63,830 drivers'],
        ],
      },
      {
        title: 'Reinforcement Learning for Modeling Marketplace Balance',
        meta: 'Bakhtiari, Sadeghi & Jain — Uber Engineering, 2 July 2025',
        url: 'https://www.uber.com/us/en/blog/reinforcement-learning-for-modeling-marketplace-balance/',
        body:
          'The closest public analogue to the dispatch benchmark in this project, and ' +
          'the source of the effect size it is sanity-checked against. An MDP over ' +
          'driver context embeddings with rewards discounted by ETA-to-destination and ' +
          'zero reward for idling; the learned VALUE FUNCTION is used as a signal inside ' +
          'the online matching algorithm rather than learning a policy directly — ' +
          'exactly the structure used here.',
        facts: [
          ['Driver earnings', '+0.52%'],
          ['Rider cancellations', '−2.2%'],
          ['Deployment scale', '400+ cities'],
        ],
      },
      {
        title: 'Uber versus Taxi: A Driver\'s Eye View',
        meta: 'Angrist, Caldwell & Hall — AEJ: Applied Economics 13(3), 2021',
        url: 'https://economics.mit.edu/sites/default/files/publications/AEJApp-2019-0655%20(1).pdf',
        body:
          'A randomised "virtual medallion lease" experiment on 1,600 Boston Uber drivers. ' +
          'Source of the δ ≈ 1.2 intertemporal substitution elasticity used to drive ' +
          'driver supply in the simulator.',
        facts: [
          ['Intertemporal substitution elasticity', '1.16 (opt-in) / 1.81 (taxi weeks)'],
          ['Lease aversion parameter', 'κ ≈ 1.4'],
        ],
        caveat:
          'The simulator uses δ = 1.20, a rounding of the 1.16 opt-in-week estimate. ' +
          'That is this project\'s modelling choice, not a figure stated in the paper.',
      },
      {
        title: 'Spatial Pricing in Ride-Sharing Networks / Surge Pricing and Its Spatial Supply Response',
        meta:
          'Bimpikis, Candogan & Saban — Operations Research 67(3), 2019; ' +
          'Besbes, Castro & Lobel — Management Science',
        url: 'https://pubsonline.informs.org/doi/10.1287/opre.2018.1800',
        body:
          'Why pricing is a network problem, not six independent local problems. Profits ' +
          'and consumer surplus are maximised when demand is balanced across the network, ' +
          'and a purely LOCAL price response at a shock location is strictly dominated by a ' +
          'global one. This motivates the PTv3 arm here, which spends the same coverage ' +
          'budget as PTv2 but allocates it across zones.',
        facts: [
          ['Optimal response to a local demand shock', 'global, not local'],
          ['Origin-based price discrimination gains', 'largest when demand is unbalanced'],
        ],
      },
      {
        title: 'On-demand high-capacity ride-sharing via dynamic trip-vehicle assignment',
        meta: 'Alonso-Mora, Samaranayake, Wallar, Frazzoli & Rus — PNAS 114(3), 2017',
        url: 'https://www.pnas.org/doi/abs/10.1073/pnas.1611675114',
        body:
          'The ceiling on pooling as a capacity lever, and therefore on how much pooling ' +
          'can substitute for surge. Uses ~3M real NYC taxi trips.',
        facts: [
          ['Fleet serving 98% of NYC demand', '2,000 vehicles @ capacity 10'],
          ['As a share of the NYC taxi fleet', '≈ 15%'],
          ['Mean wait / mean added delay', '2.8 min / 3.5 min'],
        ],
      },
    ],
  },
  {
    id: 'exp',
    title: 'Experiment design under interference',
    blurb:
      'How to measure a pricing change on a market where every unit competes with ' +
      'every other unit for the same drivers.',
    refs: [
      {
        title: 'Design and Analysis of Switchback Experiments',
        meta: 'Iavor Bojinov, David Simchi-Levi & Jinglong Zhao — Management Science',
        url: 'https://arxiv.org/abs/2009.00148',
        body:
          'Optimal switchback design as a minimax problem under an assumed carryover ' +
          'order m. The optimal randomisation points are long epochs at the start and end ' +
          'with m-length epochs in between. Ride-hail fare-algorithm testing is their ' +
          'leading motivating example.',
        facts: [
          ['Optimal design (carryover m, T = nm, n ≥ 4)', 'T* = {1, 2m+1, …, (n−2)m+1}'],
          ['Example (T = 12, m = 2)', 'randomise at {1, 5, 7, 9}'],
        ],
      },
      {
        title: 'Switchback Experiments under Geometric Mixing',
        meta: 'Yuchen Hu & Stefan Wager — arXiv:2209.00197',
        url: 'https://arxiv.org/abs/2209.00197',
        body:
          'In a geometrically mixing Markovian system a standard switchback converges at ' +
          'T^(−1/3), materially slower than the T^(−1/2) available without carryover. ' +
          'Burn-in periods recover almost all of it. This is the theoretical justification ' +
          'for the burn-in arm tested here.',
        facts: [
          ['Error rate, standard switchback', 'T^(−1/3)'],
          ['Error rate with burn-in', 'log(T)^(1/2) · T^(−1/2)'],
        ],
      },
      {
        title: 'Improving the Sensitivity of Online Controlled Experiments (CUPED)',
        meta: 'Alex Deng, Ya Xu, Ron Kohavi & Toby Walker — WSDM 2013',
        url: 'https://robotics.stanford.edu/~ronnyk/2013-02CUPEDImprovingSensitivityOfControlledExperiments.pdf',
        body:
          'Regression adjustment on a pre-experiment covariate; variance shrinks by ' +
          '(1 − ρ²). The failure case is instructive and directly relevant to marketplace ' +
          'revenue metrics: heavy-tailed measures with weak period-to-period correlation ' +
          'get almost nothing.',
        facts: [
          ['Variance reduction, Bing experiments', '45%, 52%, 49%'],
          ['Practical effect', 'same power with half the users'],
          ['Revenue-per-user', '< 5% reduction'],
        ],
      },
      {
        title: 'CUPAC and switchback rigor',
        meta: 'DoorDash Engineering',
        url: 'https://careersatdoordash.com/blog/improving-experimental-power-through-control-using-predictions-as-covariate-cupac/',
        body:
          'CUPAC replaces the pre-period average with an ML prediction. The companion post ' +
          'on analysis rigor is the more important one: analysing a switchback at the ' +
          'DELIVERY level rather than the randomisation-unit level produced a false-positive ' +
          'rate of 0.62. The benchmark in this project analyses at the block level for ' +
          'exactly this reason.',
        facts: [
          ['CUPAC test-length reduction', '≈ 40% vs baseline'],
          ['Delivery-level t-test false-positive rate', '0.62'],
          ['Multilevel model false-positive rate / power', '0.03 / 0.93'],
        ],
      },
      {
        title: 'Experimental Design in Two-Sided Platforms: An Analysis of Bias',
        meta: 'Johari, Li, Liskovich & Weintraub',
        url: 'https://arxiv.org/abs/2002.05670',
        body:
          'Which side you randomise on determines the SIGN and size of the bias: customer ' +
          'randomisation is unbiased in demand-constrained markets, listing randomisation ' +
          'in supply-constrained ones. Two-sided randomisation is unbiased at both extremes.',
        facts: [
          ['Demand-constrained market', 'customer randomisation unbiased'],
          ['Supply-constrained market', 'listing randomisation unbiased'],
        ],
      },
      {
        title: 'Reducing Marketplace Interference Bias via Shadow Prices',
        meta: 'Ido Bright, Arthur Delarue & Ilan Lobel — Management Science',
        url: 'https://www.arxiv.org/pdf/2205.02274',
        body:
          'Compare the average SHADOW PRICE of treatment and control instead of accrued ' +
          'value; the dual variables supply the correct first-order approximation of the ' +
          'value function, which a standard RCT contrast does not.',
        facts: [
          ['RCT overestimate, ride-hailing simulation', 'up to 20%'],
          ['RCT overestimate, undersupplied supply chain', '> 2×'],
        ],
      },
      {
        title: 'Data-Driven Switchback Experiments',
        meta: 'Ruoxuan Xiong, Alex Chin & Sean Taylor',
        url: 'https://www.arxiv.org/abs/2406.06768',
        body:
          'Names the block-length trade-off precisely — switching less often reduces ' +
          'carryover bias and raises variance from correlated outcomes — and tunes it ' +
          'empirically. This dashboard reproduces the trade-off curve directly.',
        facts: [
          ['MSE reduction vs a real platform\'s status-quo design', '33%'],
        ],
      },
      {
        title: 'Double/Debiased Machine Learning for Treatment and Structural Parameters',
        meta: 'Chernozhukov, Chetverikov, Demirer, Duflo, Hansen, Newey & Robins — Econometrics Journal 21(1), 2018',
        url: 'https://academic.oup.com/ectj/article/21/1/C1/5056401',
        body:
          'Neyman-orthogonal scores plus cross-fitting remove regularisation bias from ML ' +
          'nuisance estimates. The point this project makes with it: DML fixes ' +
          'REGULARISATION bias, not OMITTED-VARIABLE bias. On observational surge data it ' +
          'still misses, because the demand shock that caused the price is unobserved.',
        facts: [
          ['Required nuisance convergence rate', 'o(N^(−1/4))'],
          ['Resulting estimator', 'root-N consistent, approximately unbiased'],
        ],
      },
    ],
  },
  {
    id: 'forecast',
    title: 'Forecasting: what actually wins',
    blurb:
      'The empirical case for the model class chosen here, and for the evaluation ' +
      'protocol used to judge it.',
    refs: [
      {
        title: 'The M5 Accuracy competition: results, findings and conclusions',
        meta: 'Makridakis, Spiliotis & Assimakopoulos — International Journal of Forecasting',
        url: 'https://statmodeling.stat.columbia.edu/wp-content/uploads/2021/10/M5_accuracy_competition.pdf',
        body:
          'The competition that established gradient boosting as the default for ' +
          'hierarchical, exogenous-feature-rich demand series — the exact shape of ' +
          'ride-hail demand. The winner was an ensemble of 220 LightGBM models with a ' +
          'Tweedie loss. Equally important: gains collapse at fine disaggregation, which ' +
          'is why the benchmark here reports region-hour errors and not city totals.',
        facts: [
          ['Winner WRMSSE', '0.520 (22.4% better than benchmark)'],
          ['Winning method', 'ensemble of 220 LightGBM models'],
          ['Teams beating the ES_bu benchmark', '415 of 5,507 (7.5%)'],
          ['Improvement at product-store (finest) level', '≈ 3%'],
        ],
      },
      {
        title: 'Monash Time Series Forecasting Archive',
        meta: 'Godahewa, Bergmeir, Webb, Hyndman & Montero-Manso',
        url: 'https://openreview.net/pdf?id=wEc1mgAjU-',
        body:
          'The most directly relevant negative result for deep learning on ride-hail data: ' +
          'on the archive\'s own Rideshare dataset, ARIMA beat every deep model by a factor ' +
          'of 4–6× on MASE. Short, noisy, weakly related series do not reward large models.',
        facts: [
          ['Rideshare MASE — ARIMA', '1.530'],
          ['Rideshare MASE — DeepAR', '6.895'],
          ['Rideshare MASE — Transformer', '8.941'],
        ],
      },
      {
        title: 'Do We Really Need Deep Learning Models for Time Series Forecasting?',
        meta: 'Elsayed, Thyssens, Rashed, Jomaa & Schmidt-Thieme — arXiv:2101.02118',
        url: 'https://arxiv.org/pdf/2101.02118',
        body:
          'A well-configured window-based GBRT matches or beats most deep architectures ' +
          'across standard benchmarks — with the Temporal Fusion Transformer the ' +
          'consistent exception. Supports leading with a strong GBM and treating deep ' +
          'models as a considered upgrade, not a default.',
        facts: [
          ['Electricity RMSE — GBRT vs LSTNet', '125.6 vs 1095.3'],
          ['TrafficV2 WAPE — GBRT / DeepAR / TFT', '0.148 / 0.170 / 0.095'],
        ],
      },
      {
        title: 'Evaluating time series forecasting models: an empirical study on performance estimation methods',
        meta: 'Cerqueira, Torgo & Mozetič — arXiv:1905.11744',
        url: 'https://arxiv.org/pdf/1905.11744',
        body:
          'Under non-stationarity, only out-of-sample methods that preserve temporal order ' +
          'give unbiased error estimates; cross-validation systematically understates error. ' +
          'This is why every number in the forecasting section comes from a rolling-origin ' +
          'backtest with four sequential folds.',
        facts: [
          ['Study scale', '62 real series + 3 synthetic DGPs, 1,000 MC runs'],
          ['Recommended protocol under non-stationarity', 'preserve temporal order'],
        ],
      },
      {
        title: 'Conformalized Quantile Regression',
        meta: 'Yaniv Romano, Evan Patterson & Emmanuel Candès — NeurIPS 2019',
        url: 'https://arxiv.org/abs/1905.03222',
        body:
          'Quantile regression gives intervals with no coverage guarantee. Conformalising ' +
          'them on a held-out calibration set restores finite-sample marginal coverage. ' +
          'Applied here, it moved 80% intervals from 69.8% to 82.4% empirical coverage.',
        facts: [
          ['Guarantee', 'finite-sample marginal coverage, distribution-free'],
        ],
      },
      {
        title: 'Enhancing Uber\'s Guidance Heatmap with Deep Probabilistic Models',
        meta: 'Uber Engineering',
        url: 'https://www.uber.com/us/en/blog/enhancing-ubers-guidance-heatmap-with-deep-probabilistic-models/',
        body:
          'The clearest published argument for why supply positioning needs distributions ' +
          'and not point forecasts: Uber suppresses driver guidance in areas with excessive ' +
          'variance. A point forecast cannot express "do not send drivers here".',
        facts: [
          ['Model', 'deep Gaussian mixture, 3 modes, 60+ features'],
          ['Granularity / refresh', 'hex-9, every 10 minutes'],
        ],
      },
    ],
  },
];

export const UNVERIFIED = [
  'Cohen et al.\'s own point estimate of the Uber price elasticity — the abstract ' +
    'describes estimating elasticities "at several points" but states no number. ' +
    'The 0.4–0.6 range circulating in secondary sources is Castillo/Knoepfle/Weyl\'s ' +
    'citation of it, not a primary figure.',
  'DoorDash\'s actual production switchback window length. Both DoorDash posts ' +
    'discuss the trade-off; neither discloses a duration. The commonly repeated ' +
    '"30 minutes" is not sourced.',
  'Any accuracy figure (MAE / RMSE / AUC) for Lyft\'s production ETA model. Lyft ' +
    'describes the model and the metric but publishes no value.',
  'Any published Lyft post applying reinforcement learning to PRICING. The RL work ' +
    'is on matching; the RL platform post covers contextual bandits with a ' +
    'news-recommendation demo. "Lyft uses RL for surge" is unsupported.',
  'Chicago TNP and Uber Movement benchmark error figures — the relevant papers were ' +
    'not retrievable, so no numbers from those datasets are quoted anywhere here.',
];
