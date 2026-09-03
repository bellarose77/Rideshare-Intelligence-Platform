"""
PrimeTime-style ride-hail marketplace simulator.

The structural form is taken directly from a major rideshare platform's published
description of its PrimeTime pricing engine (Crapis & Sholley, "Dynamic Pricing to
Sustain Marketplace Balance", rideshare-industry engineering blog, 2020-11-10):

    PTv1 conversion / price response :  C(p) = alpha * exp(-beta * p)
    PTv2 ETA <-> availability law    :  ETA(a) = sqrt(pi / (gamma * a))
    PTv3                             :  network-constrained throughput max

and from the "wild goose chase" capacity identity (Castillo, Knoepfle & Weyl,
EC'17):

    L = I + t*Q + T*Q     =>   S(T, L) = (L - I(T)) / (t + T)

Ground-truth parameters are known by construction, so every model fitted
downstream can be scored against truth rather than against another model.

Calibration anchors (all from published sources, see research/citations.json):
  * price elasticity of conversion 0.9-1.4 for Standard rides
    (List, Muir, Pope & Sun, "Left-Digit Bias in a Ride-Hail Marketplace", RESTUD 90(6))
  * driver intertemporal labour-supply elasticity ~1.2
    (Angrist, Caldwell & Hall, AEJ:Applied 13(3) 2021)
"""

from __future__ import annotations

import numpy as np
import pandas as pd

# --------------------------------------------------------------------------
# Region definitions -- six zones with distinct marketplace personalities.
# --------------------------------------------------------------------------
REGIONS = [
    # name,           base demand, commuter wt, nightlife wt, driver pool, area km2
    ("Downtown Core", 210.0, 1.00, 0.90, 106.0, 9.0),
    ("Financial Dist", 155.0, 1.35, 0.25, 74.0, 7.0),
    ("Airport", 120.0, 0.55, 0.45, 49.0, 14.0),
    ("University", 95.0, 0.60, 1.10, 39.0, 8.0),
    ("Waterfront", 80.0, 0.45, 1.25, 30.0, 11.0),
    ("Suburb North", 70.0, 0.85, 0.30, 23.0, 26.0),
]

# Ground-truth structural parameters (the things models must recover).
TRUE_PARAMS = dict(
    # PTv1 conversion: C(p, eta) = alpha * exp(-beta_p * log(p)) * exp(-beta_e * eta)
    # We use a log-price form so beta_p IS the constant price elasticity of
    # conversion, directly comparable to the Left-Digit-Bias 0.9-1.4 range.
    beta_price=1.15,        # elasticity the PRICING ENGINE believes in
    # TRUE elasticity is heterogeneous. Ordering follows the intuition that
    # commute trips are less price-sensitive than discretionary ones, and
    # that captive locations (airport) are the least elastic of all.
    # Levels sit inside the 0.9-1.4 band List, Muir, Pope & Sun estimate for
    # Standard rides on a major ride-hail platform (RESTUD 90(6)).
    beta_region=(1.05, 0.95, 0.88, 1.34, 1.42, 1.22),
    beta_offpeak_mult=1.18,   # off-peak demand is more price-elastic
    peak_hours=(7, 8, 9, 16, 17, 18, 19),
    engine_beta_peak=None,      # optional per-region elasticity belief
    engine_beta_offpeak=None,
    beta_eta=0.055,         # per-minute ETA penalty on conversion
    alpha=0.92,             # baseline conversion at reference price / zero ETA
    gamma_eta=0.42,         # PTv2 spatial-Poisson constant, per km^2
    supply_elasticity=1.20, # driver hours w.r.t. expected earnings/hr
    avg_trip_min=13.5,      # t in the WGC identity
    ref_price=17.50,        # reference fare, USD
    choke_mult=6.0,         # max WTP as a multiple of ref_price (bounds CS)
    reposition_kappa=2.2,   # driver repositioning responsiveness across regions
)


def _fourier(t: np.ndarray, period: float, k: int) -> np.ndarray:
    """k harmonic pairs of Fourier terms for a seasonal cycle."""
    out = []
    for j in range(1, k + 1):
        out.append(np.sin(2 * np.pi * j * t / period))
        out.append(np.cos(2 * np.pi * j * t / period))
    return np.column_stack(out)


