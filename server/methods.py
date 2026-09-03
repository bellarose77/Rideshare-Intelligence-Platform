"""The methodology catalogue.

Every approach the live pipeline can run is described here once, in two
registers: a plain-language explanation anyone can follow, and a technical one
for a reader who wants the estimator. The dashboard renders both from this
file, so the explanation and the code that runs can never drift apart.

`level` is the rung on the ladder, 1 = simplest. `cost` is a rough relative
compute cost, used only to explain why the simple ones are worth keeping.
"""

STAGES = [
    {
        "key": "generate",
        "title": "Generate the market",
        "short": "Simulate a city and its ride history",
        "simple": (
            "Before we can test any method we need a world to test it in. This step "
            "invents a city with six neighbourhoods and plays it forward hour by "
            "hour: people request rides, drivers come online, prices are set, some "
            "riders accept and some give up. The result is an ordinary-looking "
            "history of a ride-hail business."
        ),
        "advanced": (
            "A discrete-time marketplace simulator. Latent demand is a "
            "seasonal-plus-shock intensity per zone-hour; supply responds on an "
            "extensive margin (city-wide driver-hours, elasticity 1.2 in expected "
            "earnings) and a spatial margin (softmax over zone earnings). The market "
            "clears by fixed-point iteration on busy drivers, with wait time from "
            "the spatial-Poisson law ETA(a) = sqrt(pi / (gamma * a)) and conversion "
            "from an iso-elastic price response times an exponential wait penalty. "
            "Throughput is capped by the wild-goose-chase identity "
            "L = I + (t + T) * Q."
        ),
        "why": (
            "Because it is a simulation, every structural parameter is known. That "
            "is the whole point: a causal estimator cannot be graded on real data, "
            "since the true answer is not observable. Here it is."
        ),
    },
    {
        "key": "forecast",
        "title": "Forecast demand",
        "short": "How many ride requests are coming?",
        "simple": (
            "A pricing engine has to act before it knows what demand will be, so it "
            "prices against a forecast. We try eight ways of predicting the next "
            "hour's requests, from 'assume it looks like last week' up to a tuned "
            "gradient-boosting model, and keep whichever is most accurate on data it "
            "has never seen."
        ),
        "advanced": (
            "Direct multi-horizon forecasting on a zone-hour panel. Features are "
            "lags at h, h+1, h+2, 24, 48, 72, 168 and 336, rolling means and "
            "dispersion computed strictly at the forecast origin, Fourier calendar "
            "terms, and exogenous weather / event covariates. Evaluation is a "
            "rolling-origin backtest scored on MASE against a seasonal-naive "
            "benchmark, because under non-stationarity only order-preserving "
            "out-of-sample schemes are unbiased."
        ),
        "why": (
            "The winner is not a trophy. Its residual scatter becomes the demand "
            "uncertainty the pricing controller in step 4 has to price against, so a "
            "better forecast shows up as more rides later in this same run."
        ),
    },
    {
        "key": "elasticity",
        "title": "Estimate price elasticity",
        "short": "How much does demand respond to price?",
        "simple": (
            "To choose a price you need to know how many riders you lose by charging "
            "more. The obvious way — look at history, compare busy expensive hours "
            "with quiet cheap ones — gives the wrong answer, because prices went up "
            "*because* demand was high. We run seven ways of answering it and score "
            "each against the number the simulator actually used."
        ),
        "advanced": (
            "The estimand is the structural elasticity in the conversion curve. "
            "Identification is the whole problem: the surge controller sets price as "
            "a function of latent demand, so price is endogenous. The ladder walks "
            "from naive OLS through fixed effects, cross-fitted double machine "
            "learning, a supply-shifter instrument (invalid under congestion), a "
            "fuzzy regression discontinuity at the surge-rounding boundary, and a "
            "randomised price perturbation instrumented by its own assignment."
        ),
        "why": (
            "The chosen elasticity is fed straight into the PrimeTime controller in "
            "the next step. A biased elasticity is not an academic problem — it makes "
            "the controller mis-price, and the run measures how much that costs."
        ),
    },
    {
        "key": "pricing",
        "title": "Choose a pricing policy",
        "short": "What should the price be right now?",
        "simple": (
            "Now we can actually price. Six policies compete on the same city and "
            "the same demand: charge one flat fare; charge the best possible flat "
            "fare; surge when drivers get busy; surge by inverting the demand curve; "
            "surge to protect a wait-time target; and do that last one while sharing "
            "drivers sensibly across neighbourhoods."
        ),
        "advanced": (
            "Four generations of the published PrimeTime formulation plus two "
            "controls. PTv0 triggers on projected utilisation (M/M/c intuition); "
            "PTv1 inverts the conversion curve to hold a utilisation target; PTv2 "
            "targets ETA using the spatial-Poisson law; PTv3 spends the same coverage "
            "budget across zones by equalising marginal retained demand. The static "
            "arm is grid-searched on the same welfare criterion the stage selects "
            "on, so the comparison is against the strongest optimised constant "
            "price rather than a straw man."
        ),
        "why": (
            "This is where steps 2 and 3 pay off or fail to. The controller runs on "
            "the elasticity chosen in step 3 and prices against a forecast whose "
            "error is the one measured in step 2."
        ),
    },
    {
        "key": "experiment",
        "title": "Design the experiment",
        "short": "How do we prove a pricing change worked?",
        "simple": (
            "Suppose we want to raise fares a few per cent and find out whether "
            "that helped or hurt. How do we measure it? The obvious answer — show "
            "half the riders the new prices — is wrong here, because both halves "
            "are competing for the same drivers. We try five designs and compare "
            "each with the answer we can compute directly."
        ),
        "advanced": (
            "The treatment is a 6% fare-level change - fare-level rather than a "
            "service-target change because every policy in the pricing ladder "
            "responds to it, and the experiment has to be able to test whichever "
            "policy won. The global treatment effect is "
            "computed by counterfactual simulation of both arms on one demand path. "
            "Designs: rider-level Bernoulli split, cluster (geo) randomisation with "
            "and without pre-period normalisation, and time-blocked switchbacks "
            "analysed at the randomisation unit, with a CUPED covariate. Each is "
            "replicated over independent randomisation draws and scored on bias, "
            "variance, and 95% interval coverage."
        ),
        "why": (
            "A pricing team ships or kills changes on the strength of these numbers. "
            "Getting the design wrong does not add noise, it adds bias — and the run "
            "shows the sign and size of it."
        ),
    },
    {
        "key": "dispatch",
        "title": "Match riders to drivers",
        "short": "Which driver should take this ride?",
        "simple": (
            "Pricing decides how many people want a ride. Dispatch decides how many "
            "of them get one. We compare sending the nearest free driver to each "
            "request in turn, against solving the whole batch of waiting riders at "
            "once, against a version that also considers where each trip leaves the "
            "driver."
        ),
        "advanced": (
            "A discrete-event city on a grid with individual riders and drivers. "
            "Greedy FCFS versus maximum-weight bipartite matching solved by the "
            "Hungarian method (the LP relaxation is integral on bipartite graphs), "
            "versus the same solver with edge weights of "
            "fare - c*pickup + gamma^d V(dest) - V(origin), where V is a state-value "
            "function over zone x hour learned online by temporal-difference updates."
        ),
        "why": (
            "All three policies face an identical, pre-generated stream of riders, so "
            "the comparison is paired. Sharing one random stream would let each "
            "policy quietly perturb its own demand."
        ),
    },
]

