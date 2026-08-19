"""The live pipeline.

Runs the whole study end to end on freshly generated data, one stage at a time,
emitting progress and partial results as it goes so the browser can render the
run while it happens.

The stages are chained, not independent:

    generate  ->  the historical dataset every later stage reads
    forecast  ->  its out-of-sample error becomes the demand uncertainty the
                  pricing controller must price against
    elasticity->  the chosen estimate becomes the controller's belief about
                  how riders respond to price
    pricing   ->  the chosen policy is the one the experiment stage tests
    experiment->  measures a change to that policy against a computable truth
    dispatch  ->  matches the riders the pricing stage generated

Everything imports the same simulator the offline study uses, so the live run
and the deep-dive pages are the same model at different depths.
"""

from __future__ import annotations

import os
import sys
import time
import warnings
from dataclasses import dataclass, field, asdict

import numpy as np
import pandas as pd
import statsmodels.api as sm
import lightgbm as lgb
from sklearn.linear_model import Ridge
from sklearn.model_selection import KFold
from linearmodels.iv import IV2SLS

warnings.filterwarnings("ignore")

_HERE = os.path.dirname(os.path.abspath(__file__))
_ANALYSIS = os.path.join(os.path.dirname(_HERE), "analysis")
if _ANALYSIS not in sys.path:
    sys.path.insert(0, _ANALYSIS)

from simulator import (                                    # noqa: E402
    REGIONS, TRUE_PARAMS, simulate, latent_demand,
)
from bench_forecast import make_features                   # noqa: E402
import bench_dispatch as DISPATCH                          # noqa: E402

from methods import LADDERS                                # noqa: E402


# ---------------------------------------------------------------- config ---
@dataclass
class Config:
    mode: str = "quick"
    seed: int = 20260819

    gen_days: int = 60
    fc_folds: int = 2
    fc_test_days: int = 7
    el_days: int = 60
    pr_days: int = 35
    pr_grid: int = 5
    ex_days: int = 18
    ex_draws: int = 5
    ex_truth_draws: int = 4
    ex_blocks: tuple = (1, 4, 12)
    di_days: int = 3

    @staticmethod
    def build(mode: str = "quick", seed: int | None = None) -> "Config":
        seed = int(seed) if seed is not None else 20260819
        if mode == "full":
            return Config(mode="full", seed=seed, gen_days=120, fc_folds=3,
                          fc_test_days=10, el_days=90, pr_days=70, pr_grid=9,
                          ex_days=28, ex_draws=14, ex_truth_draws=8,
                          ex_blocks=(1, 2, 4, 6, 12, 24), di_days=5)
        return Config(mode="quick", seed=seed)


def _meta(ladder_key: str, approach_id: str) -> dict:
    for a in LADDERS[ladder_key]:
        if a["id"] == approach_id:
            return a
    raise KeyError(approach_id)


def _thin(series, keep=180):
    """Downsample a long list for transport without changing its shape."""
    if len(series) <= keep:
        return series
    step = int(np.ceil(len(series) / keep))
    return series[::step]


# ============================================================== the pipeline
def run_pipeline(cfg: Config, emit):
    t0 = time.time()
    rng = np.random.default_rng(cfg.seed)
    emit({"type": "run_started", "config": asdict(cfg),
          "stages": [s["key"] for s in _STAGE_ORDER]})

    ctx = {}
    for idx, spec in enumerate(_STAGE_ORDER):
        key = spec["key"]
        emit({"type": "stage_started", "stage": key, "index": idx,
              "total": len(_STAGE_ORDER),
              "approaches": [a["id"] for a in LADDERS.get(key, [])]})
        st = time.time()
        try:
            result = spec["fn"](cfg, ctx, rng, lambda **kw: emit({**kw, "stage": key}))
        except Exception as exc:                              # pragma: no cover
            emit({"type": "error", "stage": key, "message": f"{type(exc).__name__}: {exc}"})
            raise
        result["elapsed_s"] = round(time.time() - st, 2)
        ctx[key] = result
        emit({"type": "stage_completed", "stage": key, "result": result})

    total = round(time.time() - t0, 2)
    emit({"type": "run_completed", "elapsed_s": total,
          "summary": _summarise(ctx, total, cfg)})
    return ctx


# ---------------------------------------------------------------- stage 1 --
def stage_generate(cfg, ctx, rng, emit):
    emit(type="progress", pct=5, note="Drawing the latent demand process")
    n_hours = cfg.gen_days * 24
    dem = latent_demand(n_hours, np.random.default_rng(cfg.seed))
    emit(type="progress", pct=35, note="Clearing the market hour by hour")
    df = simulate(policy="ptv2", seed=cfg.seed, demand=dem, n_days=cfg.gen_days,
                  couple_noise=True)
    emit(type="progress", pct=80, note="Summarising the generated history")

    ctx["_demand"] = dem
    ctx["_history"] = df

    prof = (df.groupby("hod")
              .agg(demand=("latent_demand", "mean"), rides=("rides", "mean"),
                   eta=("eta", "mean"), multiplier=("multiplier", "mean"))
              .reset_index())
    zones = (df.groupby("region")
               .agg(requests_hr=("latent_demand", "mean"),
                    rides_hr=("rides", "mean"), wait_min=("eta", "mean"),
                    multiplier=("multiplier", "mean"),
                    drivers=("online_drivers", "mean"),
                    conversion=("conversion", "mean"))
               .reset_index()
               .sort_values("requests_hr", ascending=False))
    week = df[(df.region_id == 0) & (df.day < 7)][["hour", "rides", "eta", "multiplier"]]

    sample_cols = ["hour", "region", "hod", "dow", "latent_demand", "multiplier",
                   "price", "eta", "conversion", "rides", "online_drivers",
                   "rain", "event"]
    sample = df.head(8)[sample_cols].round(3).to_dict("records")

    emit(type="progress", pct=100, note="Dataset ready")
    return {
        "kind": "generate",
        "rows": int(len(df)),
        "days": cfg.gen_days,
        "zones": len(REGIONS),
        "columns": len(df.columns),
        "totals": {
            "rides": float(df.rides.sum()),
            "requests": float(df.latent_demand.sum()),
            "gross_bookings": float(df.gross_bookings.sum()),
            "driver_hours": float(df.online_drivers.sum()),
            "avg_wait": float(df.eta.mean()),
            "avg_fare": float(df.gross_bookings.sum() / max(df.rides.sum(), 1)),
            "conversion": float(df.rides.sum() / df.latent_demand.sum()),
        },
        "hourly_profile": prof.round(3).to_dict("records"),
        "zone_summary": zones.round(3).to_dict("records"),
        "week_sample": week.round(3).to_dict("records"),
        "sample_rows": sample,
        "sample_columns": sample_cols,
    }


