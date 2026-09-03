"""Benchmark 1 - dynamic pricing policies on the simulated marketplace.

Every policy is run against the SAME realised latent-demand path so the
comparison is a paired one; only the pricing rule differs.

Arms
----
flat        multiplier pinned at 1.00 (no surge at all)
static*     best single constant multiplier, grid-searched on revenue
            (Banerjee, Riquelme & Johari 2015: a well-chosen static price
             weakly dominates dynamic pricing on throughput in a stationary
             queueing model -- this arm makes the comparison honest)
ptv0        M/M/c utilisation trigger
ptv1        conversion-curve inversion
ptv2        ETA targeting via the spatial-Poisson law
ptv3        ptv2 + network budget across regions
"""

from __future__ import annotations

import json
import numpy as np
import pandas as pd

from simulator import (
    REGIONS, TRUE_PARAMS, simulate, latent_demand,
    eta_from_availability, conversion, wgc_throughput,
)

N_DAYS = 150
SEED = 11
TAKE_RATE = 0.14          # rideshare-industry disclosure: "approximately 14% of what passengers pay"
RESERVATION_WAGE = 24.0   # $/hr opportunity cost used for driver surplus


def _summarise(df: pd.DataFrame, label: str) -> dict:
    rides = df.rides.sum()
    gb = df.gross_bookings.sum()
    rider_surplus = df.rider_surplus.sum()
    driver_hours = df.online_drivers.sum()
    driver_surplus = (df.gross_bookings.sum() * (1 - TAKE_RATE)
                      - RESERVATION_WAGE * driver_hours)
    platform = gb * TAKE_RATE
    return dict(
        policy=label,
        rides=float(rides),
        gross_bookings=float(gb),
        platform_revenue=float(platform),
        avg_price=float(gb / max(rides, 1)),
        avg_multiplier=float(df.multiplier.mean()),
        p95_multiplier=float(df.multiplier.quantile(0.95)),
        pct_hours_surged=float((df.multiplier > 1.05).mean()),
        avg_eta=float(df.eta.mean()),
        p95_eta=float(df.eta.quantile(0.95)),
        unavailability=float(df.unavailability.mean()),
        p95_unavailability=float(df.unavailability.quantile(0.95)),
        utilization=float(df.utilization.mean()),
        conversion=float(df.conversion.mean()),
        driver_earnings_hr=float(df.driver_earnings_hr.mean()),
        driver_hours=float(driver_hours),
        rider_surplus=float(rider_surplus),
        driver_surplus=float(driver_surplus),
        total_welfare=float(rider_surplus + driver_surplus + platform),
    )