def latent_demand(n_hours: int, rng: np.random.Generator) -> pd.DataFrame:
    """Latent (price-independent) ride-request intensity per region-hour."""
    hours = np.arange(n_hours)
    hod = hours % 24
    dow = (hours // 24) % 7
    day = hours // 24

    # Commuter double peak (7-9am, 4-7pm) and nightlife peak (21-02).
    commute = (
        1.55 * np.exp(-0.5 * ((hod - 8.0) / 1.35) ** 2)
        + 1.75 * np.exp(-0.5 * ((hod - 17.5) / 1.7) ** 2)
    )
    night = (
        1.30 * np.exp(-0.5 * ((hod - 22.5) / 2.1) ** 2)
        + 1.05 * np.exp(-0.5 * (((hod + 24 - 1.0) % 24 - 24.0) / 1.8) ** 2)
    )
    base_shape = 0.30 + 0.55 * np.exp(-0.5 * ((hod - 13.0) / 4.5) ** 2)

    # Weekday / weekend modulation.
    is_weekend = (dow >= 5).astype(float)
    commute_mult = np.where(is_weekend > 0, 0.32, 1.0)
    night_mult = np.where(is_weekend > 0, 1.85, 1.0)

    # Slow trend + annual seasonality.
    trend = 1.0 + 0.00035 * day
    annual = 1.0 + 0.10 * np.sin(2 * np.pi * (day + 40) / 365.0)

    # Weather: autocorrelated rain intensity, daily resolution.
    rain_daily = np.zeros(day.max() + 1)
    for d in range(1, len(rain_daily)):
        rain_daily[d] = 0.55 * rain_daily[d - 1] + rng.normal(0, 1.0)
    rain = np.clip(rain_daily[day] * 0.18, 0, None)  # only positive shocks matter

    # Discrete events (concerts, games) hitting one region for a few hours.
    n_events = max(6, n_hours // 260)
    event_hours = rng.choice(n_hours, size=n_events, replace=False)
    event_region = rng.integers(0, len(REGIONS), size=n_events)
    event_mag = rng.uniform(0.9, 2.6, size=n_events)

    rows = []
    for r, (name, base, w_com, w_night, pool, area) in enumerate(REGIONS):
        shape = (
            base_shape
            + w_com * commute * commute_mult
            + w_night * night * night_mult
        )
        # Airport has extra flight-bank structure.
        if name == "Airport":
            shape = shape + 0.85 * np.exp(-0.5 * ((hod - 11.0) / 1.1) ** 2) \
                          + 0.95 * np.exp(-0.5 * ((hod - 20.0) / 1.3) ** 2)
        lam = base * shape * trend * annual * (1.0 + rain * (1.0 + 0.4 * w_com))

        ev = np.zeros(n_hours)
        for h, reg, mag in zip(event_hours, event_region, event_mag):
            if reg == r:
                span = np.arange(h, min(h + 3, n_hours))
                ev[span] += mag * np.exp(-0.8 * (span - h))
        lam = lam * (1.0 + ev)

        # Multiplicative noise (over-dispersion on top of Poisson draw).
        lam = lam * np.exp(rng.normal(0, 0.085, n_hours))

        rows.append(
            pd.DataFrame(
                dict(
                    hour=hours,
                    region=name,
                    region_id=r,
                    area_km2=area,
                    driver_pool=pool,
                    hod=hod,
                    dow=dow,
                    day=day,
                    is_weekend=is_weekend,
                    rain=rain,
                    event=ev,
                    latent_demand=lam,
                )
            )
        )
    return pd.concat(rows, ignore_index=True)


def eta_from_availability(avail: np.ndarray, area: np.ndarray,
                          gamma: float) -> np.ndarray:
    """PTv2 spatial-Poisson ETA law: ETA(a) = sqrt(pi / (gamma * a)).

    `a` is available-driver density (drivers per km^2). Floored at 1.6 min
    (physical minimum pickup time) and capped at 30 min.
    """
    density = np.maximum(avail, 1e-3) / area
    eta = np.sqrt(np.pi / (gamma * np.maximum(density, 1e-4)))
    return np.clip(eta, 1.6, 30.0)


def conversion(price, eta, p, beta=None):
    """PTv1-style conversion, log-price form so beta IS an elasticity.

    `beta` defaults to the engine's single scalar estimate; the data-generating
    process passes the heterogeneous true vector instead.
    """
    if beta is None:
        beta = p["beta_price"]
    rel = np.maximum(price, 1e-6) / p["ref_price"]
    c = p["alpha"] * rel ** (-np.asarray(beta)) * np.exp(-p["beta_eta"] * eta)
    return np.clip(c, 1e-4, 0.999)


def wgc_throughput(drivers: np.ndarray, eta: np.ndarray, p: dict) -> np.ndarray:
    """Wild-goose-chase capacity: max trips/hour a driver pool can deliver.

    From L = I + t*Q + T*Q with all drivers engaged:
        Q_max = L / (t + T)    (in hours)
    """
    t_h = p["avg_trip_min"] / 60.0
    T_h = eta / 60.0
    return drivers / (t_h + T_h)


def simulate(
    n_days: int = 180,
    policy: str = "ptv2",
    seed: int = 7,
    price_jitter: float = 0.0,
    demand: pd.DataFrame | None = None,
    params: dict | None = None,
    surge_cap: float = 3.0,
    surge_floor: float = 1.0,
    eta_target: float = 4.5,
    static_mult: float = 1.0,
    price_scale: float = 1.0,
    forecast_noise: float = 0.13,
    round_surge: float = 0.0,
    split_frac: float = 0.0,
    split_eta_target: float | None = None,
    split_price_scale: float | None = None,
    treatment_mask: np.ndarray | None = None,
    treatment_policy: str | None = None,
    treatment_eta_target: float | None = None,
    treatment_price_scale: float | None = None,
    couple_noise: bool = False,
    return_frame: bool = True,
) -> pd.DataFrame:
    """Run the marketplace forward hour by hour.

    policy:
      'flat'  - no surge, multiplier fixed at 1.0
      'ptv0'  - M/M/c utilisation-triggered surge
      'ptv1'  - price-response inversion to hit a conversion/availability target
      'ptv2'  - ETA-targeting surge using the spatial-Poisson law
      'ptv3'  - ptv2 plus a network-level budget constraint across regions
      'oracle'- grid search on realised throughput * price (upper bound)
    """
    p = dict(TRUE_PARAMS)
    if params:
        p.update(params)
    rng = np.random.default_rng(seed)
    # Poisson draws consume a variable number of uniforms per element, so once
    # two runs at the same seed diverge in price they also diverge in every
    # STRUCTURAL shock drawn afterwards - rain, events, the supply innovation,
    # the forecast error. That destroys common random numbers exactly when they
    # matter most: comparing a treated arm with its control. Pulling the
    # outcome draws from a separate stream keeps the structural path identical
    # across arms. Off by default so the offline benchmarks in analysis/ keep
    # reproducing the figures already published from them.
    out_rng = np.random.default_rng(seed + 1_000_003) if couple_noise else rng

    n_hours = n_days * 24
    if demand is None:
        demand = latent_demand(n_hours, rng)

    regions = [r[0] for r in REGIONS]
    n_r = len(regions)
    areas = np.array([r[5] for r in REGIONS])
    pools = np.array([r[4] for r in REGIONS])

    # Pivot latent demand into (hour x region) matrices for speed.
    piv = demand.pivot(index="hour", columns="region", values="latent_demand")
    piv = piv[regions].to_numpy()
    rain = demand.pivot(index="hour", columns="region", values="rain")[regions].to_numpy()
    event = demand.pivot(index="hour", columns="region", values="event")[regions].to_numpy()
    hod = demand.pivot(index="hour", columns="region", values="hod")[regions].to_numpy()[:, 0]
    dow = demand.pivot(index="hour", columns="region", values="dow")[regions].to_numpy()[:, 0]

    # Driver supply state: online hours by region, evolving with expected pay.
    online = pools.astype(float).copy()
    ewma_earn = np.full(n_r, 34.0)          # $/hr expectation
    target_earn = 34.0

    out = []
    t_h = p["avg_trip_min"] / 60.0
    beta_reg = np.asarray(p["beta_region"], dtype=float)[:n_r]
    peak_set = set(p["peak_hours"])

    for h in range(n_hours):
        lam = piv[h]
        is_peak = int(hod[h]) in peak_set and dow[h] < 5
        beta_true = beta_reg * (1.0 if is_peak else p["beta_offpeak_mult"])
        # --- supply response ----------------------------------------------
        # Two margins, matching the empirical literature:
        #   (1) EXTENSIVE: how many driver-hours come online in the city at
        #       all, with elasticity `supply_elasticity` w.r.t. expected
        #       earnings (Angrist/Caldwell/Hall estimate ~1.2).
        #   (2) SPATIAL: how those hours distribute across regions, via a
        #       softmax on region earnings. This is the channel that makes
        #       pricing a NETWORK problem -- surging one region pulls drivers
        #       out of its neighbours (Besbes, Castro & Lobel, Mgmt Sci).
        avail_profile = 0.62 + 0.45 * np.exp(-0.5 * ((hod[h] - 17.0) / 5.6) ** 2) \
                        + 0.22 * np.exp(-0.5 * ((hod[h] - 8.0) / 2.4) ** 2)
        if dow[h] >= 5:
            avail_profile *= 1.06
        city_earn = float(np.average(ewma_earn, weights=pools))
        wage_ratio = float(np.clip(city_earn / target_earn, 0.55, 1.9))
        total_online = pools.sum() * avail_profile * wage_ratio ** p["supply_elasticity"]

        rel = (ewma_earn - city_earn) / max(city_earn, 1e-6)
        share = pools * np.exp(p["reposition_kappa"] * np.clip(rel, -0.8, 0.8))
        share = share / share.sum()
        desired = total_online * share
        online = 0.55 * online + 0.45 * desired
        supply_shock = rng.normal(0, 0.05, n_r)   # exogenous supply shifter
        online = online * np.exp(supply_shock)

        # --- choose price -------------------------------------------------
        # Predicted "available" drivers if nothing is busy yet; the pricing
        # engine only observes forecasted demand + current online supply,
        # exactly as a production surge engine would.
        # The pricing engine only ever sees a FORECAST of demand. Its accuracy
        # is a parameter, so a better forecaster upstream can be made to pay
        # off downstream rather than being assumed to.
        lam_hat = lam * np.exp(rng.normal(0, forecast_noise, n_r))
        # The pricing engine acts on its BELIEF about elasticity, which need
        # not equal the truth. `engine_beta_peak` / `engine_beta_offpeak` let
        # a caller feed in estimates from the causal-inference benchmark and
        # measure what better estimates are worth.
        p_eng = p
        if p.get("engine_beta_peak") is not None:
            p_eng = dict(p)
            p_eng["beta_price"] = np.asarray(
                p["engine_beta_peak"] if is_peak else p["engine_beta_offpeak"],
                dtype=float)
        # Experiment assignment. `treatment_mask` is either one flag per hour
        # (a switchback / global time split) or an hour x region matrix (a
        # geo split). Treated cells are priced against a different service
        # target; everything else about the market is shared, which is what
        # makes interference bite.
        eta_vec = np.full(n_r, eta_target, dtype=float)
        assigned = np.zeros(n_r)
        if treatment_mask is not None:
            row = treatment_mask[h]
            assigned = (np.full(n_r, float(row)) if np.isscalar(row)
                        or np.ndim(row) == 0 else np.asarray(row, float))
            if treatment_eta_target is not None:
                eta_vec = np.where(assigned > 0, treatment_eta_target,
                                   eta_target)
        mult = _choose_multiplier(
            policy, lam_hat, online, areas, p_eng, surge_cap, surge_floor,
            eta_vec, static_mult
        )
        if (treatment_mask is not None and treatment_policy is not None
                and np.any(assigned > 0)):
            mult_t = _choose_multiplier(
                treatment_policy, lam_hat, online, areas, p_eng,
                surge_cap, surge_floor, eta_vec, static_mult)
            mult = np.where(assigned > 0, mult_t, mult)
        jitter = np.zeros(n_r)
        if price_jitter > 0:
            # Exogenous randomised price perturbation (the experiment arm):
            # a log-normal shock applied on top of whatever the engine chose,
            # independent of demand. This is the identifying variation.
            jitter = rng.normal(0, price_jitter, n_r)
            mult = mult * np.exp(jitter)
        mult_raw = np.clip(mult, surge_floor, surge_cap)
        if round_surge:
            # Displayed surge is quantised, as on real platforms. The jumps
            # create a regression-discontinuity in price at continuous levels
            # of underlying market tightness.
            mult = np.round(mult_raw / round_surge) * round_surge
            mult = np.clip(mult, surge_floor, surge_cap)
        else:
            mult = mult_raw
        price = p["ref_price"] * mult * price_scale
        if treatment_price_scale is not None:
            # A fare-level treatment. Unlike a service-target change this is
            # something EVERY pricing policy responds to, so the experiment
            # stage can test whichever policy won the previous stage.
            price = np.where(assigned > 0, price * treatment_price_scale, price)

        # --- rider-level (user-split) experiment ---------------------------
        # A fraction `split_frac` of REQUESTS in every region-hour is priced
        # by a treatment policy while the rest keeps the control price. Both
        # arms draw on the SAME driver pool, which is exactly the condition
        # under which user-level randomisation breaks in a marketplace.
        price_t = None
        if split_frac > 0 and split_price_scale is not None:
            price_t = price * split_price_scale
        elif split_frac > 0 and split_eta_target is not None:
            mult_t = _choose_multiplier(
                policy, lam_hat, online, areas, p_eng, surge_cap, surge_floor,
                split_eta_target, static_mult)
            mult_t = np.clip(mult_t, surge_floor, surge_cap)
            price_t = p["ref_price"] * mult_t * price_scale

        # --- market clearing (fixed point on ETA / busy drivers) ----------
        busy = np.zeros(n_r)
        for _ in range(14):
            avail = np.maximum(online - busy, 0.05)
            eta = eta_from_availability(avail, areas, p["gamma_eta"])
            conv = conversion(price, eta, p, beta_true)
            req = lam                                  # requests arriving
            if price_t is None:
                want = req * conv                      # would-be rides
            else:
                conv_t = conversion(price_t, eta, p, beta_true)
                want = req * ((1 - split_frac) * conv
                              + split_frac * conv_t)
            cap = wgc_throughput(online, eta, p)       # WGC capacity ceiling
            served = np.minimum(want, cap)
            new_busy = served * (t_h + eta / 60.0)
            busy = 0.5 * busy + 0.5 * np.minimum(new_busy, online * 0.995)

        avail = np.maximum(online - busy, 0.05)
        eta = eta_from_availability(avail, areas, p["gamma_eta"])
        conv = conversion(price, eta, p, beta_true)
        if price_t is None:
            want = lam * conv
            want_c, want_t = want, np.zeros(n_r)
        else:
            conv_t = conversion(price_t, eta, p, beta_true)
            want_c = lam * (1 - split_frac) * conv
            want_t = lam * split_frac * conv_t
            want = want_c + want_t
        cap = wgc_throughput(online, eta, p)
        rides = np.minimum(want, cap)
        ration = np.where(want > 1e-9, rides / np.maximum(want, 1e-9), 0.0)
        rides_c = out_rng.poisson(np.maximum(want_c * ration, 0)).astype(float)
        rides_t = out_rng.poisson(np.maximum(want_t * ration, 0)).astype(float)
        rides = out_rng.poisson(np.maximum(rides, 0)).astype(float)   # arrival noise
        if price_t is not None:
            rides = rides_c + rides_t

        unmet = np.maximum(want - cap, 0.0)
        # Unavailability = share of requests that never see a driver.
        unavailability = np.where(lam > 0, unmet / np.maximum(lam, 1e-6), 0.0)

        gross_bookings = rides * price
        utilization = np.clip(busy / np.maximum(online, 1e-6), 0, 1)
        driver_earn = np.where(
            online > 0, gross_bookings * 0.86 / np.maximum(online, 1e-6), 0.0
        )
        ewma_earn = 0.75 * ewma_earn + 0.25 * driver_earn

        # Money-metric rider surplus.
        #   CS = integral of the demand curve from p up to a finite choke
        #        price (bounded WTP), minus the money value of waiting.
        # The waiting price is the model-implied marginal rate of
        # substitution between ETA and fare: (beta_eta / beta_price) * price.
        b = beta_true
        p_choke = p["ref_price"] * p["choke_mult"]
        q_scale = lam * p["alpha"] * np.exp(-p["beta_eta"] * eta) \
                  * p["ref_price"] ** b
        integral = (np.maximum(price, 1e-6) ** (1 - b)
                    - p_choke ** (1 - b)) / (b - 1.0)
        integral = np.maximum(integral, 0.0)
        realised = np.where(want > 1e-9, rides / np.maximum(want, 1e-9), 0.0)
        vot = (p["beta_eta"] / b) * price                   # $ per ETA minute
        surplus = q_scale * integral * realised - vot * eta * rides

        if return_frame:
            out.append(
                np.column_stack(
                    [
                        np.full(n_r, h),
                        np.arange(n_r),
                        lam,
                        mult,
                        price,
                        eta,
                        conv,
                        rides,
                        gross_bookings,
                        online,
                        avail,
                        utilization,
                        unavailability,
                        cap,
                        driver_earn,
                        surplus,
                        rain[h],
                        event[h],
                        beta_true,
                        supply_shock,
                        jitter,
                        mult_raw,
                        lam_hat,
                        np.full(n_r, 1.0 if is_peak else 0.0),
                        rides_c,
                        rides_t,
                        assigned,
                        lam * (1 - split_frac) if price_t is not None else lam,
                        lam * split_frac if price_t is not None else np.zeros(n_r),
                    ]
                )
            )

    cols = [
        "hour", "region_id", "latent_demand", "multiplier", "price", "eta",
        "conversion", "rides", "gross_bookings", "online_drivers",
        "available_drivers", "utilization", "unavailability", "capacity",
        "driver_earnings_hr", "rider_surplus", "rain", "event",
        "beta_true", "supply_shock", "price_jitter", "multiplier_raw",
        "demand_forecast", "is_peak",
        "rides_ctrl", "rides_treat", "assigned",
        "req_ctrl", "req_treat",
    ]
    df = pd.DataFrame(np.vstack(out), columns=cols)
    df["region"] = df["region_id"].map({i: r for i, r in enumerate(regions)})
    df["hod"] = (df["hour"] % 24).astype(int)
    df["dow"] = ((df["hour"] // 24) % 7).astype(int)
    df["day"] = (df["hour"] // 24).astype(int)
    df["is_weekend"] = (df["dow"] >= 5).astype(int)
    return df


def _choose_multiplier(policy, lam_hat, online, areas, p, cap, floor,
                       eta_target, static_mult=1.0):
    """Surge policies, mirroring the PTv0 -> PTv3 progression."""
    n_r = len(online)
    if policy == "flat":
        return np.ones(n_r)

    if policy == "static":
        # Best single price level, held constant across regions and hours.
        # Banerjee, Riquelme & Johari (2015) prove a well-chosen static price
        # weakly dominates any dynamic policy in a stationary queueing model;
        # this arm is what makes that comparison honest.
        return np.full(n_r, static_mult)

    t_h = p["avg_trip_min"] / 60.0

    if policy == "ptv0":
        # M/M/c style: surge on projected utilisation only. No price response
        # model, so it over/under-shoots.
        eta0 = eta_from_availability(online, areas, p["gamma_eta"])
        proj_busy = lam_hat * p["alpha"] * (t_h + eta0 / 60.0)
        util = np.clip(proj_busy / np.maximum(online, 1e-6), 0, 3.0)
        return np.clip(1.0 + 1.5 * np.maximum(util - 0.72, 0), floor, cap)

    if policy == "ptv1":
        # Invert the conversion curve to hold utilisation at a target.
        eta0 = eta_from_availability(online, areas, p["gamma_eta"])
        target_rides = 0.80 * online / (t_h + eta0 / 60.0)
        need_conv = np.clip(target_rides / np.maximum(lam_hat, 1e-6), 1e-3, 0.999)
        base_conv = conversion(np.full(n_r, p["ref_price"]), eta0, p)
        ratio = np.clip(base_conv / need_conv, 1.0, 50.0)
        return np.clip(ratio ** (1.0 / p["beta_price"]), floor, cap)

    if policy == "ptv2":
        # Target an ETA. Solve for the availability that yields eta_target,
        # then price so that demand leaves that many drivers free.
        target_density = np.pi / (p["gamma_eta"] * eta_target ** 2)
        target_avail = target_density * areas
        allowed_busy = np.maximum(online - target_avail, 0.02 * online)
        target_rides = allowed_busy / (t_h + eta_target / 60.0)
        need_conv = np.clip(target_rides / np.maximum(lam_hat, 1e-6), 1e-3, 0.999)
        base_conv = conversion(np.full(n_r, p["ref_price"]),
                               np.full(n_r, eta_target), p)
        ratio = np.clip(base_conv / need_conv, 1.0, 50.0)
        return np.clip(ratio ** (1.0 / p["beta_price"]), floor, cap)

    if policy == "ptv3":
        # NETWORK-CONSTRAINED optimisation (PTv3).
        #
        # PTv2 forces the SAME ETA target on every region. With one shared
        # driver pool that is provably wasteful: holding a 4.5-minute ETA
        # over a 26 km^2 suburb costs many more idle driver-hours than
        # holding it over a 7 km^2 downtown, because ETA ~ sqrt(area/drivers).
        #
        # PTv3 spends the SAME total coverage budget as PTv2 -- sum_r a*_r at
        # the uniform target -- but allocates it greedily to equalise the
        # marginal requests retained per idle driver-hour:
        #
        #     maximise  sum_r lambda_r * exp(-beta_eta * ETA_r(a_r))
        #     s.t.      sum_r a_r = B,   a_r <= 0.95 * online_r
        #
        # Region ETA targets then fall out of the allocation, and each region
        # is priced to clear the throughput its allocation supports. Prices
        # therefore carry a shadow price on the shared pool rather than six
        # independent local scarcity signals.
        uniform_avail = (np.pi / (p["gamma_eta"] * eta_target ** 2)) * areas
        budget = float(uniform_avail.sum())
        room = 0.95 * online
        budget = min(budget, float(room.sum()) * 0.98)

        n_chunks = 24
        step = budget / n_chunks
        a = np.full(n_r, 1e-3)
        for _ in range(n_chunks):
            cur = lam_hat * np.exp(
                -p["beta_eta"] * eta_from_availability(a, areas, p["gamma_eta"]))
            nxt = lam_hat * np.exp(
                -p["beta_eta"] * eta_from_availability(a + step, areas,
                                                       p["gamma_eta"]))
            gain = np.where(a + step <= room, nxt - cur, -np.inf)
            if not np.isfinite(gain).any():
                break
            a[int(np.argmax(gain))] += step

        eta_r = eta_from_availability(a, areas, p["gamma_eta"])
        allowed_busy = np.maximum(online - a, 0.02 * online)
        target_rides = allowed_busy / (t_h + eta_r / 60.0)
        need_conv = np.clip(target_rides / np.maximum(lam_hat, 1e-6), 1e-3, 0.999)
        base_conv = conversion(np.full(n_r, p["ref_price"]), eta_r, p)
        ratio = np.clip(base_conv / need_conv, 1.0, 50.0)
        return np.clip(ratio ** (1.0 / p["beta_price"]), floor, cap)

    raise ValueError(f"unknown policy {policy}")


if __name__ == "__main__":
    df = simulate(n_days=20, policy="ptv2", seed=1)
    print(df.groupby("region")[
        ["rides", "multiplier", "eta", "utilization", "unavailability",
         "conversion", "driver_earnings_hr"]
    ].mean().round(3))
    print("\ntotal rides", df.rides.sum())