# ---------------------------------------------------------------- stage 2 --
_GBM = dict(n_estimators=250, learning_rate=0.06, num_leaves=48,
            min_child_samples=25, subsample=0.85, subsample_freq=1,
            colsample_bytree=0.85, verbose=-1, n_jobs=-1, random_state=0)


def stage_forecast(cfg, ctx, rng, emit):
    # The target is REQUESTS, not completed rides. A demand forecast has to
    # predict how many people want a ride; completed rides are the outcome
    # AFTER pricing has already turned some of them away, so forecasting rides
    # would quietly feed the controller its own past decisions.
    panel = ctx["_history"].sort_values(["region_id", "hour"]).reset_index(drop=True)
    panel = panel.copy()
    panel["rides"] = panel["latent_demand"]        # feature builder keys on `rides`
    feat = make_features(panel, 1)
    lag_cols = [c for c in feat.columns if c.startswith(("lag_", "roll_", "seasonal_"))]
    cal = ["hod_sin", "hod_cos", "dow_sin", "dow_cos", "is_weekend", "region_id"]
    exog = ["rain_now", "event_now"]
    full = cal + lag_cols + exog
    noexo = cal + lag_cols
    feat = feat.dropna(subset=lag_cols).reset_index(drop=True)

    max_day = int(feat.day.max())
    folds = []
    for i in range(cfg.fc_folds):
        end = max_day - (cfg.fc_folds - 1 - i) * cfg.fc_test_days
        folds.append((end - cfg.fc_test_days, end))

    ladder = LADDERS["forecast"]
    results, per_fold_pred = [], {}
    quant = None

    for ai, spec in enumerate(ladder):
        emit(type="approach_started", approach=spec["id"], name=spec["name"],
             level=spec["level"])
        maes, mases, biases, rmses = [], [], [], []
        for (ts, te) in folds:
            tr = feat[feat.day < ts]
            te_df = feat[(feat.day >= ts) & (feat.day < te)]
            if len(tr) < 2000 or len(te_df) == 0:
                continue
            y_tr, y_te = tr.rides.to_numpy(), te_df.rides.to_numpy()
            scale = float(np.mean(np.abs(y_tr - tr.lag_168.to_numpy())))
            pred = _fit_forecaster(spec["id"], tr, te_df, full, noexo, y_tr)
            err = y_te - pred
            maes.append(float(np.mean(np.abs(err))))
            rmses.append(float(np.sqrt(np.mean(err ** 2))))
            mases.append(float(np.mean(np.abs(err)) / scale))
            biases.append(float(np.mean(err)))
            per_fold_pred[spec["id"]] = (te_df, pred)
        rec = {
            "id": spec["id"], "name": spec["name"], "level": spec["level"],
            "family": spec["family"],
            "mae": float(np.mean(maes)), "rmse": float(np.mean(rmses)),
            "mase": float(np.mean(mases)), "bias": float(np.mean(biases)),
        }
        results.append(rec)
        emit(type="approach_completed", approach=spec["id"], metrics=rec,
             pct=int(100 * (ai + 1) / (len(ladder) + 1)))

    deployable = [r for r in results if r["id"] != "gbm_noexo"]
    winner = min(deployable, key=lambda r: r["mase"])
    selection_rule = ("lowest mean MASE across rolling-origin folds, among "
                      "approaches that could actually be deployed (the "
                      "no-exogenous ablation is scored but not eligible)")

    # ---- uncertainty: quantile heads on the winner's feature set ----------
    emit(type="approach_started", approach="quantile",
         name="Quantile heads + conformal calibration", level=8)
    ts, te = folds[-1]
    tr = feat[feat.day < ts]
    te_df = feat[(feat.day >= ts) & (feat.day < te)]
    cal_start = int(tr.day.max()) - 7
    fit_m = tr.day < cal_start
    Xf, yf = tr.loc[fit_m, full].to_numpy(), tr.loc[fit_m, "rides"].to_numpy()
    Xc, yc = tr.loc[~fit_m, full].to_numpy(), tr.loc[~fit_m, "rides"].to_numpy()
    Xt, yt = te_df[full].to_numpy(), te_df.rides.to_numpy()
    q_te, q_ca = {}, {}
    for tau in (0.1, 0.5, 0.9):
        m = lgb.LGBMRegressor(**{**_GBM, "objective": "quantile", "alpha": tau}).fit(Xf, yf)
        q_te[tau] = m.predict(Xt)
        q_ca[tau] = m.predict(Xc)
    raw_cov = float(np.mean((yt >= q_te[0.1]) & (yt <= q_te[0.9])))
    scores = np.maximum(q_ca[0.1] - yc, yc - q_ca[0.9])
    k = min(int(np.ceil((len(scores) + 1) * 0.8)), len(scores)) - 1
    qhat = float(np.sort(scores)[k])
    lo, hi = q_te[0.1] - qhat, q_te[0.9] + qhat
    conf_cov = float(np.mean((yt >= lo) & (yt <= hi)))
    quant = {
        "coverage_raw": raw_cov, "coverage_conformal": conf_cov,
        "nominal": 0.8, "adjustment": qhat,
        "width_raw": float(np.mean(q_te[0.9] - q_te[0.1])),
        "width_conformal": float(np.mean(hi - lo)),
    }

    # ---- a week of the winner's forecast, for the live chart --------------
    tdf, pred = per_fold_pred[winner["id"]]
    sel = tdf[tdf.region_id == 0].head(24 * 7)
    pos = np.searchsorted(tdf.index.to_numpy(), sel.index.to_numpy())
    series = [
        {"i": i, "hod": int(r.hod), "actual": float(r.rides),
         "pred": float(pred[j]), "lo": float(lo[j]) if j < len(lo) else None,
         "hi": float(hi[j]) if j < len(hi) else None}
        for i, (r, j) in enumerate(zip(sel.itertuples(), pos))
    ]

    imp = None
    if winner["id"].startswith("gbm"):
        m = lgb.LGBMRegressor(**_GBM).fit(feat[full].to_numpy(), feat.rides.to_numpy())
        s = pd.Series(m.feature_importances_, index=full).sort_values(ascending=False)
        s = s / s.sum()
        imp = [{"feature": k, "importance": float(v)} for k, v in s.head(10).items()]

    # The controller consumes a forecast of REQUESTS, so the uncertainty it
    # must price against is the spread of log(actual / forecast) on held-out
    # cells. That number is handed to the pricing stage verbatim.
    ya = tdf.rides.to_numpy()
    resid_sd = float(np.std(np.log(np.maximum(ya, 1e-6))
                            - np.log(np.maximum(pred, 1e-6))))
    ctx["_forecast_noise"] = float(np.clip(resid_sd, 0.02, 0.35))
    baseline_pred = np.nan_to_num(tdf["lag_168"].to_numpy(), nan=float(np.mean(ya)))
    baseline_sd = float(np.std(np.log(np.maximum(ya, 1e-6))
                               - np.log(np.maximum(baseline_pred, 1e-6))))
    ctx["_baseline_noise"] = float(np.clip(baseline_sd, 0.02, 0.6))

    snaive = next(r for r in results if r["id"] == "snaive")
    noexo_r = next(r for r in results if r["id"] == "gbm_noexo")
    gbm_r = next(r for r in results if r["id"] == "gbm")
    emit(type="progress", pct=100, note="Winner selected")
    return {
        "kind": "ladder",
        "metric": "mase",
        "metric_label": "MASE (lower is better)",
        "approaches": results,
        "chosen": winner,
        "selection_rule": selection_rule,
        "baseline": snaive,
        "improvement_vs_baseline": float(1 - winner["mase"] / snaive["mase"]),
        # the ablation removes weather and events from the squared-loss GBM, so
        # the matched comparison is against that same model, not the ladder
        # winner, whose objective differs too
        "exogenous_value": float(noexo_r["mase"] / gbm_r["mase"] - 1),
        "quantile": quant,
        "series": series,
        "importance": imp,
        "handoff": {
            "label": "demand-forecast noise handed to the pricing controller",
            "value": ctx["_forecast_noise"],
            "baseline_value": ctx["_baseline_noise"],
            "unit": "sd of log(actual requests / forecast)",
        },
        "folds": [{"train_end_day": int(a), "test_end_day": int(b)} for a, b in folds],
    }