def run() -> dict:
    rng = np.random.default_rng(SEED)
    dem = latent_demand(N_DAYS * 24, rng)

    runs: dict[str, pd.DataFrame] = {}
    runs["flat"] = simulate(policy="flat", seed=SEED, demand=dem, n_days=N_DAYS)

    # ---- grid search the best static multiplier on platform revenue ------
    grid = np.round(np.arange(1.00, 2.05, 0.05), 2)
    static_curve = []
    for m in grid:
        d = simulate(policy="static", seed=SEED, demand=dem, n_days=N_DAYS,
                     static_mult=float(m))
        s = _summarise(d, f"static_{m:.2f}")
        static_curve.append(dict(multiplier=float(m),
                                 rides=s["rides"],
                                 gross_bookings=s["gross_bookings"],
                                 total_welfare=s["total_welfare"],
                                 avg_eta=s["avg_eta"],
                                 unavailability=s["unavailability"]))
    best_rev = max(static_curve, key=lambda r: r["gross_bookings"])
    best_wel = max(static_curve, key=lambda r: r["total_welfare"])
    runs["static_best"] = simulate(policy="static", seed=SEED, demand=dem,
                                   n_days=N_DAYS,
                                   static_mult=best_rev["multiplier"])

    for pol in ("ptv0", "ptv1", "ptv2", "ptv3"):
        runs[pol] = simulate(policy=pol, seed=SEED, demand=dem, n_days=N_DAYS)

    labels = {
        "flat": "No surge (1.00x)",
        "static_best": f"Best static ({best_rev['multiplier']:.2f}x)",
        "ptv0": "PTv0 - M/M/c utilisation",
        "ptv1": "PTv1 - conversion inversion",
        "ptv2": "PTv2 - ETA targeting",
        "ptv3": "PTv3 - network constrained",
    }
    summary = [_summarise(runs[k], labels[k]) for k in labels]

    # ---- hourly profile: flat vs ptv2 ------------------------------------
    prof = []
    for hod in range(24):
        f = runs["flat"][runs["flat"].hod == hod]
        v = runs["ptv2"][runs["ptv2"].hod == hod]
        prof.append(dict(
            hod=hod,
            demand=float(f.latent_demand.mean()),
            flat_eta=float(f.eta.mean()),
            ptv2_eta=float(v.eta.mean()),
            flat_rides=float(f.rides.mean()),
            ptv2_rides=float(v.rides.mean()),
            ptv2_multiplier=float(v.multiplier.mean()),
            flat_unavail=float(f.unavailability.mean()),
            ptv2_unavail=float(v.unavailability.mean()),
        ))

    # ---- per region -------------------------------------------------------
    region_tbl = []
    for name, *_ in REGIONS:
        f = runs["flat"][runs["flat"].region == name]
        v = runs["ptv2"][runs["ptv2"].region == name]
        region_tbl.append(dict(
            region=name,
            demand_per_hr=float(f.latent_demand.mean()),
            flat_eta=float(f.eta.mean()),
            ptv2_eta=float(v.eta.mean()),
            avg_multiplier=float(v.multiplier.mean()),
            p95_multiplier=float(v.multiplier.quantile(0.95)),
            rides_lift=float(v.rides.sum() / max(f.rides.sum(), 1) - 1),
            gb_lift=float(v.gross_bookings.sum() /
                          max(f.gross_bookings.sum(), 1) - 1),
            unavail_flat=float(f.unavailability.mean()),
            unavail_ptv2=float(v.unavailability.mean()),
        ))

    # ---- wild goose chase curve ------------------------------------------
    # Hold a stressed local market fixed and sweep the price level.
    # Castillo, Knoepfle & Weyl (EC'17): below a threshold price the market
    # enters a "wild goose chase" -- drivers spend so long on pickup legs that
    # raising the price INCREASES the number of trips completed. The capacity
    # identity is L = I + (t + T) * Q, so Q = (L - I) / (t + T) and long
    # pickup times T destroy throughput outright.
    p = dict(TRUE_PARAMS)
    area = np.array([14.0])
    drivers = np.array([46.0])
    lam = np.array([520.0])          # heavy demand on a small driver pool
    t_h = p["avg_trip_min"] / 60.0
    wgc = []
    for m in np.round(np.arange(0.50, 3.01, 0.05), 2):
        price = np.array([p["ref_price"] * m])
        busy = np.array([0.0])
        for _ in range(600):
            avail = np.maximum(drivers - busy, 1e-4)
            eta = eta_from_availability(avail, area, p["gamma_eta"])
            want = lam * conversion(price, eta, p)
            served = np.minimum(want, drivers / (t_h + eta / 60.0))
            busy = 0.94 * busy + 0.06 * np.minimum(
                served * (t_h + eta / 60.0), drivers * 0.99995)
        avail = np.maximum(drivers - busy, 1e-4)
        eta = eta_from_availability(avail, area, p["gamma_eta"])
        conv = conversion(price, eta, p)
        served = float(min(lam[0] * conv[0],
                           drivers[0] / (t_h + eta[0] / 60.0)))
        wgc.append(dict(multiplier=float(m), eta=float(eta[0]),
                        rides_per_hr=served,
                        revenue_per_hr=served * float(price[0]),
                        idle_drivers=float(avail[0]),
                        requests_converted=float(conv[0])))
    peak = max(wgc, key=lambda r: r["rides_per_hr"])

    # The textbook WGC picture: trip supply as a function of how many drivers
    # are left idle. Q(I) = (L - I) / (t + T(I)) is single-peaked -- too few
    # idle drivers means every dispatch is a long chase, too many means idle
    # capacity is wasted. Pricing is how a platform picks a point on it.
    supply_curve = []
    for idle in np.round(np.arange(0.05, 26.0, 0.15), 3):
        T = float(eta_from_availability(np.array([idle]), area,
                                        p["gamma_eta"])[0])
        q = float((drivers[0] - idle) / (t_h + T / 60.0))
        supply_curve.append(dict(idle_drivers=float(idle), eta=T,
                                 rides_per_hr=max(q, 0.0)))
    supply_peak = max(supply_curve, key=lambda r: r["rides_per_hr"])

    # ---- welfare asymmetry around the optimum ----------------------------
    # Castillo, Knoepfle & Weyl report a sharp asymmetry: under-pricing
    # destroys far more welfare than over-pricing. To make the same statement
    # here the sweep has to be centred on the ACTUAL optimum, not on the
    # reference fare -- so it runs in two passes.
    def _welfare_at(scale, days=70):
        d = simulate(policy="ptv2", seed=SEED, demand=dem, n_days=days,
                     price_scale=float(scale))
        return _summarise(d, f"scale_{scale:.3f}")

    coarse = {}
    for sc in np.round(np.arange(0.80, 1.61, 0.10), 2):
        coarse[float(sc)] = _welfare_at(sc)["total_welfare"]
    s_star = max(coarse, key=coarse.get)
    for sc in np.round(np.arange(s_star - 0.08, s_star + 0.09, 0.04), 3):
        if float(sc) not in coarse:
            coarse[float(sc)] = _welfare_at(sc)["total_welfare"]
    s_star = max(coarse, key=coarse.get)

    dev_curve = []
    base = None
    for dev in [-0.40, -0.30, -0.20, -0.10, 0.0, 0.10, 0.20, 0.30, 0.40]:
        r = _welfare_at(s_star * (1 + dev))
        if dev == 0.0:
            base = r
        dev_curve.append(dict(deviation=dev,
                              price_scale=float(s_star * (1 + dev)),
                              **{k: r[k] for k in
                                 ("total_welfare", "rides", "gross_bookings",
                                  "rider_surplus", "avg_eta",
                                  "unavailability")}))
    for row in dev_curve:
        row["welfare_index"] = row["total_welfare"] / base["total_welfare"]
        row["welfare_loss_pct"] = 100 * (1 - row["welfare_index"])
        row["rides_index"] = row["rides"] / base["rides"]
        row["surplus_index"] = row["rider_surplus"] / base["rider_surplus"]

    # ---- service-level frontier: sweep the PTv2 ETA target ---------------
    frontier = []
    for tgt in [2.5, 3.0, 3.5, 4.0, 4.5, 5.5, 6.5, 8.0, 10.0]:
        d = simulate(policy="ptv2", seed=SEED, demand=dem, n_days=60,
                     eta_target=tgt)
        s2 = _summarise(d, f"eta_{tgt}")
        frontier.append(dict(eta_target=tgt, **{
            k: s2[k] for k in ("rides", "gross_bookings", "rider_surplus",
                               "avg_eta", "p95_eta", "avg_multiplier",
                               "unavailability", "driver_earnings_hr",
                               "total_welfare")}))

    return dict(
        summary=summary,
        eta_frontier=frontier,
        static_curve=static_curve,
        best_static_revenue=best_rev,
        best_static_welfare=best_wel,
        hourly_profile=prof,
        region_table=region_tbl,
        wgc_curve=wgc,
        wgc_peak=peak,
        wgc_supply_curve=supply_curve,
        wgc_supply_peak=supply_peak,
        deviation_curve=dev_curve,
        deviation_optimum_scale=float(s_star),
        meta=dict(n_days=N_DAYS, seed=SEED, take_rate=TAKE_RATE,
                  reservation_wage=RESERVATION_WAGE,
                  region_hours=int(N_DAYS * 24 * len(REGIONS))),
    )


if __name__ == "__main__":
    res = run()
    with open("../dashboard/src/data/pricing.json", "w") as f:
        json.dump(res, f, indent=1)
    print(pd.DataFrame(res["summary"]).round(3).to_string())
    print("\nWGC peak:", res["wgc_peak"])
    print("\n", pd.DataFrame(res["deviation_curve"])[
        ["deviation", "welfare_loss_pct", "rides", "avg_eta"]].round(3).to_string())
