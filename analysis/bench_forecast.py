"""Benchmark 2 - short-horizon demand forecasting on the simulated marketplace.

Design choices are deliberate and defensible:

* ROLLING-ORIGIN backtest, never a random split. Cerqueira, Torgo & Mozetic
  (arXiv:1905.11744) show that under non-stationarity only out-of-sample
  methods preserving temporal order give unbiased error estimates.
* MASE against a SEASONAL-NAIVE (t-168) baseline, so "better than doing
  nothing" is measurable rather than assumed.
* Gradient boosting as the primary learner. In M5 the winning entry was an
  ensemble of 220 LightGBM models; the Monash archive shows classical methods
  beating deep nets on its Rideshare dataset. GBMs are the right default here.
* Quantile heads (P10/P50/P90) with pinball loss and empirical coverage,
  because supply positioning is a decision under uncertainty -- a point
  forecast cannot express "do not send drivers here, the variance is too high".
"""

from __future__ import annotations

import json
import warnings

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.ensemble import RandomForestRegressor
import lightgbm as lgb

from simulator import simulate, latent_demand, REGIONS

warnings.filterwarnings("ignore")

N_DAYS = 400
SEED = 23
HORIZONS = [1, 2, 3, 6, 12, 24]
HEADLINE_H = 1
N_FOLDS = 4
TEST_DAYS = 14


# ---------------------------------------------------------------------------
def build_panel() -> pd.DataFrame:
    rng = np.random.default_rng(SEED)
    dem = latent_demand(N_DAYS * 24, rng)
    df = simulate(policy="ptv2", seed=SEED, demand=dem, n_days=N_DAYS)
    df = df.sort_values(["region_id", "hour"]).reset_index(drop=True)
    return df


def make_features(df: pd.DataFrame, h: int) -> pd.DataFrame:
    """Direct h-step-ahead features. Every lag is >= h so nothing leaks."""
    g = df.groupby("region_id", group_keys=False)
    out = df[["hour", "region_id", "region", "hod", "dow", "is_weekend",
              "day", "rides", "rain", "event"]].copy()

    for lag in sorted({h, h + 1, h + 2, max(24, h), max(48, h),
                       max(72, h), 168, 336}):
        out[f"lag_{lag}"] = g["rides"].shift(lag)

    # Rolling statistics computed strictly on information available at the
    # forecast origin (shift by h first, then roll).
    shifted = g["rides"].shift(h)
    out["roll_mean_24"] = shifted.groupby(df.region_id).transform(
        lambda s: s.rolling(24, min_periods=6).mean())
    out["roll_mean_168"] = shifted.groupby(df.region_id).transform(
        lambda s: s.rolling(168, min_periods=48).mean())
    out["roll_std_24"] = shifted.groupby(df.region_id).transform(
        lambda s: s.rolling(24, min_periods=6).std())
    out["roll_max_168"] = shifted.groupby(df.region_id).transform(
        lambda s: s.rolling(168, min_periods=48).max())

    # Same-hour-last-week / same-hour-two-weeks-ago average.
    out["seasonal_avg"] = (out["lag_168"] + out["lag_336"]) / 2.0

    # Calendar encodings.
    out["hod_sin"] = np.sin(2 * np.pi * out.hod / 24)
    out["hod_cos"] = np.cos(2 * np.pi * out.hod / 24)
    out["dow_sin"] = np.sin(2 * np.pi * out.dow / 7)
    out["dow_cos"] = np.cos(2 * np.pi * out.dow / 7)

    # Exogenous signals available at forecast time. Events come from a
    # calendar and are genuinely known in advance; weather comes from a
    # FORECAST, so it is degraded with horizon-scaled multiplicative noise
    # rather than handed to the model perfectly. Without this the ablation
    # would be measuring the value of clairvoyance, not of a weather feed.
    # ADDITIVE noise, deliberately: multiplicative noise would leave rain == 0
    # untouched and hand the model a perfect dry/wet classifier, which is the
    # half of the signal that matters most. This way a dry hour can be
    # forecast wet and vice versa, at a rate that grows with the horizon.
    rng = np.random.default_rng(9_000 + h)
    raw = out["rain"].to_numpy()
    err = rng.normal(0, 0.045 * np.sqrt(h), len(out))
    out["rain_now"] = np.clip(raw * np.exp(rng.normal(0, 0.10, len(out))) + err,
                              0.0, None)
    out["event_now"] = out["event"]
    return out