def _fit_forecaster(aid, tr, te, full, noexo, y_tr):
    if aid == "naive":
        return np.nan_to_num(te["lag_1"].to_numpy())
    if aid == "snaive":
        return np.nan_to_num(te["lag_168"].to_numpy())
    if aid == "hist":
        hm = tr.groupby(["region_id", "dow", "hod"]).rides.mean()
        key = pd.MultiIndex.from_arrays([te.region_id, te.dow, te.hod])
        return np.nan_to_num(hm.reindex(key).to_numpy(), nan=float(tr.rides.mean()))
    if aid == "ridge":
        m = Ridge(alpha=3.0).fit(tr[full].to_numpy(), y_tr)
        return m.predict(te[full].to_numpy())
    if aid == "gbm":
        return lgb.LGBMRegressor(**_GBM).fit(tr[full].to_numpy(), y_tr).predict(te[full].to_numpy())
    if aid == "gbm_noexo":
        return lgb.LGBMRegressor(**_GBM).fit(tr[noexo].to_numpy(), y_tr).predict(te[noexo].to_numpy())
    if aid == "gbm_poisson":
        m = lgb.LGBMRegressor(**{**_GBM, "objective": "poisson"})
        return m.fit(tr[full].to_numpy(), y_tr).predict(te[full].to_numpy())
    if aid == "gbm_recency":
        age = float(tr.day.max()) - tr.day.to_numpy()
        w = np.exp(-age / 30.0)
        m = lgb.LGBMRegressor(**_GBM).fit(tr[full].to_numpy(), y_tr, sample_weight=w)
        return m.predict(te[full].to_numpy())
    raise KeyError(aid)


# ---------------------------------------------------------------- stage 3 --
def _fe(df, cols):
    return pd.get_dummies(df[cols].astype(str), drop_first=True).to_numpy(float)


def _drop_collinear(X):
    X = np.asarray(X, float)
    keep = []
    for j in range(X.shape[1]):
        cand = X[:, keep + [j]] if keep else X[:, [j]]
        if np.linalg.matrix_rank(cand) == len(keep) + 1:
            keep.append(j)
    return X[:, keep]


def _ols(y, X, cluster):
    X = sm.add_constant(np.asarray(X, float), has_constant="add")
    return sm.OLS(np.asarray(y, float), X).fit(
        cov_type="cluster", cov_kwds={"groups": np.asarray(cluster)})


