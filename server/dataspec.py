"""Data dictionary for everything the engine generates and returns.

Two halves:

  `generated`  the synthetic marketplace history - one row per zone-hour. This
               is the "raw data" every later stage reads, and it is what a real
               platform's warehouse table would look like if it also logged the
               unobservable quantities.

  `outputs`    what each stage hands back, and which downstream stage consumes
               it. This is the contract the dashboard renders against.

Columns marked ORACLE do not exist in a real dataset. They are the reason the
simulator is worth building: they let an estimator be graded on bias rather
than on how tight its standard errors look. No modelling stage is allowed to
read them, and the dashboard flags them so that is visible.
"""

GENERATED_COLUMNS = [
    # key
    dict(name="hour", type="int", unit="hours since start", role="key",
         desc="Discrete time index. Hour 0 is the first hour of the simulated history.",
         how="Loop counter."),
    dict(name="region", type="string", unit="-", role="key",
         desc="Zone name: Downtown Core, Financial Dist, Airport, University, Waterfront, Suburb North.",
         how="Six zones with different area, demand shape and driver pool."),
    dict(name="region_id", type="int 0-5", unit="-", role="key",
         desc="Numeric zone identifier.", how="Index into the zone table."),
    dict(name="hod", type="int 0-23", unit="hour of day", role="calendar",
         desc="Hour of day.", how="hour mod 24."),
    dict(name="dow", type="int 0-6", unit="day of week", role="calendar",
         desc="Day of week, 0 = first day of the simulation.", how="(hour // 24) mod 7."),
    dict(name="day", type="int", unit="days", role="calendar",
         desc="Day index, used to cut backtest folds without leakage.", how="hour // 24."),
    dict(name="is_weekend", type="0/1", unit="-", role="calendar",
         desc="Weekend flag; changes both the commute and nightlife weights.",
         how="dow >= 5."),

    # demand side
    dict(name="latent_demand", type="float", unit="requests / hour", role="demand",
         desc="Ride requests arriving in this zone-hour, before anyone sees a price.",
         how="Zone base rate times a commute + nightlife + midday shape, times trend "
             "and annual seasonality, times a rain multiplier, times event spikes, "
             "times lognormal over-dispersion."),
    dict(name="rain", type="float >= 0", unit="index", role="exogenous",
         desc="Weather intensity. Only positive shocks matter - rain raises demand.",
         how="AR(1) at daily resolution, clipped at zero."),
    dict(name="event", type="float >= 0", unit="index", role="exogenous",
         desc="Concert / game spikes: a multiplicative bump decaying over three hours.",
         how="Randomly placed, one zone at a time, magnitude 0.9-2.6."),

    # supply side
    dict(name="online_drivers", type="float", unit="driver-hours", role="supply",
         desc="Driver-hours online in this zone-hour.",
         how="City-wide pool responds to expected earnings with elasticity 1.2; the "
             "spatial split is a softmax over zone earnings, so surging one zone "
             "pulls drivers out of its neighbours."),
    dict(name="available_drivers", type="float", unit="driver-hours", role="supply",
         desc="Drivers not currently on a trip or a pickup leg. This is what sets wait time.",
         how="online_drivers minus busy, from the market-clearing fixed point."),
    dict(name="utilization", type="0-1", unit="share", role="supply",
         desc="Share of online drivers who are busy.", how="busy / online."),
    dict(name="driver_earnings_hr", type="float", unit="$ / hour", role="supply",
         desc="Realised gross earnings per online driver-hour; drives next hour's supply.",
         how="gross_bookings * 0.86 / online_drivers."),

    # price and outcome
    dict(name="multiplier", type="float 1.0-3.0", unit="x", role="price",
         desc="Surge multiplier the pricing policy chose for this zone-hour.",
         how="Policy-dependent; see the pricing stage."),
    dict(name="price", type="float", unit="$", role="price",
         desc="Fare quoted this hour = reference fare x multiplier.",
         how="17.50 x multiplier, optionally quantised or perturbed."),
    dict(name="eta", type="float 1.6-30", unit="minutes", role="outcome",
         desc="Expected wait for a driver.",
         how="Spatial-Poisson law ETA(a) = sqrt(pi / (gamma * a)) on available-driver density."),
    dict(name="conversion", type="0-1", unit="share", role="outcome",
         desc="Share of requests that become rides at this price and wait time.",
         how="alpha * (p/p0)^(-beta) * exp(-beta_wait * eta)."),
    dict(name="rides", type="int", unit="rides", role="outcome",
         desc="Completed rides. The headline business outcome.",
         how="min(requests x conversion, wild-goose-chase capacity), then Poisson noise."),
    dict(name="capacity", type="float", unit="rides / hour", role="outcome",
         desc="Most trips the driver pool could complete at this wait time.",
         how="L / (t + T) from the capacity identity L = I + (t + T) Q."),
    dict(name="unavailability", type="0-1", unit="share", role="outcome",
         desc="Requests that wanted a ride but hit the capacity ceiling.",
         how="max(demand - capacity, 0) / demand."),
    dict(name="gross_bookings", type="float", unit="$", role="outcome",
         desc="Rides x price. What riders paid in total.", how="rides * price."),
    dict(name="rider_surplus", type="float", unit="$", role="outcome",
         desc="Money-metric consumer surplus: the demand curve above price, net of the "
              "model-implied value of waiting.",
         how="Integral of the demand curve from p to a 6x choke price, minus "
             "(beta_wait / beta_price) * price * eta * rides."),

    # oracle columns - not available in any real dataset
    dict(name="beta_true", type="float 0.88-1.68", unit="elasticity", role="ORACLE",
         desc="The true price elasticity of conversion in force for this cell.",
         how="Zone-specific base value, scaled 1.18x off-peak."),
    dict(name="demand_forecast", type="float", unit="requests / hour", role="ORACLE",
         desc="What the pricing engine believed demand would be when it set the price.",
         how="latent_demand times lognormal noise whose spread is the forecast error "
             "handed over by the forecasting stage."),
    dict(name="supply_shock", type="float", unit="log points", role="ORACLE",
         desc="The exogenous driver-supply innovation for this cell. Used as an "
              "instrument - and shown to be an invalid one.",
         how="Normal(0, 0.05) applied multiplicatively to online drivers."),
    dict(name="price_jitter", type="float", unit="log points", role="ORACLE",
         desc="The randomised price perturbation, when the experiment arm is running. "
              "Zero otherwise.",
         how="Normal(0, 0.14) applied on top of the engine's multiplier."),
    dict(name="multiplier_raw", type="float", unit="x", role="ORACLE",
         desc="The multiplier before display rounding. The running variable for the "
              "regression-discontinuity design.",
         how="Policy output before quantisation to 0.25x steps."),
    dict(name="is_peak", type="0/1", unit="-", role="derived",
         desc="Weekday commute hours (07-09, 16-19). Elasticity differs across this split.",
         how="hour of day in the peak set and dow < 5."),
    dict(name="assigned", type="0/1", unit="-", role="experiment",
         desc="Treatment assignment for this cell, when an experiment is running.",
         how="Set by the experiment stage's randomisation."),
    dict(name="rides_ctrl / rides_treat", type="int", unit="rides", role="experiment",
         desc="Rides split by arm, for the rider-level design where both arms share "
              "one zone-hour and one driver pool.",
         how="Requests are split by the assignment share; both arms clear against the "
             "same drivers, which is exactly why the design fails."),
]

