"""Benchmark 5 - dispatch: who gets matched to whom.

A discrete-event city simulator with individual riders and drivers, batched
matching, and three dispatch policies:

  greedy       first-come-first-served, nearest idle driver
  hungarian    min-cost bipartite matching on pickup time within each batch
               (a major rideshare platform's published formulation:
               maximum-weight bipartite matching, whose LP relaxation is
               integral, solved with the Hungarian method)
  value-based  the same bipartite matching, but the edge weight is
               fare - pickup cost + gamma^d * V(destination) - V(origin),
               where V is a state-value function over (zone x time bucket)
               learned ONLINE by temporal-difference updates:
                   V(s_i) <- V(s_i) + alpha * (r_ij + gamma^d_ij V(s_ij) - V(s_i))
               This is the structure reported in "A Better Match for Drivers
               and Riders: Reinforcement Learning in a Ride-Hail Marketplace"
               (rideshare-industry research literature), which measured -13.0%
               unavailability, -3.0% rider cancellations, and >$30M/yr.

A second experiment sweeps the BATCH WINDOW: waiting longer thickens the
market but staleness costs riders. That trade-off is the subject of the
"timing the match" literature.
"""

from __future__ import annotations

import json
import warnings

import numpy as np
import pandas as pd
from scipy.optimize import linear_sum_assignment

warnings.filterwarnings("ignore")

GRID = 14                 # 14 x 14 cells
CELL_KM = 0.9
SPEED_KMH = 26.0
N_DRIVERS = 190
N_DAYS = 10
BATCH_MIN_DEFAULT = 1.0
PATIENCE_MIN = 5.0
FARE_BASE = 4.2
FARE_PER_KM = 1.55
SEED = 55

ZONES = ["Downtown Core", "Financial Dist", "Airport", "University",
         "Waterfront", "Suburb North"]
N_TB = 24                 # hourly value-function time buckets


def zone_of(i, j):
    """Partition the grid into six zones with distinct demand personalities."""
    if i < GRID // 2 and j < GRID // 2:
        return 0                       # Downtown Core
    if i < GRID // 2 and j >= GRID // 2:
        return 1                       # Financial District
    if i >= GRID // 2 and j < GRID // 3:
        return 3                       # University
    if i >= 3 * GRID // 4 and j >= 3 * GRID // 4:
        return 2                       # Airport (corner)
    if i >= GRID // 2 and j >= GRID // 2:
        return 4                       # Waterfront
    return 5                           # Suburb North


ZONE_ID = np.array([[zone_of(i, j) for j in range(GRID)] for i in range(GRID)])
CELL_XY = np.stack(np.meshgrid(np.arange(GRID), np.arange(GRID),
                               indexing="ij"), -1).reshape(-1, 2) * CELL_KM
CELL_ZONE = ZONE_ID.reshape(-1)
N_CELLS = GRID * GRID
# Coarse-coded spatial states for the value function: zone x hour, the
# "geohash x time bucket" factorisation described in the rideshare-industry
# research literature. A finer grid was
# tried and performed worse -- most fine cells never accumulate enough
# transitions, so their value stays at its initialisation and the policy
# refuses to send drivers there.
CELL_SUPER = CELL_ZONE
N_SUPER = 6


def demand_field(hod: int) -> np.ndarray:
    """Requests per minute per cell at a given hour of day."""
    commute = (1.5 * np.exp(-0.5 * ((hod - 8.0) / 1.4) ** 2)
               + 1.7 * np.exp(-0.5 * ((hod - 17.5) / 1.8) ** 2))
    night = 1.2 * np.exp(-0.5 * ((hod - 22.5) / 2.2) ** 2)
    base = 0.35 + 0.5 * np.exp(-0.5 * ((hod - 13.0) / 4.5) ** 2)
    w = np.array([1.05, 1.05, 0.78, 0.72, 0.62, 0.20])       # zone weights
    nightw = np.array([0.9, 0.2, 0.4, 1.1, 1.25, 0.3])
    comw = np.array([1.0, 1.4, 0.6, 0.6, 0.45, 0.9])
    per_zone = w * (base + comw * commute + nightw * night)
    field = per_zone[CELL_ZONE]
    return field * 0.031        # scale to a workable arrival rate per cell/min


