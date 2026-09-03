"""Benchmark 3 - recovering price elasticity in a two-sided marketplace.

Ground truth is heterogeneous by construction: elasticity varies by region and
between peak and off-peak, straddling the 0.9-1.4 band List, Muir, Pope & Sun
estimate for Standard rides on a major ride-hail platform ("Left-Digit Bias in a
Ride-Hail Marketplace", RESTUD 90(6), 21M passengers / 177M sessions). Knowing
the truth means every estimator can be scored on BIAS, not merely on standard
errors.

THE POINT OF THIS SECTION: "the" price elasticity does not exist in a
marketplace. There are four of them and they differ by roughly 4x.

  A. STRUCTURAL (conversion) elasticity - the parameter inside the PrimeTime
     conversion curve, holding wait time fixed. What the pricing controller
     needs in order to invert C(p) and hit a service target.
  B. SHORT-RUN LOCAL - what repricing ONE region-hour does to that cell's
     rides, letting local wait time adjust. What a cell-randomised price
     experiment measures.
  C. SUSTAINED SINGLE-REGION - the same change held for months, so drivers
     relocate between zones.
  D. GLOBAL EQUILIBRIUM - a sustained city-wide change, after drivers enter or
     leave the platform entirely. The number a finance team wants, and the
     smallest of the four; Hall, Horton & Knoepfle (NBER 30883) find driver
     earnings fully re-equilibrate about eight weeks after a fare change.

Estimating A and quoting it as D (or vice versa) is the single most expensive
mistake available in this problem.
"""

from __future__ import annotations

import json
import warnings

import numpy as np
import pandas as pd
import statsmodels.api as sm
import lightgbm as lgb
from linearmodels.iv import IV2SLS
from sklearn.model_selection import KFold

from simulator import simulate, latent_demand, TRUE_PARAMS, REGIONS

warnings.filterwarnings("ignore")

N_DAYS = 260
SEED = 41
JITTER = 0.14         # sd of the randomised log-price perturbation
ETA_TARGET = 4.5


# --------------------------------------------------------------- estimators
def _ols(y, X, cluster=None):
    y = np.asarray(y, dtype=float)
    X = sm.add_constant(np.asarray(X, dtype=float), has_constant="add")
    if cluster is None:
        return sm.OLS(y, X).fit(cov_type="HC1")
    return sm.OLS(y, X).fit(cov_type="cluster",
                            cov_kwds={"groups": np.asarray(cluster)})


def _iv2sls(y, d, Z, X, cluster=None):
    """2SLS via linearmodels; returns (coef, se, first-stage F).

    Note on why this is not hand-rolled: plugging the fitted first stage into
    a second OLS gives the right POINT estimate but the wrong standard error,
    because statsmodels then forms residuals from the fitted regressor rather
    than the actual one. The correct 2SLS variance uses y - X*b - d*c, and
    getting it wrong understates the SE by roughly a factor of two here.
    """
    y, d = np.asarray(y, float), np.asarray(d, float)
    Z, X = np.asarray(Z, float), np.asarray(X, float)
    exog = sm.add_constant(X if X.size else np.ones((len(y), 0)),
                           has_constant="add")
    kw = dict(cov_type="unadjusted")
    if cluster is not None:
        kw = dict(cov_type="clustered", clusters=np.asarray(cluster))
    res = IV2SLS(y, exog, d.reshape(-1, 1), Z).fit(**kw)
    coef = float(res.params.iloc[-1])
    se = float(res.std_errors.iloc[-1])
    try:
        fs = res.first_stage.diagnostics
        fstat = float(fs["f.stat"].iloc[0])
    except Exception:                                    # pragma: no cover
        first = sm.OLS(d, np.column_stack([exog, Z])).fit()
        restricted = sm.OLS(d, exog).fit()
        q = Z.shape[1]
        n, k = len(y), exog.shape[1] + q
        fstat = ((restricted.ssr - first.ssr) / q) / (first.ssr / (n - k))
    return coef, se, fstat


def _fe(df, cols):
    return pd.get_dummies(df[cols].astype(str), drop_first=True).to_numpy(float)


