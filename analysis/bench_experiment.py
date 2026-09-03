"""Benchmark 4 - measuring a pricing change without lying to yourself.

The treatment is a real pricing decision: tighten the PTv2 service target from
a 4.5-minute ETA to 3.2 minutes, i.e. surge harder to protect wait times.

Ground truth is obtainable here because we can run the counterfactual: the same
demand path, once entirely on control and once entirely on treatment. That
global treatment effect is what every estimator below is scored against.

Designs compared
----------------
user-split      Randomise RIDERS inside each region-hour. Both arms draw on
                the same driver pool, so the treatment arm's behaviour changes
                the control arm's wait time. This is the design reported to
                account for ~90% of randomised studies at a major rideshare
                platform, and the one Chamandy showed can be off by 6x on a
                marketplace metric.
geo-split       Randomise REGIONS. Removes within-cell interference but leaves
                between-region spillover (drivers relocate) and burns most of
                the statistical power on six clusters.
switchback      Randomise TIME BLOCKS city-wide. No cross-arm contamination
                within a block, but state carries across block boundaries.
                Block length is the bias-variance dial.
+ burn-in       Discard the first hour of each block (Hu & Wager 2022 show
                burn-in restores a near-sqrt(T) error rate under geometric
                mixing).
+ CUPED         Regression adjustment on a pre-period covariate
                (Deng, Xu, Kohavi & Walker, WSDM 2013).
"""

from __future__ import annotations

import json
import warnings

import numpy as np
import pandas as pd

from simulator import simulate, latent_demand, REGIONS

warnings.filterwarnings("ignore")

N_DAYS = 45
SEED = 77
CONTROL_ETA = 4.5
TREAT_ETA = 3.2
N_DRAWS = 60
BLOCKS = [1, 2, 4, 6, 12, 24]
METRIC = "rides"


def _gte(dem, n_days, seeds=(77, 78, 79, 80)) -> dict:
    """Ground-truth global treatment effect, averaged over market seeds."""
    eff_rides, eff_gb, eff_cs, eff_eta = [], [], [], []
    for sd in seeds:
        a = simulate(policy="ptv2", seed=sd, demand=dem, n_days=n_days,
                     eta_target=CONTROL_ETA)
        b = simulate(policy="ptv2", seed=sd, demand=dem, n_days=n_days,
                     eta_target=TREAT_ETA)
        eff_rides.append(b.rides.sum() / a.rides.sum() - 1)
        eff_gb.append(b.gross_bookings.sum() / a.gross_bookings.sum() - 1)
        eff_cs.append(b.rider_surplus.sum() / a.rider_surplus.sum() - 1)
        eff_eta.append(b.eta.mean() - a.eta.mean())
    return dict(rides=float(np.mean(eff_rides)),
                rides_sd=float(np.std(eff_rides)),
                gross_bookings=float(np.mean(eff_gb)),
                rider_surplus=float(np.mean(eff_cs)),
                eta_minutes=float(np.mean(eff_eta)))


def _summarise(name, ests, ses, truth, extra=None):
    e = np.asarray([x for x in ests if np.isfinite(x)], float)
    s = np.asarray([x for x in ses if np.isfinite(x)], float)
    bias = float(e.mean() - truth)
    out = dict(
        design=name,
        mean_estimate=float(e.mean()),
        bias=bias,
        bias_mcse=float(e.std(ddof=1) / np.sqrt(len(e))),
        bias_t=float(abs(bias) / (e.std(ddof=1) / np.sqrt(len(e)))),
        bias_pct_of_truth=float(100 * bias / abs(truth)),
        sd_across_draws=float(e.std(ddof=1)),
        rmse=float(np.sqrt(np.mean((e - truth) ** 2))),
        mean_se=float(s.mean()) if len(s) else float("nan"),
        coverage_95=float(np.mean(np.abs(e - truth) <= 1.96 * s))
        if len(s) == len(e) else float("nan"),
        sign_correct=float(np.mean(np.sign(e) == np.sign(truth))),
        mde_80=float(2.802 * s.mean()) if len(s) else float("nan"),
        n_draws=int(len(e)),
    )
    if extra:
        out.update(extra)
    return out