# --------------------------------------------------------------------------
# The approach ladders. `level` 1 is the simplest thing that could work.
# --------------------------------------------------------------------------
LADDERS = {
    "forecast": [
        {
            "id": "naive",
            "level": 1,
            "name": "Naive (last observation)",
            "family": "baseline",
            "cost": 1,
            "simple": "Predict that the next hour looks exactly like the hour just gone.",
            "advanced": "y_hat(t+h) = y(t). The random-walk benchmark; optimal only if demand is a martingale.",
            "fails": "Ride demand has a strong daily shape, so this is wrong by the size of the daily swing at every turning point.",
        },
        {
            "id": "snaive",
            "level": 2,
            "name": "Seasonal naive (same hour last week)",
            "family": "baseline",
            "cost": 1,
            "simple": "Predict that this Tuesday 5pm looks like last Tuesday 5pm.",
            "advanced": "y_hat(t+h) = y(t+h-168). Also the MASE denominator, so it is the line every other model must beat to be worth deploying.",
            "fails": "Carries last week's noise, weather and one-off events straight into this week's forecast.",
        },
        {
            "id": "hist",
            "level": 3,
            "name": "Historical mean by zone x day x hour",
            "family": "baseline",
            "cost": 1,
            "simple": "Average every past Tuesday-5pm-in-Downtown and use that.",
            "advanced": "Cell means over (zone, day-of-week, hour-of-day), fitted on the training window only. A saturated categorical model with no pooling.",
            "fails": "Cannot react to anything recent - a heat wave, a closure, a growing market.",
        },
        {
            "id": "ridge",
            "level": 4,
            "name": "Ridge regression on lags and calendar",
            "family": "linear",
            "cost": 2,
            "simple": "A straight-line formula that mixes recent history with the time of day.",
            "advanced": "L2-penalised linear model on the full lag / rolling / Fourier feature matrix. Cheap, stable, and a genuine test of whether the relationship is close to linear.",
            "fails": "Cannot represent interactions - the evening peak behaves differently in the suburbs than downtown, and a linear model has to average the two.",
        },
        {
            "id": "gbm",
            "level": 5,
            "name": "Gradient boosting (squared loss)",
            "family": "boosting",
            "cost": 6,
            "simple": "Hundreds of small decision trees, each fixing the mistakes of the ones before it.",
            "advanced": "LightGBM, histogram-based, on the same features. Captures interactions and thresholds without being told about them; the M5 competition winner was an ensemble of exactly this.",
            "fails": "Cannot extrapolate a trend beyond the levels it saw in training, so a growing market is systematically under-forecast.",
        },
        {
            "id": "gbm_noexo",
            "level": 5,
            "name": "Gradient boosting, no weather or events",
            "family": "boosting",
            "cost": 6,
            "simple": "The same model with the weather feed and event calendar taken away - an ablation, to price what that context is worth.",
            "advanced": "Identical hyper-parameters and folds, feature set restricted to lags and calendar. The gap to the full model is the marginal value of exogenous context, which grows with horizon.",
            "fails": "Not a candidate for deployment - it exists to be subtracted.",
        },
        {
            "id": "gbm_poisson",
            "level": 6,
            "name": "Gradient boosting, Poisson objective",
            "family": "boosting",
            "cost": 6,
            "simple": "The same trees, but told that it is predicting a count that can never be negative and that gets noisier as it gets bigger.",
            "advanced": "Log-link Poisson deviance rather than squared error. Matches the mean-variance relationship of arrival counts, so the loss stops over-weighting errors in busy cells.",
            "fails": "Still cannot extrapolate; the log link makes large over-predictions cheaper than they should be in some regimes.",
        },
        {
            "id": "gbm_recency",
            "level": 6,
            "name": "Gradient boosting, recency-weighted",
            "family": "boosting",
            "cost": 6,
            "simple": "The same model, but recent weeks count for more than old ones.",
            "advanced": "Exponential sample weights on training age. Targets the level bias a tree ensemble accumulates on a trending series, trading a little accuracy for a lot less bias.",
            "fails": "Throws away information; on a stationary stretch it is strictly worse.",
        },
    ],
    "elasticity": [
        {
            "id": "ols",
            "level": 1,
            "name": "Naive OLS: rides on price",
            "family": "observational",
            "cost": 1,
            "simple": "Look at all the history and see how ride counts move with price.",
            "advanced": "log C = a - beta log p, no controls. Estimates the equilibrium correlation, not the demand curve.",
            "fails": "Price rose because demand rose. The coefficient absorbs the demand shock that caused the price.",
        },
        {
            "id": "ols_fe",
            "level": 2,
            "name": "OLS with zone / hour / day fixed effects",
            "family": "observational",
            "cost": 1,
            "simple": "The same regression, but comparing like with like - same neighbourhood, same hour, same day of week.",
            "advanced": "Absorbs additive predictable demand. Residual endogeneity is whatever the controller reacts to that the dummies cannot see.",
            "fails": "The surge engine responds to the *residual* shock, which is exactly what the fixed effects leave behind.",
        },
        {
            "id": "ols_fe_wait",
            "level": 3,
            "name": "OLS + fixed effects + wait time",
            "family": "observational",
            "cost": 1,
            "simple": "Adds how long riders had to wait, since that also drives whether they book.",
            "advanced": "Correct specification of the conversion curve, wrong identification. Conditioning on a post-treatment mediator also opens a collider path through supply.",
            "fails": "Better specified and still biased - a reminder that specification and identification are different problems.",
        },
        {
            "id": "dml",
            "level": 4,
            "name": "Double machine learning",
            "family": "observational",
            "cost": 5,
            "simple": "Use a flexible model to strip out everything predictable from both price and demand, then look at what is left.",
            "advanced": "Cross-fitted partialling-out with Neyman-orthogonal scores (Chernozhukov et al. 2018). Removes regularisation bias from the nuisance estimates.",
            "fails": "Removes regularisation bias, never omitted-variable bias. Where it lands close, check whether it is exploiting exogenous engine noise by accident.",
        },
        {
            "id": "iv_supply",
            "level": 5,
            "name": "Instrument with a driver-supply shock",
            "family": "quasi-experimental",
            "cost": 2,
            "simple": "Use random swings in how many drivers are online as a lever that moves price without moving how much riders want a ride.",
            "advanced": "Textbook supply-shifter 2SLS. In a congested marketplace the exclusion restriction fails: supply also moves conversion directly through wait time.",
            "fails": "Invalid by construction here, and the run shows the direction and size of the failure.",
        },
        {
            "id": "rd",
            "level": 6,
            "name": "Fuzzy RD at the surge rounding boundary",
            "family": "quasi-experimental",
            "cost": 2,
            "simple": "Displayed surge is rounded to the nearest step. Riders either side of a rounding boundary are alike, but pay different prices.",
            "advanced": "Local linear fuzzy RD; the running variable must be centred on the rounding boundary, not on the displayed level, or both sides face the same price and it identifies nothing.",
            "fails": "Local to the threshold and to the surge levels where rounding bites; wide intervals from a narrow bandwidth.",
        },
        {
            "id": "experiment",
            "level": 7,
            "name": "Randomised price perturbation",
            "family": "experimental",
            "cost": 3,
            "simple": "Deliberately nudge prices up and down at random, then measure what happens.",
            "advanced": "Log-normal perturbation applied on top of the engine's price, used as its own instrument in 2SLS with day-clustered errors. Assignment is independent of demand by construction.",
            "fails": "Costs real rider experience to run, and identifies the local effect at the perturbation scale.",
        },
    ],
    "pricing": [
        {
            "id": "flat",
            "level": 1,
            "name": "Flat fare (1.00x)",
            "family": "static",
            "cost": 1,
            "simple": "Charge the same price all the time.",
            "advanced": "Multiplier pinned at 1.0. The reference arm, not a serious candidate.",
            "fails": "At peak the market saturates: every driver is on a long pickup and riders abandon.",
        },
        {
            "id": "static",
            "level": 2,
            "name": "Best constant fare (grid-searched)",
            "family": "static",
            "cost": 4,
            "simple": "Still one price all day, but the best possible one - found by trying a range and keeping the winner.",
            "advanced": "Grid search on welfare - the same criterion the stage selects on, so the baseline is the strongest constant fare there is rather than a straw man. This is the honest benchmark: Banerjee, Riquelme & Johari prove a well-chosen static price cannot be beaten by any dynamic policy in a *stationary* queueing model.",
            "fails": "Has to be high enough for the peak, so it prices the off-peak out of the market.",
        },
        {
            "id": "ptv0",
            "level": 3,
            "name": "PTv0 - surge on utilisation",
            "family": "dynamic",
            "cost": 1,
            "simple": "When drivers get busy, put the price up.",
            "advanced": "M/M/c intuition: surge as a function of projected utilisation. A trigger, not a controller - there is no model of how riders respond.",
            "fails": "Over- and under-shoots, because it never learns how much demand a given price increase removes.",
        },
        {
            "id": "ptv1",
            "level": 4,
            "name": "PTv1 - invert the demand curve",
            "family": "dynamic",
            "cost": 1,
            "simple": "Work out what price would leave exactly the right number of drivers free, and charge that.",
            "advanced": "Solve C(p) for the price that holds a utilisation target, using the elasticity estimated in the previous step. The first version that is a controller rather than a trigger.",
            "fails": "Only as good as the elasticity it is given - which is why the previous step matters.",
        },
        {
            "id": "ptv2",
            "level": 5,
            "name": "PTv2 - target a wait time",
            "family": "dynamic",
            "cost": 1,
            "simple": "Pick the wait time you want riders to see, and set the price that delivers it.",
            "advanced": "Invert ETA(a) = sqrt(pi/(gamma a)) for the availability that meets the target, then price so realised demand leaves that many drivers free. Riders experience wait time, not utilisation.",
            "fails": "Forces one target on every zone, which is wasteful when zones differ in area.",
        },
        {
            "id": "ptv3",
            "level": 6,
            "name": "PTv3 - allocate coverage across zones",
            "family": "dynamic",
            "cost": 2,
            "simple": "Zones share one pool of drivers, so decide where coverage is worth most instead of demanding the same wait everywhere.",
            "advanced": "Spend the same total idle-driver budget as PTv2, allocated greedily to equalise marginal retained demand across zones, then price each zone to the throughput its allocation supports.",
            "fails": "Needs a demand forecast per zone; a bad forecast misallocates the whole budget.",
        },
    ],
    "experiment": [
        {
            "id": "user_split",
            "level": 1,
            "name": "Rider-level A/B (50/50)",
            "family": "naive",
            "cost": 3,
            "simple": "Show half the riders the new prices and half the old ones.",
            "advanced": "Bernoulli assignment at the request level. Standard everywhere else, and structurally broken here: both arms draw on one driver pool.",
            "fails": "Treated riders ride less, which frees drivers and shortens the wait for the control arm. The contrast is measured at a contaminated wait time.",
        },
        {
            "id": "geo_naive",
            "level": 2,
            "name": "Geo split, difference in means",
            "family": "cluster",
            "cost": 3,
            "simple": "Give the new prices to half the neighbourhoods.",
            "advanced": "Cluster randomisation over six zones, analysed as a raw difference in means.",
            "fails": "Zones differ by an order of magnitude in size, so whichever three land in treatment determines the answer.",
        },
        {
            "id": "geo_norm",
            "level": 3,
            "name": "Geo split, pre-period normalised",
            "family": "cluster",
            "cost": 3,
            "simple": "Same idea, but each neighbourhood is compared with its own recent history first.",
            "advanced": "Divide each cell by its pre-period mean before contrasting arms - a difference-in-differences in ratio form.",
            "fails": "Fixes the level imbalance, not the spillover: drivers relocate out of treated zones into control ones.",
        },
        {
            "id": "switchback",
            "level": 4,
            "name": "Switchback on time blocks",
            "family": "temporal",
            "cost": 6,
            "simple": "Switch the whole city between old and new prices every few hours, and compare the blocks.",
            "advanced": "Randomise whole-city time blocks; analyse at the block level, because the block is the randomisation unit. Block length is the bias-variance dial: state carries across boundaries.",
            "fails": "Carryover biases short blocks and few-blocks means high variance. There is no length that removes both.",
        },
        {
            "id": "switchback_cuped",
            "level": 5,
            "name": "Switchback + CUPED",
            "family": "temporal",
            "cost": 6,
            "simple": "The same switchback, but each block is adjusted for how busy that hour of the week usually is.",
            "advanced": "Regression adjustment on a pre-period covariate (Deng, Xu, Kohavi & Walker 2013). Variance falls by roughly 1 - rho^2; it is orthogonal to treatment, so it cannot repair bias.",
            "fails": "Pure variance reduction. Applying it to a biased design just makes the wrong answer look more precise.",
        },
    ],
    "dispatch": [
        {
            "id": "greedy",
            "level": 1,
            "name": "Greedy nearest driver",
            "family": "heuristic",
            "cost": 3,
            "simple": "Take the rider who has waited longest and send them the closest free driver.",
            "advanced": "First-come-first-served with a nearest-neighbour rule. Locally optimal, globally poor.",
            "fails": "Commits a driver early who was the only sensible option for the next request, so the batch as a whole is served badly.",
        },
        {
            "id": "hungarian",
            "level": 2,
            "name": "Batch bipartite matching",
            "family": "optimisation",
            "cost": 5,
            "simple": "Wait a moment, collect the riders and drivers available, then solve the whole puzzle at once.",
            "advanced": "Maximum-weight bipartite matching on pickup time, solved exactly by the Hungarian method - the LP relaxation is integral on bipartite graphs, so there is no gap to close.",
            "fails": "Optimises the current batch only; it has no idea that a trip ends somewhere useless.",
        },
        {
            "id": "value",
            "level": 3,
            "name": "Bipartite matching + learned value function",
            "family": "reinforcement learning",
            "cost": 6,
            "simple": "The same solver, but it also asks: where does this trip leave the driver, and is that a good place to be?",
            "advanced": "Edge weight becomes fare - c*pickup + gamma^d V(dest) - V(origin), with V over (zone, hour) learned online by temporal-difference updates including idle transitions. The structure reported in production by a major rideshare platform.",
            "fails": "Needs enough transitions per state to learn anything; a finer state space performs worse, not better.",
        },
    ],
}


def catalogue():
    return {"stages": STAGES, "ladders": LADDERS}