def _iv(y, d, Z, X, cluster):
    y, d = np.asarray(y, float), np.asarray(d, float)
    exog = sm.add_constant(np.asarray(X, float), has_constant="add")
    res = IV2SLS(y, exog, d.reshape(-1, 1), np.asarray(Z, float)).fit(
        cov_type="clustered", clusters=np.asarray(cluster))
    return float(res.params.iloc[-1]), float(res.std_errors.iloc[-1])


def _prep(df):
    d = df[df.rides > 0].copy()
    d["log_p"] = np.log(d.price)
    d["log_conv"] = np.log(np.clip(d.rides / d.latent_demand, 1e-6, None))
    return d


def stage_elasticity(cfg, ctx, rng, emit):
    dem = ctx["_demand"]
    days = cfg.el_days
    emit(type="progress", pct=6, note="Re-running the market for the estimation sample")
    obs = _prep(simulate(policy="ptv2", seed=cfg.seed + 1, demand=dem, n_days=days,
                         couple_noise=True))
    emit(type="progress", pct=16, note="Adding quantised surge for the discontinuity design")
    rdd = _prep(simulate(policy="ptv2", seed=cfg.seed + 1, demand=dem, n_days=days,
                         round_surge=0.25, couple_noise=True))
    emit(type="progress", pct=26, note="Running the randomised price perturbation")
    exp = _prep(simulate(policy="ptv2", seed=cfg.seed + 2, demand=dem, n_days=days,
                         price_jitter=0.14, couple_noise=True))

    truth = float(obs.beta_true.mean())
    ctrl_o = np.column_stack([_fe(obs, ["region_id", "hod", "dow"]),
                              obs[["rain", "event"]].to_numpy(float)])
    ctrl_e = np.column_stack([_fe(exp, ["region_id", "hod", "dow"]),
                              exp[["rain", "event"]].to_numpy(float)])

    ladder = LADDERS["elasticity"]
    out = []
    for ai, spec in enumerate(ladder):
        emit(type="approach_started", approach=spec["id"], name=spec["name"],
             level=spec["level"])
        est, se = _run_elasticity(spec["id"], obs, exp, rdd, ctrl_o, ctrl_e, cfg)
        rec = {
            "id": spec["id"], "name": spec["name"], "level": spec["level"],
            "family": spec["family"], "estimate": est, "se": se,
            "bias": est - truth, "bias_pct": 100 * (est - truth) / truth,
            "abs_bias_pct": abs(100 * (est - truth) / truth),
            "ci_lo": est - 1.96 * se, "ci_hi": est + 1.96 * se,
            "covers_truth": bool(est - 1.96 * se <= truth <= est + 1.96 * se),
        }
        out.append(rec)
        emit(type="approach_completed", approach=spec["id"], metrics=rec,
             pct=30 + int(60 * (ai + 1) / len(ladder)))

    # Selection rule, stated openly: take the estimators whose 95% interval
    # covers the truth AND whose bias is within 3 percentage points of the
    # best, then prefer the strongest identification strategy among them.
    # Picking purely on measured bias would sometimes crown an observational
    # method that got lucky, which is the opposite of the lesson.
    rank = {"experimental": 0, "quasi-experimental": 1, "observational": 2}
    best_bias = min(r["abs_bias_pct"] for r in out)
    eligible = [r for r in out
                if r["covers_truth"] and r["abs_bias_pct"] <= best_bias + 3.0]
    pool = eligible or out
    winner = sorted(pool, key=lambda r: (rank[r["family"]], r["abs_bias_pct"]))[0]
    met_bar = bool(eligible)
    selection_rule = ("interval must cover the truth, bias within 3pp of the "
                      "best, then the strongest identification strategy wins"
                      + ("" if met_bar else " - and on this run NO estimator "
                         "cleared that bar, so the strongest identification "
                         "strategy won on its own"))

    # per-segment estimates from the experimental arm, for the controller
    emit(type="progress", pct=94, note="Estimating elasticity by zone and peak")
    names = [r[0] for r in REGIONS]
    # Peak hours are 7 of 24 and weekdays only, so a peak cell holds roughly
    # 5 rows per simulated day against the off-peak cell's 19. A fixed row
    # threshold silently sends every peak cell to the pooled fallback in quick
    # mode and none of them in full mode, which is the worst of both: the
    # controller would price peak hours with an off-peak-dominated elasticity
    # and nothing would say so. Scale the bar with the sample instead, and mark
    # the cells that did fall back.
    min_rows = max(120, int(0.20 * len(exp) / 12))
    peak, off, seg = [], [], []
    for rid, nm in enumerate(names):
        for is_peak in (1, 0):
            sub = exp[(exp.region_id == rid) & (exp.is_peak == is_peak)]
            pooled = len(sub) < min_rows
            if pooled:
                val = winner["estimate"]
            else:
                c, _ = _iv(sub.log_conv.to_numpy(), sub.log_p.to_numpy(),
                           sub[["price_jitter"]].to_numpy(),
                           _drop_collinear(np.column_stack(
                               [_fe(sub, ["hod"]), sub.eta.to_numpy()])),
                           sub.day)
                val = -c
            val = float(np.clip(val, 0.4, 3.0))
            (peak if is_peak else off).append(val)
            seg.append({"zone": nm, "segment": "peak" if is_peak else "off-peak",
                        "estimate": val, "pooled": bool(pooled), "n": int(len(sub)),
                        "truth": float(sub.beta_true.mean()) if len(sub) else None})
    ctx["_beta_peak"] = np.array(peak)
    ctx["_beta_off"] = np.array(off)

    return {
        "kind": "ladder",
        "metric": "abs_bias_pct",
        "metric_label": "absolute bias vs. the known truth (%)",
        "truth": truth,
        "approaches": out,
        "chosen": winner,
        "selection_rule": selection_rule,
        "met_bar": met_bar,
        "segments": seg,
        "handoff": {
            "label": "elasticity beliefs handed to the pricing controller",
            "value": float(np.mean(np.concatenate([ctx["_beta_peak"], ctx["_beta_off"]]))),
            "unit": "mean beta over 12 zone x peak cells",
        },
        "n_obs": int(len(obs)), "n_exp": int(len(exp)),
    }