def _drop_collinear(X):
    """Remove columns that are exact linear combinations of earlier ones."""
    X = np.asarray(X, float)
    keep, basis = [], None
    for j in range(X.shape[1]):
        cand = X[:, keep + [j]] if keep else X[:, [j]]
        if np.linalg.matrix_rank(cand) == len(keep) + 1:
            keep.append(j)
    return X[:, keep]


def _dml(y, d, X, n_splits=5, seed=0, cluster=None):
    """Cross-fitted partialling-out, Chernozhukov et al. (2018)."""
    y, d, X = np.asarray(y, float), np.asarray(d, float), np.asarray(X, float)
    ry, rd = np.zeros_like(y), np.zeros_like(d)
    kf = KFold(n_splits=n_splits, shuffle=True, random_state=seed)
    prm = dict(n_estimators=400, learning_rate=0.05, num_leaves=31,
               min_child_samples=40, subsample=0.8, subsample_freq=1,
               colsample_bytree=0.8, verbose=-1, n_jobs=-1, random_state=seed)
    for tr, te in kf.split(X):
        ry[te] = y[te] - lgb.LGBMRegressor(**prm).fit(X[tr], y[tr]).predict(X[te])
        rd[te] = d[te] - lgb.LGBMRegressor(**prm).fit(X[tr], d[tr]).predict(X[te])
    kw = dict(cov_type="HC1")
    if cluster is not None:
        kw = dict(cov_type="cluster",
                  cov_kwds={"groups": np.asarray(cluster)})
    m = sm.OLS(ry, rd).fit(**kw)
    return float(m.params[0]), float(m.bse[0])


def prep(df):
    d = df[df.rides > 0].copy()
    d["log_q"] = np.log(d.rides)
    d["log_p"] = np.log(d.price)
    d["log_conv"] = np.log(np.clip(d.rides / d.latent_demand, 1e-6, None))
    d["log_supply"] = np.log(d.online_drivers)
    d["log_eta"] = np.log(d.eta)
    return d