# Origin zone -> destination zone. The matrix is deliberately asymmetric so
# that some destinations are worse places for a driver to be left than others:
# Suburb North originates little demand but absorbs a large share of trips, and
# the Airport sits in a corner of the grid with few outbound trips. A matcher
# that only minimises pickup time cannot see that cost; a value function can.
# (In the learned surface the Airport ends up lowest-valued, not Suburb North --
# corner geometry beats trip-flow imbalance here.)
DEST_W = np.array([
    [0.18, 0.16, 0.09, 0.12, 0.15, 0.30],
    [0.22, 0.13, 0.10, 0.10, 0.12, 0.33],
    [0.28, 0.22, 0.02, 0.10, 0.12, 0.26],
    [0.22, 0.12, 0.07, 0.16, 0.15, 0.28],
    [0.24, 0.12, 0.07, 0.13, 0.16, 0.28],
    [0.30, 0.22, 0.10, 0.12, 0.12, 0.14],
])
CELLS_BY_ZONE = [np.where(CELL_ZONE == z)[0] for z in range(6)]


def simulate_dispatch(policy="hungarian", batch_min=BATCH_MIN_DEFAULT,
                      n_days=N_DAYS, seed=SEED, n_drivers=N_DRIVERS,
                      learn_value=True, warm_V=None,
                      pickup_cost=0.42, value_weight=1.0):
    rng = np.random.default_rng(seed)
    # A SECOND generator drives everything about the demand process -
    # arrival counts, arrival times, destinations. It is advanced once per
    # batch regardless of what the matcher does, so every policy faces the
    # identical realised stream of riders. Sharing one generator would let
    # the policy perturb its own demand and quietly break the comparison.
    arr_rng = np.random.default_rng(seed + 500_000)
    total_min = n_days * 24 * 60
    n_batches = int(total_min / batch_min)

    drv_cell = rng.choice(N_CELLS, size=n_drivers,
                          p=np.ones(N_CELLS) / N_CELLS)
    drv_free_at = np.zeros(n_drivers)
    drv_earn = np.zeros(n_drivers)
    drv_busy_min = np.zeros(n_drivers)

    V = np.zeros((N_SUPER, N_TB)) if warm_V is None else warm_V.copy()
    alpha, gamma = 0.05, 0.9985     # per-minute discount

    waiting = []            # (cell, arrival_min)
    stats = dict(matched=0, abandoned=0, requests=0,
                 pickup_min=0.0, wait_min=0.0, fare=0.0, dist_km=0.0,
                 pickup_km=0.0)
    hourly = np.zeros((24, 4))      # matched, abandoned, pickup, requests

    for b in range(n_batches):
        t = b * batch_min
        hod = int((t // 60) % 24)
        tb = hod

        # --- arrivals -----------------------------------------------------
        lam = demand_field(hod) * batch_min
        n_new = arr_rng.poisson(lam)
        new_cells = np.repeat(np.arange(N_CELLS), n_new)
        # Riders arrive uniformly through the window that just elapsed and are
        # only visible to this batch, so the batching delay is really paid.
        offsets = arr_rng.random(len(new_cells)) * batch_min
        for c, off in zip(new_cells, offsets):
            z = CELL_ZONE[int(c)]
            dz = int(arr_rng.choice(6, p=DEST_W[z]))
            dc = int(arr_rng.choice(CELLS_BY_ZONE[dz]))
            waiting.append([int(c), t - float(off), dz, dc])
        stats["requests"] += len(new_cells)
        hourly[hod, 3] += len(new_cells)

        # --- expire impatient riders -------------------------------------
        keep = []
        for w in waiting:
            if t - w[1] > PATIENCE_MIN:
                stats["abandoned"] += 1
                hourly[int((w[1] // 60) % 24), 1] += 1
            else:
                keep.append(w)
        waiting = keep
        if not waiting:
            continue

        idle = np.where(drv_free_at <= t)[0]
        if len(idle) == 0:
            continue

        r_cells = np.array([w[0] for w in waiting])
        r_wait = t - np.array([w[1] for w in waiting])
        d_cells = drv_cell[idle]

        # Pickup time matrix (minutes), Manhattan distance on the grid.
        dist = np.abs(CELL_XY[d_cells][:, None, :]
                      - CELL_XY[r_cells][None, :, :]).sum(-1)
        pickup = dist / SPEED_KMH * 60.0

        # Destination and fare were fixed when the rider appeared, so they do
        # not change with who ends up matching them.
        dest_zone = np.array([w[2] for w in waiting])
        dest_cell = np.array([w[3] for w in waiting])
        trip_km = np.abs(CELL_XY[r_cells] - CELL_XY[dest_cell]).sum(-1) + 0.6
        trip_min = trip_km / SPEED_KMH * 60.0
        fare = FARE_BASE + FARE_PER_KM * trip_km

        n_d, n_rq = pickup.shape
        if policy == "greedy":
            # First-come-first-served: oldest request picks its nearest driver.
            order = np.argsort(-r_wait)
            taken = np.zeros(n_d, bool)
            pairs = []
            for rq in order:
                avail = np.where(~taken)[0]
                if len(avail) == 0:
                    break
                k = avail[np.argmin(pickup[avail, rq])]
                if pickup[k, rq] > 22.0:
                    continue
                taken[k] = True
                pairs.append((k, rq))
        else:
            if policy == "hungarian":
                score = -pickup
            elif policy == "value":
                # fare, minus the time cost of the pickup leg, plus the
                # change in the driver's positional value.
                v_dest = V[CELL_SUPER[dest_cell],
                           (tb + (trip_min // 60).astype(int)) % N_TB]
                v_org = V[CELL_SUPER[d_cells], tb][:, None]
                horizon = pickup + trip_min[None, :]
                score = (fare[None, :] - pickup_cost * pickup
                         + value_weight * (gamma ** horizon * v_dest[None, :]
                                           - v_org))
            else:
                raise ValueError(policy)
            score = np.where(pickup > 22.0, -1e6, score)
            pad = max(n_d, n_rq)
            M = np.full((pad, pad), -1e6)
            M[:n_d, :n_rq] = score
            ri, ci = linear_sum_assignment(-M)
            pairs = [(int(a), int(c)) for a, c in zip(ri, ci)
                     if a < n_d and c < n_rq and score[a, c] > -1e5]

        matched_rq = set()
        for k, rq in pairs:
            di = idle[k]
            pk = pickup[k, rq]
            tm = trip_min[rq]
            drv_free_at[di] = t + pk + tm
            drv_cell[di] = dest_cell[rq]
            drv_earn[di] += fare[rq]
            drv_busy_min[di] += pk + tm
            stats["matched"] += 1
            stats["pickup_min"] += pk
            stats["wait_min"] += r_wait[rq] + pk
            stats["fare"] += fare[rq]
            stats["dist_km"] += trip_km[rq]
            stats["pickup_km"] += dist[k, rq]
            hourly[hod, 0] += 1
            hourly[hod, 2] += pk
            matched_rq.add(rq)

            if learn_value:
                s_o = (CELL_SUPER[d_cells[k]], tb)
                s_d = (CELL_SUPER[dest_cell[rq]],
                       int((tb + (pk + tm) // 60) % N_TB))
                target = fare[rq] + gamma ** (pk + tm) * V[s_d]
                V[s_o] += alpha * (target - V[s_o])

        waiting = [w for i, w in enumerate(waiting) if i not in matched_rq]

        if learn_value:
            # Idling is a state transition too, and it pays nothing. Without
            # this update V is only ever learned from zones that get trips,
            # so quiet zones keep an artificially low value and the policy
            # refuses to serve them.
            served = {k for k, _ in pairs}
            idlers = [idle[k] for k in range(len(idle)) if k not in served]
            if idlers:
                zs = CELL_SUPER[drv_cell[np.array(idlers)]]
                tb2 = int((t + batch_min) // 60) % N_TB
                for z in np.unique(zs):
                    n_z = int((zs == z).sum())
                    tgt = (gamma ** batch_min) * V[z, tb2]
                    V[z, tb] += alpha * min(n_z, 6) / 6.0 * (tgt - V[z, tb])

    m = max(stats["matched"], 1)
    horizon_min = n_days * 24 * 60
    return dict(
        policy=policy,
        batch_min=batch_min,
        requests=int(stats["requests"]),
        matched=int(stats["matched"]),
        abandoned=int(stats["abandoned"]),
        fill_rate=stats["matched"] / max(stats["requests"], 1),
        abandon_rate=stats["abandoned"] / max(stats["requests"], 1),
        avg_pickup_min=stats["pickup_min"] / m,
        avg_total_wait_min=stats["wait_min"] / m,
        rides_per_driver_hour=stats["matched"] / (n_drivers * horizon_min / 60),
        utilization=float(drv_busy_min.sum() / (n_drivers * horizon_min)),
        pickup_share_of_driving=float(
            stats["pickup_km"] / max(stats["pickup_km"] + stats["dist_km"], 1)),
        driver_earnings_hr=float(drv_earn.sum()
                                 / (n_drivers * horizon_min / 60)),
        gross_bookings=float(stats["fare"]),
        hourly=[dict(hod=int(h), matched=float(hourly[h, 0]),
                     abandoned=float(hourly[h, 1]),
                     requests=float(hourly[h, 3]),
                     avg_pickup=float(hourly[h, 2] / max(hourly[h, 0], 1)))
                for h in range(24)],
        value_table=V.tolist(),
    )


def run() -> dict:
    # Warm-start the value function with a short pre-training pass, exactly as
    # an online system would arrive at the office already knowing something.
    # Hyper-parameters (pickup cost per minute, weight on the value term)
    # were selected on a held-out validation seed and are applied unchanged
    # to the reported test run.
    PICKUP_COST, VALUE_W = 2.0, 1.5
    warm = simulate_dispatch(policy="value", n_days=10, seed=SEED - 1,
                             pickup_cost=PICKUP_COST, value_weight=VALUE_W)
    V = np.array(warm["value_table"])

    policies = []
    for pol in ("greedy", "hungarian", "value"):
        r = simulate_dispatch(policy=pol, seed=SEED,
                              warm_V=V if pol == "value" else None,
                              learn_value=(pol == "value"),
                              pickup_cost=PICKUP_COST, value_weight=VALUE_W)
        policies.append(r)

    base = [p for p in policies if p["policy"] == "greedy"][0]
    for p in policies:
        p["matched_vs_greedy"] = p["matched"] / base["matched"] - 1
        p["pickup_vs_greedy"] = p["avg_pickup_min"] / base["avg_pickup_min"] - 1
        p["abandon_vs_greedy"] = (p["abandon_rate"] / base["abandon_rate"] - 1
                                  if base["abandon_rate"] else 0.0)
        p["earnings_vs_greedy"] = (p["driver_earnings_hr"]
                                   / base["driver_earnings_hr"] - 1)

    # ---- batch-window sweep ---------------------------------------------
    sweep = []
    for bm in (0.5, 1.0, 2.0, 3.0, 5.0, 8.0):
        r = simulate_dispatch(policy="hungarian", batch_min=bm, seed=SEED,
                              n_days=6, learn_value=False)
        sweep.append(dict(batch_min=bm, matched=r["matched"],
                          fill_rate=r["fill_rate"],
                          avg_pickup_min=r["avg_pickup_min"],
                          avg_total_wait_min=r["avg_total_wait_min"],
                          abandon_rate=r["abandon_rate"],
                          utilization=r["utilization"]))

    # ---- fleet-size sweep: throughput vs. supply -------------------------
    fleet = []
    for n in (120, 150, 190, 230, 280):
        r = simulate_dispatch(policy="hungarian", n_drivers=n, seed=SEED,
                              n_days=6, learn_value=False)
        fleet.append(dict(drivers=n, matched=r["matched"],
                          fill_rate=r["fill_rate"],
                          avg_pickup_min=r["avg_pickup_min"],
                          utilization=r["utilization"],
                          rides_per_driver_hour=r["rides_per_driver_hour"]))

    vt = np.array(policies[-1]["value_table"])
    value_surface = [dict(zone=ZONES[z], hod=h, value=float(vt[z, h]))
                     for z in range(6) for h in range(N_TB)]
    tuning = []
    for c in (1.2, 2.0, 3.0):
        for lw in (0.5, 1.0, 1.5):
            r = simulate_dispatch(policy="value", seed=SEED + 6, n_days=5,
                                  warm_V=V, pickup_cost=c, value_weight=lw)
            tuning.append(dict(pickup_cost=c, value_weight=lw,
                               fill_rate=r["fill_rate"],
                               avg_pickup_min=r["avg_pickup_min"],
                               driver_earnings_hr=r["driver_earnings_hr"],
                               utilization=r["utilization"]))

    return dict(
        policies=[{k: v for k, v in p.items() if k != "value_table"}
                  for p in policies],
        batch_sweep=sweep,
        fleet_sweep=fleet,
        value_surface=value_surface,
        value_tuning=tuning,
        meta=dict(grid=GRID, cell_km=CELL_KM, speed_kmh=SPEED_KMH,
                  n_drivers=N_DRIVERS, n_days=N_DAYS,
                  batch_min=BATCH_MIN_DEFAULT, patience_min=PATIENCE_MIN,
                  seed=SEED, zones=ZONES),
    )


if __name__ == "__main__":
    res = run()
    with open("../dashboard/src/data/dispatch.json", "w") as f:
        json.dump(res, f, indent=1)
    print(pd.DataFrame(res["policies"])[
        ["policy", "requests", "matched", "fill_rate", "abandon_rate",
         "avg_pickup_min", "utilization", "driver_earnings_hr",
         "matched_vs_greedy", "pickup_vs_greedy"]].round(4).to_string())
    print()
    print(pd.DataFrame(res["batch_sweep"]).round(4).to_string())
    print()
    print(pd.DataFrame(res["fleet_sweep"]).round(4).to_string())