def _run_elasticity(aid, obs, exp, rdd, ctrl_o, ctrl_e, cfg):
    if aid == "ols":
        m = _ols(obs.log_conv, obs[["log_p"]].to_numpy(), obs.day)
        return float(-m.params[1]), float(m.bse[1])
    if aid == "ols_fe":
        m = _ols(obs.log_conv, np.column_stack([obs.log_p.to_numpy(), ctrl_o]), obs.day)
        return float(-m.params[1]), float(m.bse[1])
    if aid == "ols_fe_wait":
        m = _ols(obs.log_conv,
                 np.column_stack([obs.log_p.to_numpy(), obs.eta.to_numpy(), ctrl_o]),
                 obs.day)
        return float(-m.params[1]), float(m.bse[1])
    if aid == "dml":
        X = np.column_stack([obs[["region_id", "hod", "dow", "is_weekend",
                                  "rain", "event"]].to_numpy(float),
                             obs.eta.to_numpy()])
        y, d = obs.log_conv.to_numpy(), obs.log_p.to_numpy()
        ry, rd_ = np.zeros_like(y), np.zeros_like(d)
        prm = dict(n_estimators=200, learning_rate=0.06, num_leaves=31,
                   min_child_samples=40, verbose=-1, n_jobs=-1, random_state=0)
        for tr, te in KFold(n_splits=4, shuffle=True, random_state=0).split(X):
            ry[te] = y[te] - lgb.LGBMRegressor(**prm).fit(X[tr], y[tr]).predict(X[te])
            rd_[te] = d[te] - lgb.LGBMRegressor(**prm).fit(X[tr], d[tr]).predict(X[te])
        m = sm.OLS(ry, rd_).fit(cov_type="cluster",
                                cov_kwds={"groups": obs.day.to_numpy()})
        return float(-m.params[0]), float(m.bse[0])
    if aid == "iv_supply":
        c, se = _iv(obs.log_conv, obs.log_p, obs[["supply_shock"]].to_numpy(),
                    _drop_collinear(ctrl_o), obs.day)
        return -c, se
    if aid == "rd":
        step = 0.25
        r = rdd.copy()
        r["run"] = (r.multiplier_raw % step) - step / 2.0
        band = r[(r.run.abs() <= 0.09) & (r.multiplier_raw > 1.02)
                 & (r.multiplier_raw < 2.98)].copy()
        band["above"] = (band.run > 0).astype(float)
        X = _drop_collinear(np.column_stack([
            band.run.to_numpy(), band.above.to_numpy(),
            (band.run * band.above).to_numpy(), band.eta.to_numpy(),
            _fe(band, ["region_id", "hod"])]))
        mq = _ols(band.log_conv, X, band.day)
        mp = _ols(np.log(band.price), X, band.day)
        jq, jp = float(mq.params[2]), float(mp.params[2])
        sq, sp = float(mq.bse[2]), float(mp.bse[2])
        est = -jq / jp
        se = abs(est) * np.sqrt((sq / jq) ** 2 + (sp / jp) ** 2)
        return est, float(se)
    if aid == "experiment":
        c, se = _iv(exp.log_conv, exp.log_p, exp[["price_jitter"]].to_numpy(),
                    _drop_collinear(np.column_stack([ctrl_e, exp.eta.to_numpy()])),
                    exp.day)
        return -c, se
    raise KeyError(aid)


# ---------------------------------------------------------------- stage 4 --
TAKE = 0.14
WAGE = 24.0


def _score_policy(df, label, ident, level, family):
    rides = float(df.rides.sum())
    gb = float(df.gross_bookings.sum())
    cs = float(df.rider_surplus.sum())
    hours = float(df.online_drivers.sum())
    ds = gb * (1 - TAKE) - WAGE * hours
    return {
        "id": ident, "name": label, "level": level, "family": family,
        "rides": rides, "gross_bookings": gb, "rider_surplus": cs,
        "platform_revenue": gb * TAKE, "driver_surplus": ds,
        "welfare": cs + ds + gb * TAKE,
        "avg_fare": gb / max(rides, 1),
        "avg_multiplier": float(df.multiplier.mean()),
        "p95_multiplier": float(df.multiplier.quantile(0.95)),
        "avg_wait": float(df.eta.mean()),
        "p95_wait": float(df.eta.quantile(0.95)),
        "unavailability": float(df.unavailability.mean()),
        "utilisation": float(df.utilization.mean()),
        "driver_earnings_hr": float(df.driver_earnings_hr.mean()),
    }