OUTPUTS = [
    dict(
        stage="generate",
        produces="One row per zone-hour with the columns above, plus totals, an "
                 "hour-of-day profile and a per-zone summary.",
        shape="days x 24 x 6 rows; 60 days = 8,640 rows in a quick run, 17,280 in a full one.",
        consumed_by="every later stage",
    ),
    dict(
        stage="forecast",
        produces="One record per approach with MAE, RMSE, MASE and bias averaged over "
                 "rolling-origin folds; the winner; quantile coverage before and after "
                 "conformal calibration; a week of held-out actual vs. predicted with a "
                 "prediction band; and feature importances.",
        shape="8 approaches x 4 metrics, plus a 168-point series",
        consumed_by="pricing - the winner's residual spread becomes the demand "
                    "uncertainty the controller prices against",
    ),
    dict(
        stage="elasticity",
        produces="One record per estimator with the point estimate, cluster-robust "
                 "standard error, bias against the known truth and whether its 95% "
                 "interval covers; plus a per-zone x peak estimate for the controller.",
        shape="7 estimators, 12 segment estimates",
        consumed_by="pricing - the segment estimates become the controller's belief "
                    "about how riders respond to price",
    ),
    dict(
        stage="pricing",
        produces="One record per policy with rides, bookings, rider surplus, driver "
                 "surplus, platform revenue, welfare, wait times and surge statistics; "
                 "the grid-search curve for the constant-fare arm; and a counterfactual "
                 "run of the winning policy on deliberately naive inputs.",
        shape="6 policies x 15 metrics, plus a grid curve",
        consumed_by="experiment - the winning policy is the one the experiment tests",
    ),
    dict(
        stage="experiment",
        produces="One record per design with the mean estimate over independent "
                 "randomisation draws, bias against the counterfactual truth, spread, "
                 "RMSE, 95% interval coverage and the minimum detectable effect.",
        shape="5 designs x N draws x 8 metrics",
        consumed_by="nothing downstream - this is the measurement layer",
    ),
    dict(
        stage="dispatch",
        produces="One record per matching policy with fill rate, unavailability, pickup "
                 "and total wait, driver utilisation, deadhead share and earnings; an "
                 "hour-of-day profile per policy; and the learned value surface.",
        shape="3 policies x 9 metrics, plus a 6 x 24 value surface",
        consumed_by="nothing downstream",
    ),
]

DATA_SPEC = {
    "generated": {
        "grain": "one row per zone per hour",
        "description": (
            "A synthetic but structurally realistic ride-hail history. Every column a "
            "real platform would have is here, plus a handful that no real platform "
            "can observe - and those are the point."
        ),
        "columns": GENERATED_COLUMNS,
        "oracle_note": (
            "Columns tagged ORACLE are unobservable in reality. No modelling stage "
            "reads them; they exist only to grade the estimators afterwards."
        ),
    },
    "outputs": OUTPUTS,
    "guarantees": [
        "Runs are seeded. The same mode and seed reproduce the same numbers.",
        "No stage sees data from after its own cut-off; every lag is shifted by at "
        "least the forecast horizon.",
        "Ground truth for each estimator is computed by a separate counterfactual "
        "simulation, never from the fit being evaluated.",
        "All dispatch policies face an identical pre-generated stream of riders, so "
        "the comparison is paired.",
    ],
}