def _diff_means(y_t, y_c):
    """Welch difference in means expressed as a relative effect."""
    mt, mc = y_t.mean(), y_c.mean()
    se = np.sqrt(y_t.var(ddof=1) / len(y_t) + y_c.var(ddof=1) / len(y_c))
    rel = mt / mc - 1
    return float(rel), float(se / mc)


def run() -> dict:
    rng = np.random.default_rng(SEED)
    dem = latent_demand(N_DAYS * 24, rng)
    n_hours = N_DAYS * 24
    n_r = len(REGIONS)

    truth = _gte(dem, N_DAYS)
    tr_rides = truth["rides"]

    # Pre-period control run used as the CUPED / DiD covariate source.
    pre = simulate(policy="ptv2", seed=SEED + 100, demand=dem, n_days=N_DAYS,
                   eta_target=CONTROL_ETA)
    cov = (pre.groupby(["region_id", "dow", "hod"]).rides.mean()
           .rename("cov").reset_index())

    designs = []

    # ---------------------------------------------------- 1. user-split -----
    est, se = [], []
    for r in range(N_DRAWS):
        d = simulate(policy="ptv2", seed=SEED + r, demand=dem, n_days=N_DAYS,
                     eta_target=CONTROL_ETA, split_frac=0.5,
                     split_eta_target=TREAT_ETA)
        ct = d.rides_ctrl.to_numpy() / np.maximum(d.req_ctrl.to_numpy(), 1e-9)
        tt = d.rides_treat.to_numpy() / np.maximum(d.req_treat.to_numpy(), 1e-9)
        rel = tt.mean() / ct.mean() - 1
        s = np.sqrt(tt.var(ddof=1) / len(tt) + ct.var(ddof=1) / len(ct)) / ct.mean()
        est.append(rel)
        se.append(s)
    designs.append(_summarise(
        "Rider-level split (50/50 within each region-hour)", est, se, tr_rides,
        dict(note="Both arms share one driver pool. Treated riders are quoted "
                  "a higher surge, ride less, and free up drivers - which "
                  "shortens the wait for CONTROL riders too. The measured "
                  "contrast is a within-cell price effect at a contaminated "
                  "wait time, not the effect of running the policy.")))

    # ---------------------------------------------------- 2. geo split ------
    est, se, est_did, se_did = [], [], [], []
    for r in range(N_DRAWS):
        g = np.random.default_rng(1000 + r)
        treated = g.choice(n_r, size=n_r // 2, replace=False)
        mask = np.zeros((n_hours, n_r))
        mask[:, treated] = 1.0
        d = simulate(policy="ptv2", seed=SEED + r, demand=dem, n_days=N_DAYS,
                     eta_target=CONTROL_ETA, treatment_mask=mask,
                     treatment_eta_target=TREAT_ETA)
        yt = d[d.assigned == 1].rides.to_numpy()
        yc = d[d.assigned == 0].rides.to_numpy()
        a, b = _diff_means(yt, yc)
        est.append(a)
        se.append(b)

        # Difference-in-differences against the pre-period control run.
        m = d.merge(cov, on=["region_id", "dow", "hod"], how="left")
        m["ratio"] = m.rides / np.maximum(m["cov"], 1e-9)
        rt = m[m.assigned == 1].ratio.to_numpy()
        rc = m[m.assigned == 0].ratio.to_numpy()
        est_did.append(rt.mean() / rc.mean() - 1)
        se_did.append(np.sqrt(rt.var(ddof=1) / len(rt)
                              + rc.var(ddof=1) / len(rc)) / rc.mean())
    designs.append(_summarise(
        "Geo split (3 of 6 regions treated, naive means)", est, se, tr_rides,
        dict(note="Regions differ by an order of magnitude in size, so a raw "
                  "difference in means is dominated by which regions happened "
                  "to be drawn. Six clusters is very little power.")))
    designs.append(_summarise(
        "Geo split + pre-period normalisation", est_did, se_did, tr_rides,
        dict(note="Dividing each cell by its pre-period mean removes the "
                  "between-region level differences. Residual bias is real "
                  "spillover: drivers relocate out of treated zones.")))

    # ---------------------------------------------------- 3. switchbacks ----
    block_rows = []
    stash = {}
    for L in BLOCKS:
        est, se = [], []
        frames = []
        for r in range(N_DRAWS):
            g = np.random.default_rng(2000 + r)
            n_blocks = int(np.ceil(n_hours / L))
            assign = g.integers(0, 2, size=n_blocks)
            mask = np.repeat(assign, L)[:n_hours].astype(float)
            d = simulate(policy="ptv2", seed=SEED + r, demand=dem,
                         n_days=N_DAYS, eta_target=CONTROL_ETA,
                         treatment_mask=mask, treatment_eta_target=TREAT_ETA)
            d["block"] = (d.hour // L).astype(int)
            # Block-level means: the randomisation unit is the block, so the
            # analysis unit must be too (a cell-level t-test here gives
            # catastrophic false-positive rates).
            bl = d.groupby(["block"]).agg(rides=("rides", "mean"),
                                          assigned=("assigned", "max")).reset_index()
            yt = bl[bl.assigned == 1].rides.to_numpy()
            yc = bl[bl.assigned == 0].rides.to_numpy()
            a, b = _diff_means(yt, yc)
            est.append(a)
            se.append(b)
            if L in (4, 6):
                frames.append((d, mask, L))
        row = _summarise(f"Switchback, {L}h blocks", est, se, tr_rides)
        row["block_hours"] = L
        designs.append(row)
        block_rows.append(dict(block_hours=L, bias=row["bias"],
                               abs_bias=abs(row["bias"]),
                               bias_mcse=row["bias_mcse"],
                               bias_t=row["bias_t"],
                               sd=row["sd_across_draws"], rmse=row["rmse"],
                               mean_se=row["mean_se"], mde_80=row["mde_80"]))
        if L in (4, 6):
            stash[L] = frames

    # ------------------------------------- 4. switchback + burn-in / CUPED --
    L = 6
    est_b, se_b, est_c, se_c = [], [], [], []
    for d, mask, _ in stash[L]:
        d = d.copy()
        d["block"] = (d.hour // L).astype(int)
        d["pos"] = (d.hour % L).astype(int)
        burn = d[d.pos >= 1]
        bl = burn.groupby("block").agg(rides=("rides", "mean"),
                                       assigned=("assigned", "max")).reset_index()
        a, b = _diff_means(bl[bl.assigned == 1].rides.to_numpy(),
                           bl[bl.assigned == 0].rides.to_numpy())
        est_b.append(a)
        se_b.append(b)

        m = d.merge(cov, on=["region_id", "dow", "hod"], how="left")
        blk = m.groupby("block").agg(rides=("rides", "mean"),
                                     cov=("cov", "mean"),
                                     assigned=("assigned", "max")).reset_index()
        x = blk["cov"].to_numpy()
        y = blk.rides.to_numpy()
        theta = np.cov(y, x, ddof=1)[0, 1] / np.var(x, ddof=1)
        yadj = y - theta * (x - x.mean())
        t_, c_ = yadj[blk.assigned == 1], yadj[blk.assigned == 0]
        rel = t_.mean() / c_.mean() - 1
        s = np.sqrt(t_.var(ddof=1) / len(t_) + c_.var(ddof=1) / len(c_)) / c_.mean()
        est_c.append(rel)
        se_c.append(s)

    base = [r for r in designs if r.get("block_hours") == L][0]
    d_burn = _summarise(f"Switchback {L}h + 1h burn-in", est_b, se_b, tr_rides)
    d_cuped = _summarise(f"Switchback {L}h + CUPED", est_c, se_c, tr_rides)
    d_burn["note"] = ("Dropping the first hour of every block removes the "
                      "worst of the carryover: the market needs time to settle "
                      "after a policy flip.")
    d_cuped["note"] = ("Regression adjustment on the pre-period mean of the "
                       "same region-hour-of-week cell. Pure variance "
                       "reduction - it cannot fix bias.")
    d_burn["variance_reduction_vs_base"] = float(
        1 - (d_burn["sd_across_draws"] / base["sd_across_draws"]) ** 2)
    d_cuped["variance_reduction_vs_base"] = float(
        1 - (d_cuped["sd_across_draws"] / base["sd_across_draws"]) ** 2)
    designs.extend([d_burn, d_cuped])

    # ------------------------------------------------- 5. carryover profile -
    # How long does the market take to reach the new steady state after the
    # arm actually FLIPS? Blocks that repeat the previous arm are excluded,
    # and each cell is compared with the same hour-of-day in a full-horizon
    # run of the arm currently in force.
    L = 6
    full_t = simulate(policy="ptv2", seed=SEED, demand=dem, n_days=N_DAYS,
                      eta_target=TREAT_ETA)
    full_c = simulate(policy="ptv2", seed=SEED, demand=dem, n_days=N_DAYS,
                      eta_target=CONTROL_ETA)
    ref_t = full_t.groupby(["region_id", "hod"]).rides.mean()
    ref_c = full_c.groupby(["region_id", "hod"]).rides.mean()

    n_blocks = int(np.ceil(n_hours / L))
    acc = {(pos, arm): [] for pos in range(L) for arm in (0, 1)}
    N_CARRY = 16
    for r in range(N_CARRY):
        g = np.random.default_rng(4242 + r)
        assign = g.integers(0, 2, size=n_blocks)
        mask = np.repeat(assign, L)[:n_hours].astype(float)
        d = simulate(policy="ptv2", seed=SEED + r, demand=dem, n_days=N_DAYS,
                     eta_target=CONTROL_ETA, treatment_mask=mask,
                     treatment_eta_target=TREAT_ETA)
        flipped = np.zeros(n_blocks, bool)
        flipped[1:] = assign[1:] != assign[:-1]
        d["pos"] = (d.hour % L).astype(int)
        d["after_flip"] = np.repeat(flipped, L)[:n_hours][
            d.hour.astype(int).to_numpy()]
        for pos in range(L):
            sub = d[(d.pos == pos) & d.after_flip]
            for arm, ref in ((1, ref_t), (0, ref_c)):
                s2 = sub[sub.assigned == arm]
                if len(s2) == 0:
                    continue
                key = pd.MultiIndex.from_arrays([s2.region_id, s2.hod])
                expect = ref.reindex(key).to_numpy()
                ok = np.isfinite(expect) & (expect > 0)
                if ok.sum() == 0:
                    continue
                acc[(pos, arm)].append(
                    float(100 * (s2.rides.to_numpy()[ok] / expect[ok]).mean()
                          - 100))
    carry = []
    for (pos, arm), vals in acc.items():
        v = np.asarray(vals, float)
        carry.append(dict(hours_since_switch=pos,
                          arm="treatment" if arm else "control",
                          n_draws=int(len(v)),
                          gap_pct=float(v.mean()),
                          gap_se=float(v.std(ddof=1) / np.sqrt(len(v)))))
    carry.sort(key=lambda r: (r["arm"], r["hours_since_switch"]))

    return dict(
        truth=truth,
        designs=designs,
        block_curve=block_rows,
        carryover=carry,
        carryover_draws=N_CARRY,
        carryover_block_hours=L,
        meta=dict(n_days=N_DAYS, seed=SEED, n_draws=N_DRAWS,
                  control_eta_target=CONTROL_ETA,
                  treatment_eta_target=TREAT_ETA,
                  metric=METRIC, n_regions=n_r,
                  region_hours=int(n_hours * n_r)),
    )


if __name__ == "__main__":
    res = run()
    with open("../dashboard/src/data/experiment.json", "w") as f:
        json.dump(res, f, indent=1)
    print("truth:", {k: round(v, 5) for k, v in res["truth"].items()})
    print(pd.DataFrame(res["designs"])[
        ["design", "mean_estimate", "bias", "sd_across_draws", "rmse",
         "coverage_95", "sign_correct", "mde_80"]].round(5).to_string())