def stage_pricing(cfg, ctx, rng, emit):
    dem = ctx["_demand"]
    days = cfg.pr_days
    noise = ctx.get("_forecast_noise", 0.13)
    params = {"engine_beta_peak": ctx["_beta_peak"],
              "engine_beta_offpeak": ctx["_beta_off"]}
    base = dict(demand=dem, n_days=days, seed=cfg.seed + 3,
                forecast_noise=noise, params=params, couple_noise=True)

    ladder = LADDERS["pricing"]
    out = []
    grid = np.round(np.linspace(1.05, 1.85, cfg.pr_grid), 3)
    static_curve = []

    for ai, spec in enumerate(ladder):
        emit(type="approach_started", approach=spec["id"], name=spec["name"],
             level=spec["level"])
        if spec["id"] == "flat":
            df = simulate(policy="flat", **base)
            rec = _score_policy(df, spec["name"], "flat", 1, "static")
        elif spec["id"] == "static":
            best, best_df, best_m = None, None, None
            for gi, m in enumerate(grid):
                d = simulate(policy="static", static_mult=float(m), **base)
                sc = _score_policy(d, f"static {m:.2f}x", "static", 2, "static")
                static_curve.append({"multiplier": float(m), "rides": sc["rides"],
                                     "gross_bookings": sc["gross_bookings"],
                                     "welfare": sc["welfare"],
                                     "avg_wait": sc["avg_wait"]})
                # graded on the same criterion the stage selects on, so the
                # constant-fare benchmark is the strongest constant fare there is
                if best is None or sc["welfare"] > best["welfare"]:
                    best, best_df, best_m = sc, d, float(m)
                emit(type="progress",
                     pct=int(100 * (ai + (gi + 1) / len(grid)) / len(ladder)),
                     note=f"grid searching the constant fare: {m:.2f}x")
            rec = _score_policy(best_df, f"Best constant fare ({best_m:.2f}x)",
                                "static", 2, "static")
            rec["best_multiplier"] = best_m
        else:
            df = simulate(policy=spec["id"], **base)
            rec = _score_policy(df, spec["name"], spec["id"], spec["level"],
                                spec["family"])
            if spec["id"] == "ptv2":
                ctx["_ptv2_frame"] = df
        out.append(rec)
        emit(type="approach_completed", approach=spec["id"], metrics=rec,
             pct=int(100 * (ai + 1) / len(ladder)))

    winner = max(out, key=lambda r: r["welfare"])
    ctx["_chosen_policy"] = winner["id"]
    selection_rule = ("highest total welfare - rider surplus plus driver "
                      "surplus plus platform revenue - over the same demand "
                      "path, not revenue and not rides alone")

    # what the upstream chain was worth: rerun the winner with a naive
    # forecast and a naive elasticity
    emit(type="progress", pct=96, note="Measuring what the upstream stages were worth")
    naive_beta = float(ctx["elasticity"]["approaches"][0]["estimate"])
    nb = np.full(len(REGIONS), float(np.clip(naive_beta, 0.4, 3.0)))
    counter = simulate(policy=winner["id"], demand=dem, n_days=days,
                       seed=cfg.seed + 3,
                       # the seasonal-naive forecaster's own measured error, not
                       # a stand-in for it
                       forecast_noise=ctx.get("_baseline_noise", 0.30),
                       static_mult=winner.get("best_multiplier", 1.0),
                       couple_noise=True,
                       params={"engine_beta_peak": nb, "engine_beta_offpeak": nb})
    naive_chain = _score_policy(counter, "same policy, naive inputs",
                                "naive_chain", 0, "counterfactual")

    flat = next(r for r in out if r["id"] == "flat")
    static = next(r for r in out if r["id"] == "static")
    prof = (ctx["_ptv2_frame"].groupby("hod")
            .agg(multiplier=("multiplier", "mean"), wait=("eta", "mean"),
                 rides=("rides", "mean")).reset_index())
    return {
        "kind": "ladder",
        "metric": "welfare",
        "metric_label": "total welfare (rider + driver + platform)",
        "higher_is_better": True,
        "approaches": out,
        "chosen": winner,
        "selection_rule": selection_rule,
        "baseline": static,
        "flat": flat,
        "static_curve": static_curve,
        "hourly": prof.round(3).to_dict("records"),
        "chain_value": {
            "with_pipeline": winner,
            "with_naive_inputs": naive_chain,
            "rides_gain": winner["rides"] / naive_chain["rides"] - 1,
            "bookings_gain": winner["gross_bookings"] / naive_chain["gross_bookings"] - 1,
            "welfare_gain": winner["welfare"] / naive_chain["welfare"] - 1,
            "naive_forecast_noise": float(ctx.get("_baseline_noise", 0.30)),
            "naive_beta": float(np.clip(naive_beta, 0.4, 3.0)),
        },
        "inputs_used": {
            "forecast_noise": noise,
            "elasticity_mean": float(np.mean(np.concatenate(
                [ctx["_beta_peak"], ctx["_beta_off"]]))),
        },
    }


# ---------------------------------------------------------------- stage 5 --
def _rel(y_t, y_c, crit=1.96):
    """Relative effect and its standard error, in units of the control mean.

    `crit` is returned folded into the standard error so that downstream
    coverage checks can keep using 1.96: with three zones per arm the normal
    approximation is not defensible and the t(4) critical value is 3.182.
    """
    mt, mc = y_t.mean(), y_c.mean()
    se = np.sqrt(y_t.var(ddof=1) / len(y_t) + y_c.var(ddof=1) / len(y_c))
    return float(mt / mc - 1), float((crit / 1.96) * se / mc)