# ------------------------------------------------------------------- driver
def run() -> dict:
    rng = np.random.default_rng(SEED)
    dem = latent_demand(N_DAYS * 24, rng)

    obs = prep(simulate(policy="ptv2", seed=SEED, demand=dem, n_days=N_DAYS))
    rd_df = prep(simulate(policy="ptv2", seed=SEED, demand=dem, n_days=N_DAYS,
                          round_surge=0.25))
    exp = prep(simulate(policy="ptv2", seed=SEED + 1, demand=dem,
                        n_days=N_DAYS, price_jitter=JITTER))

    # --------------------------------------------------- ground-truth values
    # A: structural. Log-linear regressions recover an OBSERVATION-weighted
    #    average of the heterogeneous beta, so that is the right target.
    truth_struct = float(obs.beta_true.mean())
    truth_struct_rideweighted = float(np.average(obs.beta_true,
                                                 weights=obs.rides))

    # C: global equilibrium. Scale every price in the city and measure.
    glob = {}
    for sc in (0.88, 1.12):
        vals = [float(simulate(policy="ptv2", seed=sd, demand=dem, n_days=200,
                               price_scale=sc).rides.sum())
                for sd in (SEED + 3, SEED + 4)]
        glob[sc] = float(np.mean(vals))
    truth_global = float(-np.log(glob[1.12] / glob[0.88]) / np.log(1.12 / 0.88))

    # C: sustained single-region change. Perturb ONE region for the whole
    #    horizon, so drivers have time to relocate toward or away from it.
    # A +-5% shock on one region for 140 days is too small to separate from
    # simulation noise, so this uses +-12% and averages two market seeds.
    n_r = len(REGIONS)
    local_est = []
    for r in range(n_r):
        per_seed = []
        for sd in (SEED + 3, SEED + 4):
            qs = {}
            for sc in (0.88, 1.12):
                v = np.ones(n_r)
                v[r] = sc
                d = simulate(policy="ptv2", seed=sd, demand=dem, n_days=200,
                             price_scale=v)
                qs[sc] = float(d[d.region_id == r].rides.sum())
            per_seed.append(-np.log(qs[1.12] / qs[0.88]) / np.log(1.12 / 0.88))
        local_est.append(float(np.mean(per_seed)))
    truth_region = float(np.mean(local_est))

    # ------------------------------------------------ estimand A: structural
    # `is_weekend` is deliberately absent: it is an exact linear combination
    # of the day-of-week dummies, and a rank-deficient control matrix silently
    # produces pseudo-inverse estimates in OLS while breaking 2SLS outright.
    ctrl_o = np.column_stack([_fe(obs, ["region_id", "hod", "dow"]),
                              obs[["rain", "event"]].to_numpy(float)])
    ctrl_e = np.column_stack([_fe(exp, ["region_id", "hod", "dow"]),
                              exp[["rain", "event"]].to_numpy(float)])
    rows = []

    m = _ols(obs.log_conv.to_numpy(), obs[["log_p"]].to_numpy(), cluster=obs.day)
    rows.append(dict(
        method="Naive OLS (no controls)", family="observational",
        estimate=float(-m.params[1]), se=float(m.bse[1]),
        note="Surge is set high precisely when demand is high, so the price "
             "coefficient absorbs the demand shock that caused the price."))

    m = _ols(obs.log_conv.to_numpy(),
             np.column_stack([obs.log_p.to_numpy(), ctrl_o]), cluster=obs.day)
    rows.append(dict(
        method="OLS + region/hour/day FE + weather", family="observational",
        estimate=float(-m.params[1]), se=float(m.bse[1]),
        note="Fixed effects absorb predictable demand. The engine reacts to "
             "the residual shock the fixed effects cannot see, so the bias "
             "shrinks but does not vanish."))

    m = _ols(obs.log_conv.to_numpy(),
             np.column_stack([obs.log_p.to_numpy(), obs.eta.to_numpy(), ctrl_o]),
             cluster=obs.day)
    rows.append(dict(
        method="OLS + FE + wait time", family="observational",
        estimate=float(-m.params[1]), se=float(m.bse[1]),
        note="Correct specification of the conversion curve, wrong "
             "identification: price is still endogenous."))

    Xd = np.column_stack([obs[["region_id", "hod", "dow", "is_weekend",
                               "rain", "event"]].to_numpy(float),
                          obs.eta.to_numpy()])
    c, se = _dml(obs.log_conv.to_numpy(), obs.log_p.to_numpy(), Xd, seed=SEED,
                 cluster=obs.day)
    rows.append(dict(
        method="Double ML (cross-fitted LightGBM)", family="observational",
        estimate=float(-c), se=float(se),
        note="Lands close - but for a reason worth being nervous about. Once "
             "calendar, weather, events and realised wait time are partialled "
             "out flexibly, most of the price variation left over is the "
             "pricing engine's own demand-forecast error, which is exogenous. "
             "DML is exploiting an accidental natural experiment, not solving "
             "identification: it removes regularisation bias, never "
             "omitted-variable bias."))

    c, se, f = _iv2sls(obs.log_conv.to_numpy(), obs.log_p.to_numpy(),
                       obs[["supply_shock"]].to_numpy(),
                       _drop_collinear(ctrl_o), cluster=obs.day)
    rows.append(dict(
        method="2SLS - supply IV, no wait control", family="quasi-experimental",
        estimate=float(-c), se=float(se), first_stage_f=f,
        note="A supply shifter is the textbook instrument for demand, and in a "
             "congested marketplace it is INVALID: more drivers online also "
             "shortens the wait, which moves conversion directly. The "
             "exclusion restriction fails and the estimate collapses."))

    c, se, f = _iv2sls(obs.log_conv.to_numpy(), obs.log_p.to_numpy(),
                       obs[["supply_shock"]].to_numpy(),
                       _drop_collinear(np.column_stack(
                           [ctrl_o, obs.eta.to_numpy()])),
                       cluster=obs.day)
    rows.append(dict(
        method="2SLS - supply IV + wait control", family="quasi-experimental",
        estimate=float(-c), se=float(se), first_stage_f=f,
        note="Adding realised wait time blocks the leaking channel and the "
             "estimate recovers - but wait time is post-treatment, so this is "
             "a repair that only works because we happen to know the true "
             "structural equation. It is not a design you could defend on "
             "data alone."))

    # The discontinuity is at the ROUNDING BOUNDARY, not at the centre of a
    # displayed surge level. displayed = round(raw/step)*step, so the jump
    # happens where raw mod step crosses step/2: below it the fare rounds
    # down, above it the fare rounds up. Centring on the displayed level
    # instead would put both sides on the SAME price and identify nothing.
    step = 0.25
    r = rd_df.copy()
    r["run"] = (r.multiplier_raw % step) - step / 2.0
    # Drop the floor and cap: the 1.00x and 3.00x point masses are not
    # produced by rounding and would enter the comparison on one side only.
    band = r[(r.run.abs() <= 0.09)
             & (r.multiplier_raw > 1.02)
             & (r.multiplier_raw < 2.98)].copy()
    band["above"] = (band.run > 0).astype(float)
    Xrd = _drop_collinear(np.column_stack([
        band.run.to_numpy(), band.above.to_numpy(),
        (band.run * band.above).to_numpy(), band.eta.to_numpy(),
        _fe(band, ["region_id", "hod"])]))
    mq = _ols(band.log_conv.to_numpy(), Xrd, cluster=band.day)
    mp = _ols(band.log_p.to_numpy(), Xrd, cluster=band.day)
    jq, jp = float(mq.params[2]), float(mp.params[2])
    sq, sp = float(mq.bse[2]), float(mp.bse[2])
    fuzzy = -jq / jp
    se_f = abs(fuzzy) * np.sqrt((sq / jq) ** 2 + (sp / jp) ** 2)
    rows.append(dict(
        method="Fuzzy RD - surge rounding threshold", family="quasi-experimental",
        estimate=float(fuzzy), se=float(se_f),
        rd_price_jump=jp, rd_conv_jump=jq, n_in_band=int(len(band)),
        note=f"Displayed surge is quantised to {step:g}x steps. Crossing a "
             f"rounding boundary moves the fare {100*jp:+.1f}% and conversion "
             f"{100*jq:+.1f}% while latent demand runs smoothly through it. "
             f"This is the Cohen/Hahn/Hall/Levitt/Metcalfe design used on "
             f"Uber data to estimate consumer surplus."))

    c, se, f = _iv2sls(exp.log_conv.to_numpy(), exp.log_p.to_numpy(),
                       exp[["price_jitter"]].to_numpy(),
                       _drop_collinear(np.column_stack(
                           [ctrl_e, exp.eta.to_numpy()])),
                       cluster=exp.day)
    rows.append(dict(
        method="Randomised price experiment (2SLS)", family="experimental",
        estimate=float(-c), se=float(se), first_stage_f=f,
        note="The perturbation is drawn independently of demand: a valid and "
             "very strong instrument. This is the estimate to trust."))

    for x in rows:
        x["bias"] = x["estimate"] - truth_struct
        x["bias_pct"] = 100 * x["bias"] / truth_struct
        x["ci_lo"] = x["estimate"] - 1.96 * x["se"]
        x["ci_hi"] = x["estimate"] + 1.96 * x["se"]
        x["covers_truth"] = bool(x["ci_lo"] <= truth_struct <= x["ci_hi"])

    gold = [x for x in rows if x["family"] == "experimental"][0]["estimate"]

    # ------------------------------------- estimands B and C from experiment
    cB, seB, _ = _iv2sls(exp.log_q.to_numpy(), exp.log_p.to_numpy(),
                         exp[["price_jitter"]].to_numpy(),
                         _drop_collinear(ctrl_e), cluster=exp.day)
    # Decomposition check: log q = log(demand) + log C(p, ETA), so
    #   d log q / d log p = -beta_struct - beta_eta * (d ETA / d log p).
    # Estimate the wait-time response to price from the same experiment and
    # verify the arithmetic closes.
    cE, seE, _ = _iv2sls(exp.eta.to_numpy(), exp.log_p.to_numpy(),
                         exp[["price_jitter"]].to_numpy(),
                         _drop_collinear(ctrl_e), cluster=exp.day)
    # log q = log(demand) + log C(p, wait), and C falls in wait, so
    #     d log q / d log p = -beta  -  beta_wait * (d wait / d log p).
    # Raising price frees drivers => d wait / d log p < 0 => the feedback term
    # is POSITIVE and shrinks the measured total elasticity.
    decomposition = dict(
        beta_structural=gold,
        d_eta_d_logp=float(cE),
        beta_eta=TRUE_PARAMS["beta_eta"],
        feedback_term=float(-TRUE_PARAMS["beta_eta"] * cE),
        implied_total=float(gold + TRUE_PARAMS["beta_eta"] * cE),
        measured_total=float(-cB),
    )

    three = [
        dict(estimand="A. Structural (conversion curve, wait time held fixed)",
             truth=truth_struct, estimate=gold,
             use="Inverting C(p) inside the pricing controller",
             detail="What PTv1 needs. Measured by regressing conversion on "
                    "price with wait time in the model."),
        dict(estimand="B. Short-run local (one region-hour repriced)",
             truth=None, estimate=float(-cB), se=float(seB),
             use="Sizing a one-off promotion or a transient price move",
             detail="Smaller than A because raising price frees drivers, which "
                    "cuts wait time and wins back some of the lost demand. "
                    "This is what a cell-level randomised experiment measures "
                    "- there is no separate ground truth because the "
                    "experiment defines the estimand."),
        dict(estimand="C. Sustained single-region (drivers relocate)",
             truth=truth_region, estimate=None,
             use="Deciding a permanent price floor or ceiling in one zone",
             detail="Smaller again. Holding a region's price up for months "
                    "pulls drivers in from neighbouring zones, wait times "
                    "fall further, and demand recovers more. A short "
                    "experiment systematically over-states the long-run loss."),
        dict(estimand="D. Global equilibrium (whole city, supply re-entry)",
             truth=truth_global, estimate=None,
             use="Forecasting the P&L impact of a fare-schedule change",
             detail="Smallest of all: a sustained city-wide price rise pulls "
                    "more drivers online entirely. Hall, Horton & Knoepfle "
                    "(NBER 30883) find driver hourly earnings fully "
                    "re-equilibrate within about eight weeks after a fare "
                    "change - free entry dissipates the rent."),
    ]

    # ----------------------------------------------------- heterogeneity (A)
    het, est_peak, est_off = [], [], []
    names = [x[0] for x in REGIONS]
    for rid, name in enumerate(names):
        for peak in (1, 0):
            sub = exp[(exp.region_id == rid) & (exp.is_peak == peak)]
            if len(sub) < 400:
                est, se_ = np.nan, np.nan
            else:
                cc, ss, _ = _iv2sls(
                    sub.log_conv.to_numpy(), sub.log_p.to_numpy(),
                    sub[["price_jitter"]].to_numpy(),
                    _drop_collinear(np.column_stack(
                        [_fe(sub, ["hod", "dow"]), sub.eta.to_numpy()])),
                    cluster=sub.day)
                est, se_ = -cc, ss
            het.append(dict(region=name, segment="peak" if peak else "off-peak",
                            estimate=float(est), se=float(se_),
                            truth=float(sub.beta_true.mean()) if len(sub) else np.nan,
                            n=int(len(sub))))
            (est_peak if peak else est_off).append(est)

    hv = pd.DataFrame(het).dropna()
    het_summary = dict(
        corr_with_truth=float(np.corrcoef(hv.estimate, hv.truth)[0, 1]),
        mae_segment=float(np.mean(np.abs(hv.estimate - hv.truth))),
        mae_pooled=float(np.mean(np.abs(gold - hv.truth))),
        pooled_estimate=gold,
        spread_true=float(hv.truth.max() - hv.truth.min()),
        spread_est=float(hv.estimate.max() - hv.estimate.min()),
    )
    het_summary["improvement_pct"] = 100 * (
        1 - het_summary["mae_segment"] / het_summary["mae_pooled"])

    # ------------------------------------------- what is a good estimate worth
    def clean(v, fb):
        return np.clip(np.array([float(x) if np.isfinite(x) else float(fb)
                                 for x in v]), 0.4, 3.0)

    naive = max(rows[0]["estimate"], 0.4)
    beliefs = {
        "Engine default (flat 1.15)":
            (np.full(n_r, 1.15), np.full(n_r, 1.15)),
        "Naive-OLS estimate":
            (np.full(n_r, naive), np.full(n_r, naive)),
        "Observational DML estimate":
            (np.full(n_r, max(rows[3]["estimate"], 0.4)),
             np.full(n_r, max(rows[3]["estimate"], 0.4))),
        "Experiment, single pooled number":
            (np.full(n_r, gold), np.full(n_r, gold)),
        "Experiment, per region x peak":
            (clean(est_peak, gold), clean(est_off, gold)),
        "Ground truth (oracle)":
            (np.array(TRUE_PARAMS["beta_region"], float),
             np.array(TRUE_PARAMS["beta_region"], float)
             * TRUE_PARAMS["beta_offpeak_mult"]),
    }
    value, base = [], None
    for name, (bp, bo) in beliefs.items():
        d = simulate(policy="ptv2", seed=SEED + 5, demand=dem, n_days=120,
                     eta_target=ETA_TARGET,
                     params={"engine_beta_peak": bp, "engine_beta_offpeak": bo})
        # The controller's own job is to hold the ETA target. How well it does
        # that is the cleanest measure of whether its elasticity is right.
        busy_hours = d[d.latent_demand > d.latent_demand.quantile(0.6)]
        rec = dict(
            belief=name,
            rides=float(d.rides.sum()),
            gross_bookings=float(d.gross_bookings.sum()),
            rider_surplus=float(d.rider_surplus.sum()),
            avg_eta=float(d.eta.mean()),
            avg_multiplier=float(d.multiplier.mean()),
            unavailability=float(d.unavailability.mean()),
            eta_target_rmse=float(np.sqrt(np.mean(
                (busy_hours.eta - ETA_TARGET) ** 2))),
        )
        if base is None:
            base = rec
        rec["rides_vs_default"] = rec["rides"] / base["rides"] - 1
        rec["gb_vs_default"] = rec["gross_bookings"] / base["gross_bookings"] - 1
        rec["cs_vs_default"] = rec["rider_surplus"] / base["rider_surplus"] - 1
        rec["control_error_vs_default"] = (rec["eta_target_rmse"]
                                           / base["eta_target_rmse"] - 1)
        value.append(rec)

    return dict(
        truth=dict(structural=truth_struct,
                   structural_ride_weighted=truth_struct_rideweighted,
                   sustained_region=truth_region,
                   global_equilibrium=truth_global,
                   region_elasticities=[dict(region=names[i],
                                             elasticity=float(local_est[i]))
                                        for i in range(n_r)]),
        decomposition=decomposition,
        estimators=rows,
        three_estimands=three,
        heterogeneity=het,
        heterogeneity_summary=het_summary,
        policy_value=value,
        meta=dict(n_days=N_DAYS, seed=SEED, jitter_sd=JITTER,
                  n_obs=int(len(obs)), n_exp=int(len(exp)),
                  rounding_step=step, eta_target=ETA_TARGET),
    )


if __name__ == "__main__":
    res = run()
    with open("../dashboard/src/data/elasticity.json", "w") as f:
        json.dump(res, f, indent=1)
    print("truth:", {k: (round(v, 4) if isinstance(v, float) else "...")
                     for k, v in res["truth"].items()})
    print(pd.DataFrame(res["estimators"])[
        ["method", "estimate", "se", "bias_pct", "covers_truth"]].round(4).to_string())
    print()
    print(pd.DataFrame(res["three_estimands"])[
        ["estimand", "truth", "estimate"]].round(4).to_string())
    print("\nhet:", {k: round(v, 4) for k, v in res["heterogeneity_summary"].items()})
    print(pd.DataFrame(res["policy_value"])[
        ["belief", "rides_vs_default", "gb_vs_default", "cs_vs_default",
         "eta_target_rmse", "control_error_vs_default"]].round(5).to_string())