FEATURE_BLOCKS = {
    "calendar": ["hod_sin", "hod_cos", "dow_sin", "dow_cos", "is_weekend",
                 "region_id"],
    "history": None,        # filled in at runtime (all lag_/roll_ columns)
    "exog": ["rain_now", "event_now"],
}


def metrics(y: np.ndarray, yhat: np.ndarray, scale: float) -> dict:
    err = y - yhat
    mae = float(np.mean(np.abs(err)))
    return dict(
        mae=mae,
        rmse=float(np.sqrt(np.mean(err ** 2))),
        wape=float(np.sum(np.abs(err)) / max(np.sum(np.abs(y)), 1e-9)),
        mase=float(mae / scale),
        bias=float(np.mean(err)),
    )


def pinball(y: np.ndarray, q: np.ndarray, tau: float) -> float:
    d = y - q
    return float(np.mean(np.maximum(tau * d, (tau - 1) * d)))


# ---------------------------------------------------------------------------
def run() -> dict:
    panel = build_panel()
    max_day = panel.day.max()

    folds = []
    for i in range(N_FOLDS):
        test_end = max_day - (N_FOLDS - 1 - i) * TEST_DAYS
        test_start = test_end - TEST_DAYS
        folds.append((test_start, test_end))

    results: dict[str, list[dict]] = {}
    horizon_rows = []
    importance = None
    quantile_out = None
    fold_detail = []
    example_series = None

    for h in HORIZONS:
        feat = make_features(panel, h)
        lag_cols = [c for c in feat.columns
                    if c.startswith(("lag_", "roll_", "seasonal_"))]
        FEATURE_BLOCKS["history"] = lag_cols
        all_feats = (FEATURE_BLOCKS["calendar"] + lag_cols
                     + FEATURE_BLOCKS["exog"])
        no_exog = FEATURE_BLOCKS["calendar"] + lag_cols

        feat = feat.dropna(subset=lag_cols).reset_index(drop=True)

        per_model: dict[str, list[dict]] = {}
        for fi, (ts, te) in enumerate(folds):
            tr = feat[feat.day < ts]
            teX = feat[(feat.day >= ts) & (feat.day < te)]
            if len(tr) < 5000 or len(teX) == 0:
                continue
            y_tr, y_te = tr.rides.to_numpy(), teX.rides.to_numpy()

            # MASE scale: in-sample MAE of the seasonal-naive benchmark.
            scale = float(np.mean(np.abs(
                tr.rides.to_numpy() - tr.lag_168.to_numpy())))

            preds: dict[str, np.ndarray] = {}
            preds["Naive (last obs)"] = teX[f"lag_{h}"].to_numpy()
            preds["Seasonal naive (t-168)"] = teX["lag_168"].to_numpy()

            # Historical mean by region x dow x hod, fitted on train only.
            hm = tr.groupby(["region_id", "dow", "hod"]).rides.mean()
            key = pd.MultiIndex.from_arrays(
                [teX.region_id, teX.dow, teX.hod])
            preds["Historical mean (r,dow,hod)"] = (
                hm.reindex(key).to_numpy())
            preds["Historical mean (r,dow,hod)"] = np.nan_to_num(
                preds["Historical mean (r,dow,hod)"], nan=float(tr.rides.mean()))

            Xtr, Xte = tr[all_feats].to_numpy(), teX[all_feats].to_numpy()
            Xtr_ne, Xte_ne = tr[no_exog].to_numpy(), teX[no_exog].to_numpy()

            ridge = Ridge(alpha=3.0).fit(Xtr, y_tr)
            preds["Ridge regression"] = ridge.predict(Xte)

            if h == HEADLINE_H:
                rf = RandomForestRegressor(
                    n_estimators=120, min_samples_leaf=6, n_jobs=-1,
                    random_state=0).fit(Xtr, y_tr)
                preds["Random forest"] = rf.predict(Xte)

            gbm_params = dict(objective="regression", n_estimators=700,
                              learning_rate=0.05, num_leaves=63,
                              min_child_samples=25, subsample=0.85,
                              subsample_freq=1, colsample_bytree=0.85,
                              verbose=-1, n_jobs=-1, random_state=0)
            gbm = lgb.LGBMRegressor(**gbm_params).fit(Xtr, y_tr)
            preds["LightGBM"] = gbm.predict(Xte)

            gbm_ne = lgb.LGBMRegressor(**gbm_params).fit(Xtr_ne, y_tr)
            preds["LightGBM (no weather/events)"] = gbm_ne.predict(Xte_ne)

            # Poisson objective -- counts are non-negative and heteroscedastic.
            gbm_p = lgb.LGBMRegressor(**{**gbm_params,
                                         "objective": "poisson"}).fit(Xtr, y_tr)
            preds["LightGBM (Poisson loss)"] = gbm_p.predict(Xte)

            # Drift-robust variant. A tree model cannot extrapolate a trend:
            # it only reproduces levels it saw in training, so on a growing
            # marketplace it under-forecasts by construction (watch the `bias`
            # column). Exponential recency weighting concentrates the fit on
            # the most recent regime.
            age = float(tr.day.max()) - tr.day.to_numpy()
            w = np.exp(-age / 45.0)          # 45-day half-life-ish decay
            gbm_w = lgb.LGBMRegressor(**gbm_params).fit(Xtr, y_tr,
                                                        sample_weight=w)
            preds["LightGBM (recency-weighted)"] = gbm_w.predict(Xte)

            for name, yp in preds.items():
                yp = np.nan_to_num(np.asarray(yp, dtype=float))
                per_model.setdefault(name, []).append(
                    metrics(y_te, yp, scale))

            if h == HEADLINE_H:
                fold_detail.append(dict(
                    fold=fi, test_start_day=int(ts), test_end_day=int(te),
                    n_train=int(len(tr)), n_test=int(len(teX)),
                    seasonal_naive_mae=float(np.mean(np.abs(
                        y_te - np.nan_to_num(preds["Seasonal naive (t-168)"])))),
                    lightgbm_mae=float(np.mean(np.abs(
                        y_te - preds["LightGBM"]))),
                ))

            # ---- quantile heads + example series on the final fold --------
            if h == HEADLINE_H and fi == len(folds) - 1:
                # Split the training window: fit the quantile heads on all
                # but the last 10 days, and hold those 10 days out as a
                # CALIBRATION set for conformalisation.
                cal_start = int(tr.day.max()) - 10
                fit_m = tr.day < cal_start
                Xfit, yfit = tr.loc[fit_m, all_feats].to_numpy(), \
                    tr.loc[fit_m, "rides"].to_numpy()
                Xcal, ycal = tr.loc[~fit_m, all_feats].to_numpy(), \
                    tr.loc[~fit_m, "rides"].to_numpy()

                qpred, qcal = {}, {}
                for tau in (0.1, 0.5, 0.9):
                    m = lgb.LGBMRegressor(**{**gbm_params,
                                             "objective": "quantile",
                                             "alpha": tau}).fit(Xfit, yfit)
                    qpred[tau] = m.predict(Xte)
                    qcal[tau] = m.predict(Xcal)

                cov = float(np.mean((y_te >= qpred[0.1]) & (y_te <= qpred[0.9])))
                width = float(np.mean(qpred[0.9] - qpred[0.1]))

                # Conformalised quantile regression (Romano, Patterson &
                # Candes, NeurIPS 2019): the conformity score is how far the
                # truth falls outside the predicted band; its (1-alpha)
                # quantile on held-out data is the correction that restores
                # finite-sample marginal coverage.
                scores = np.maximum(qcal[0.1] - ycal, ycal - qcal[0.9])
                n = len(scores)
                k = min(int(np.ceil((n + 1) * 0.80)), n) - 1
                qhat = float(np.sort(scores)[k])
                lo_c, hi_c = qpred[0.1] - qhat, qpred[0.9] + qhat
                cov_c = float(np.mean((y_te >= lo_c) & (y_te <= hi_c)))

                quantile_out = dict(
                    pinball_p10=pinball(y_te, qpred[0.1], 0.1),
                    pinball_p50=pinball(y_te, qpred[0.5], 0.5),
                    pinball_p90=pinball(y_te, qpred[0.9], 0.9),
                    coverage_80=cov,
                    nominal_coverage=0.80,
                    mean_interval_width=width,
                    conformal_adjustment=qhat,
                    coverage_80_conformal=cov_c,
                    mean_interval_width_conformal=float(np.mean(hi_c - lo_c)),
                    calibration_days=10,
                    mean_actual=float(y_te.mean()),
                )

                imp = pd.Series(gbm.feature_importances_,
                                index=all_feats).sort_values(ascending=False)
                imp = imp / imp.sum()
                importance = [dict(feature=k, importance=float(v))
                              for k, v in imp.head(16).items()]

                # One region, one week, actual vs P10/P50/P90.
                sel = teX[(teX.region_id == 0)].head(24 * 7)
                idx = sel.index.to_numpy()
                pos = np.searchsorted(teX.index.to_numpy(), idx)
                # The plotted band is the CONFORMALISED one, matching the
                # coverage figure reported alongside it.
                example_series = [
                    dict(hour=int(r.hour), hod=int(r.hod),
                         actual=float(r.rides),
                         p10=float(lo_c[j]),
                         p50=float(qpred[0.5][j]),
                         p90=float(hi_c[j]),
                         p10_raw=float(qpred[0.1][j]),
                         p90_raw=float(qpred[0.9][j]),
                         lgbm=float(preds["LightGBM"][j]),
                         seasonal_naive=float(np.nan_to_num(
                             preds["Seasonal naive (t-168)"][j])))
                    for r, j in zip(sel.itertuples(), pos)
                ]

        agg = {name: {k: float(np.mean([f[k] for f in fs]))
                      for k in fs[0]} for name, fs in per_model.items()}
        for name, m in agg.items():
            horizon_rows.append(dict(horizon=h, model=name, **m))
        if h == HEADLINE_H:
            results["headline"] = [dict(model=n, **m) for n, m in agg.items()]

    # ---- horizon degradation curve for the key models --------------------
    hz = pd.DataFrame(horizon_rows)
    keep = ["Seasonal naive (t-168)", "Historical mean (r,dow,hod)",
            "Ridge regression", "LightGBM", "LightGBM (no weather/events)",
            "LightGBM (Poisson loss)", "LightGBM (recency-weighted)"]
    horizon_curve = (hz[hz.model.isin(keep)]
                     .pivot(index="horizon", columns="model", values="mase")
                     .reset_index().to_dict("records"))
    horizon_curve_mae = (hz[hz.model.isin(keep)]
                         .pivot(index="horizon", columns="model", values="mae")
                         .reset_index().to_dict("records"))

    return dict(
        headline=sorted(results["headline"], key=lambda r: r["mase"]),
        horizon_rows=horizon_rows,
        horizon_curve=horizon_curve,
        horizon_curve_mae=horizon_curve_mae,
        quantile=quantile_out,
        importance=importance,
        folds=fold_detail,
        example_series=example_series,
        meta=dict(n_days=N_DAYS, seed=SEED, n_folds=N_FOLDS,
                  test_days=TEST_DAYS, horizons=HORIZONS,
                  n_regions=len(REGIONS),
                  headline_horizon=HEADLINE_H),
    )


if __name__ == "__main__":
    res = run()
    with open("../dashboard/src/data/forecast.json", "w") as f:
        json.dump(res, f, indent=1)
    print(pd.DataFrame(res["headline"]).round(4).to_string())
    print("\nquantile:", res["quantile"])
    print("\nhorizon MASE:")
    print(pd.DataFrame(res["horizon_curve"]).round(4).to_string())