def stage_experiment(cfg, ctx, rng, emit):
    dem = ctx["_demand"]
    days = cfg.ex_days
    n_hours = days * 24
    n_r = len(REGIONS)
    policy = ctx.get("_chosen_policy", "ptv2")
    if policy in ("flat", "static"):
        policy = "ptv2"
    ctx["_experiment_policy"] = policy
    # The treatment is a FARE-LEVEL change, because every pricing policy
    # responds to it. A service-target change would be invisible to PTv1,
    # which targets utilisation rather than wait time, and the experiment
    # stage has to be able to test whichever policy won the previous stage.
    treat_scale = 1.06
    noise = ctx.get("_forecast_noise", 0.13)
    params = {"engine_beta_peak": ctx["_beta_peak"],
              "engine_beta_offpeak": ctx["_beta_off"]}
    base = dict(demand=dem, n_days=days, forecast_noise=noise, params=params,
                couple_noise=True)

    emit(type="progress", pct=6, note="Computing the ground-truth effect by counterfactual")
    all_on = np.ones(n_hours)
    eff = []
    for sd in range(cfg.seed + 10, cfg.seed + 10 + cfg.ex_truth_draws):
        a = simulate(policy=policy, seed=sd, **base)
        b = simulate(policy=policy, seed=sd, treatment_mask=all_on,
                     treatment_price_scale=treat_scale, **base)
        eff.append(b.rides.sum() / a.rides.sum() - 1)
    truth = float(np.mean(eff))
    truth_sd = float(np.std(eff, ddof=1))
    # the truth is itself an average over paired counterfactual runs, so it has
    # a standard error, and every bias below inherits it
    truth_se = float(truth_sd / np.sqrt(len(eff)))

    pre = simulate(policy=policy, seed=cfg.seed + 99, **base)
    cov = (pre.groupby(["region_id", "dow", "hod"]).rides.mean()
           .rename("cov").reset_index())

    ladder = LADDERS["experiment"]
    out = []
    for ai, spec in enumerate(ladder):
        emit(type="approach_started", approach=spec["id"], name=spec["name"],
             level=spec["level"])
        ests, ses = [], []
        for r in range(cfg.ex_draws):
            g = np.random.default_rng(4000 + r)
            sd = cfg.seed + 20 + r
            if spec["id"] == "user_split":
                d = simulate(policy=policy, seed=sd, split_frac=0.5,
                             split_price_scale=treat_scale, **base)
                ct = d.rides_ctrl.to_numpy() / np.maximum(d.req_ctrl.to_numpy(), 1e-9)
                tt = d.rides_treat.to_numpy() / np.maximum(d.req_treat.to_numpy(), 1e-9)
                e, s = _rel(tt, ct)
            elif spec["id"] in ("geo_naive", "geo_norm"):
                treated = g.choice(n_r, size=n_r // 2, replace=False)
                mask = np.zeros((n_hours, n_r))
                mask[:, treated] = 1.0
                d = simulate(policy=policy, seed=sd, treatment_mask=mask,
                             treatment_price_scale=treat_scale, **base)
                # The randomisation unit is the ZONE, not the zone-hour. Three
                # zones per arm, so the interval has to be built from three
                # numbers and a t critical value - treating 1,300 correlated
                # zone-hours as independent understates the spread by an order
                # of magnitude and makes a broken design look precise.
                if spec["id"] == "geo_naive":
                    zg = d.groupby("region_id").agg(
                        y=("rides", "mean"), assigned=("assigned", "max")).reset_index()
                else:
                    m = d.merge(cov, on=["region_id", "dow", "hod"], how="left")
                    m["ratio"] = m.rides / np.maximum(m["cov"], 1e-9)
                    zg = m.groupby("region_id").agg(
                        y=("ratio", "mean"), assigned=("assigned", "max")).reset_index()
                e, s = _rel(zg[zg.assigned == 1].y.to_numpy(),
                            zg[zg.assigned == 0].y.to_numpy(), crit=3.182)
            else:
                L = 4 if cfg.mode == "quick" else 6
                nb = int(np.ceil(n_hours / L))
                assign = g.integers(0, 2, size=nb)
                mask = np.repeat(assign, L)[:n_hours].astype(float)
                d = simulate(policy=policy, seed=sd, treatment_mask=mask,
                             treatment_price_scale=treat_scale, **base)
                d["block"] = (d.hour // L).astype(int)
                if spec["id"] == "switchback":
                    bl = d.groupby("block").agg(rides=("rides", "mean"),
                                                assigned=("assigned", "max")).reset_index()
                    e, s = _rel(bl[bl.assigned == 1].rides.to_numpy(),
                                bl[bl.assigned == 0].rides.to_numpy())
                else:
                    m = d.merge(cov, on=["region_id", "dow", "hod"], how="left")
                    bl = m.groupby("block").agg(rides=("rides", "mean"),
                                                cov=("cov", "mean"),
                                                assigned=("assigned", "max")).reset_index()
                    x, y = bl["cov"].to_numpy(), bl.rides.to_numpy()
                    theta = np.cov(y, x, ddof=1)[0, 1] / np.var(x, ddof=1)
                    ya = y - theta * (x - x.mean())
                    e, s = _rel(ya[bl.assigned == 1], ya[bl.assigned == 0])
            ests.append(e)
            ses.append(s)
            emit(type="progress",
                 pct=10 + int(80 * (ai + (r + 1) / cfg.ex_draws) / len(ladder)),
                 note=f"{spec['name']}: draw {r + 1}/{cfg.ex_draws}")
        e = np.asarray(ests)
        s = np.asarray(ses)
        rec = {
            "id": spec["id"], "name": spec["name"], "level": spec["level"],
            "family": spec["family"],
            "mean_estimate": float(e.mean()),
            "bias": float(e.mean() - truth),
            "bias_pct_of_truth": float(100 * (e.mean() - truth) / max(abs(truth), 1e-9)),
            "abs_bias_pct": float(min(abs(100 * (e.mean() - truth)
                                          / max(abs(truth), 1e-9)), 9999.0)),
            "sd": float(e.std(ddof=1)),
            # the reported bias is a mean over a handful of randomisation
            # draws, so it carries its own error; hiding that would let
            # Monte-Carlo noise read as a finding
            "bias_se": float(e.std(ddof=1) / np.sqrt(len(e))),
            "rmse": float(np.sqrt(np.mean((e - truth) ** 2))),
            "coverage_95": float(np.mean(np.abs(e - truth) <= 1.96 * s)),
            "sign_correct": float(np.mean(np.sign(e) == np.sign(truth))),
            "mde_80": float(2.802 * s.mean()),
            "draws": int(len(e)),
        }
        out.append(rec)
        emit(type="approach_completed", approach=spec["id"], metrics=rec)

    # Selection: among designs whose 95% interval actually covers the truth at
    # least 80% of the time, take the lowest RMSE. A design that is precise and
    # wrong is worse than one that is imprecise and honest.
    honest = [r for r in out if r["coverage_95"] >= 0.8]
    winner = min(honest or out, key=lambda r: r["rmse"])
    met_bar = bool(honest)
    selection_rule = ("95% interval must cover the truth in at least 80% of "
                      "draws, then lowest RMSE wins"
                      + ("" if met_bar else " - and on this run NO design "
                         "cleared the coverage bar, so the lowest RMSE won on "
                         "its own and every interval here should be distrusted"))
    return {
        "kind": "ladder",
        "metric": "rmse",
        "metric_label": "RMSE against the computable truth (pp)",
        "truth": truth,
        "truth_sd": truth_sd,
        "truth_se": truth_se,
        "truth_draws": int(cfg.ex_truth_draws),
        "treatment": {
            "scale": treat_scale, "policy": policy,
            "description": f"raise every fare {100 * (treat_scale - 1):.0f}% on top of "
                           f"whatever {policy.upper()} would otherwise charge",
            "outcome": "completed rides",
        },
        "approaches": out,
        "chosen": winner,
        "selection_rule": selection_rule,
        "met_bar": met_bar,
        "draws": cfg.ex_draws,
    }


# ---------------------------------------------------------------- stage 6 --
def stage_dispatch(cfg, ctx, rng, emit):
    days = cfg.di_days
    emit(type="progress", pct=8, note="Pre-training the driver value function")
    warm = DISPATCH.simulate_dispatch(policy="value", n_days=max(8, 3 * days),
                                      seed=cfg.seed + 40, pickup_cost=2.0,
                                      value_weight=1.5)
    V = np.array(warm["value_table"])

    ladder = LADDERS["dispatch"]
    out = []
    for ai, spec in enumerate(ladder):
        emit(type="approach_started", approach=spec["id"], name=spec["name"],
             level=spec["level"])
        r = DISPATCH.simulate_dispatch(
            policy=spec["id"], n_days=days, seed=cfg.seed + 41,
            warm_V=V if spec["id"] == "value" else None,
            learn_value=(spec["id"] == "value"),
            pickup_cost=2.0, value_weight=1.5)
        rec = {
            "id": spec["id"], "name": spec["name"], "level": spec["level"],
            "family": spec["family"],
            "requests": r["requests"], "matched": r["matched"],
            "fill_rate": r["fill_rate"], "unavailability": r["abandon_rate"],
            "pickup_min": r["avg_pickup_min"], "total_wait_min": r["avg_total_wait_min"],
            "utilisation": r["utilization"],
            "deadhead_share": r["pickup_share_of_driving"],
            "driver_earnings_hr": r["driver_earnings_hr"],
        }
        out.append(rec)
        emit(type="approach_completed", approach=spec["id"], metrics=rec,
             pct=15 + int(80 * (ai + 1) / len(ladder)))
        if spec["id"] == "value":
            surface = [{"zone": DISPATCH.ZONES[z], "hod": h,
                        "value": float(np.array(r["value_table"])[z, h])}
                       for z in range(6) for h in range(24)]
            ctx["_value_surface"] = surface
        hourly = r["hourly"]
        rec["hourly"] = hourly

    winner = max(out, key=lambda r: r["fill_rate"])
    greedy = out[0]
    selection_rule = ("highest share of requests served on an identical, "
                      "pre-generated rider stream; wait times are reported "
                      "but do not break the tie")
    return {
        "kind": "ladder",
        "metric": "fill_rate",
        "metric_label": "share of requests served",
        "higher_is_better": True,
        "approaches": [{k: v for k, v in a.items() if k != "hourly"} for a in out],
        "hourly": {a["id"]: a["hourly"] for a in out},
        "chosen": winner,
        "selection_rule": selection_rule,
        "baseline": greedy,
        "value_surface": ctx.get("_value_surface"),
        "meta": {"grid": DISPATCH.GRID, "drivers": DISPATCH.N_DRIVERS,
                 "days": days, "batch_min": DISPATCH.BATCH_MIN_DEFAULT,
                 "patience_min": DISPATCH.PATIENCE_MIN},
    }


# --------------------------------------------------------------- assembly --
_STAGE_ORDER = [
    {"key": "generate", "fn": stage_generate},
    {"key": "forecast", "fn": stage_forecast},
    {"key": "elasticity", "fn": stage_elasticity},
    {"key": "pricing", "fn": stage_pricing},
    {"key": "experiment", "fn": stage_experiment},
    {"key": "dispatch", "fn": stage_dispatch},
]


def _summarise(ctx, elapsed, cfg):
    g, f, e, p, x, d = (ctx["generate"], ctx["forecast"], ctx["elasticity"],
                        ctx["pricing"], ctx["experiment"], ctx["dispatch"])
    return {
        "elapsed_s": elapsed,
        "mode": cfg.mode,
        "seed": cfg.seed,
        "rows": g["rows"],
        "rides": g["totals"]["rides"],
        "chosen": {
            "forecast": f["chosen"]["name"],
            "elasticity": e["chosen"]["name"],
            "pricing": p["chosen"]["name"],
            "experiment": x["chosen"]["name"],
            "dispatch": d["chosen"]["name"],
        },
        "headline": [
            # good_when_negative says which direction counts as a win, because
            # these are not all the same kind of number: a forecast error going
            # down is good, rides going up is good
            {"stage": "forecast", "label": "Forecast error vs. seasonal naive",
             "value": -f["improvement_vs_baseline"], "format": "pct_signed",
             "good_when_negative": True},
            {"stage": "elasticity", "label": "Elasticity bias, simplest vs. chosen",
             "value": e["approaches"][0]["abs_bias_pct"] - e["chosen"]["abs_bias_pct"],
             "format": "pp", "good_when_negative": False},
            {"stage": "pricing", "label": "Rides vs. the best constant fare",
             "value": p["chosen"]["rides"] / p["baseline"]["rides"] - 1,
             "format": "pct_signed", "good_when_negative": False},
            {"stage": "experiment", "label": "Rider-level A/B error vs. chosen design",
             "value": x["approaches"][0]["abs_bias_pct"] - x["chosen"]["abs_bias_pct"],
             "format": "pp", "good_when_negative": False},
            {"stage": "dispatch", "label": "Requests served vs. greedy",
             "value": d["chosen"]["fill_rate"] / d["baseline"]["fill_rate"] - 1,
             "format": "pct_signed", "good_when_negative": False},
        ],
        "chain": p["chain_value"],
    }
