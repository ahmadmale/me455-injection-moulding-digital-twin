#!/usr/bin/env python3
"""
ME455 - Simplified Physics-Based Digital Twin for Injection Molding
tools/validate.py

Recomputes the reference cases in tools/reference_*.json with the same
equations the browser model uses, prints the result, and checks it against
the stored expected values.

    python3 tools/validate.py          # run the reference cases (a disc lid and a cup)
    python3 tools/validate.py --write  # regenerate the expected values

No third-party packages are needed: standard library only.
"""
import json, math, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MATS = json.load(open(os.path.join(ROOT, "data", "materials.json")))["materials"]
REFS = [os.path.join(ROOT, "tools", f) for f in ("reference_case.json", "reference_cup.json")]


# ---- models (mirror of js/physics.js) --------------------------------
def consistency(mat, T):
    return mat["m0"] * math.exp(-mat["a"] * (T - mat["T0"]))


def frozen_layer(mat, t_fill, Cf):
    return Cf * math.sqrt(mat["alpha"] * max(t_fill, 0.0))


def cavity(geo):
    if geo["type"] == "disc":
        R, h = geo["R"], geo["h"]
        return math.pi * R * R * h, math.pi * R * R, R
    if geo["type"] == "cup":
        R, H, h = geo["R"], geo["H"], geo["h"]
        return (math.pi * R * R + 2 * math.pi * R * H) * h, math.pi * R * R, R + H
    L, W, h = geo["L"], geo["W"], geo["h"]
    return L * W * h, L * W, L


def filling(mat, geo, T_melt, t_fill, Cf):
    V, A_proj, Lflow = cavity(geo)
    Q = V / max(t_fill, 1e-6)
    m = consistency(mat, T_melt)
    n = mat["n"]
    s_f = frozen_layer(mat, t_fill, Cf)
    h = max(geo["h"] - 2 * s_f, 0.3 * geo["h"])

    if geo["type"] == "disc":
        R = geo["R"]
        K = (2 * n + 1) * Q / (n * math.pi * h * h)
        gdot = K / R
        p_gate = (2 * m / h) * K ** n * R ** (1 - n) / (1 - n)
        F = ((1 - n) / (3 - n)) * math.pi * R * R * p_gate
    elif geo["type"] == "cup":                      # base (disc) and wall (strip) in series
        R, H = geo["R"], geo["H"]
        K = (2 * n + 1) * Q / (n * math.pi * h * h)
        gdot = K / R
        base = (2 * m / h) * K ** n * R ** (1 - n) / (1 - n)
        wall = (2 * H / h) * m * gdot ** n
        p_gate = base + wall
        F = math.pi * R * R * (wall + ((1 - n) / (3 - n)) * base)
    else:
        W, L = geo["W"], geo["L"]
        gdot = (2 * (2 * n + 1) / n) * Q / (W * h * h)
        tau = m * gdot ** n
        p_gate = (2 * L / h) * tau
        F = 0.5 * p_gate * A_proj

    return dict(Q=Q, m=m, gammadot_w=gdot, eta=m * gdot ** (n - 1),
                p_gate=p_gate, F_clamp=F, V=V, A_proj=A_proj,
                s_f=s_f, h_eff=h)


def cooling_time(mat, h, T_melt, T_mould, T_eject):
    num = (8 / math.pi ** 2) * (T_melt - T_mould)
    den = T_eject - T_mould
    if den <= 0 or num <= den:
        return float("nan")
    return (h * h / (math.pi ** 2 * mat["alpha"])) * math.log(num / den)


def specific_volume(mat, T):
    if T < mat["T_t"]:
        return mat["v25"] + mat["beta_s"] * (T - 25)
    return (mat["v25"] + mat["beta_s"] * (mat["T_t"] - 25) + mat["dv_t"]
            + mat["beta_m"] * (T - mat["T_t"]))


def shrinkage(mat, p_hold):
    v_nf = specific_volume(mat, mat["T_nf"])
    v_25 = specific_volume(mat, 25)
    S_v = max(0.0, (v_nf - v_25) / v_nf - mat["kappa"] * p_hold)
    return S_v, S_v / 3


def residual(mat, h, T_nf, T_mould):
    k = mat["E"] * mat["alpha_L"] * (T_nf - T_mould)
    return -2 / 3 * k, 1 / 3 * k


def solve(case):
    mat = dict(MATS[case["material"]], **case.get("material_override", {}))
    geo = case["geometry"]
    f = filling(mat, geo, case["T_melt"], case["t_fill"], case.get("Cf", 1.0))
    T_eject = case.get("T_eject", mat["T_eject"])
    t_cool = cooling_time(mat, geo["h"], case["T_melt"], case["T_mould"], T_eject)
    V_shot = f["V"] * case["n_cav"]
    t_rec = V_shot / (case.get("plast_cm3_s", 30) * 1e-6)         # screw recovery
    t_set = max(t_cool, case["t_pack"] + t_rec)                   # both run inside the cooling time
    t_cycle = case["t_close"] + case["t_fill"] + t_set + case["t_eject"]
    F_fill = case["n_cav"] * f["F_clamp"]
    F_hold = case["n_cav"] * case["p_hold"] * f["A_proj"]
    S_v, S_l = shrinkage(mat, case["p_hold"])
    surf, core = residual(mat, geo["h"], mat["T_nf"], case["T_mould"])
    return {
        "Q_cm3_s":        f["Q"] * 1e6,
        "m_Pa_sn":        f["m"],
        "s_f_mm":         f["s_f"] * 1e3,
        "h_eff_mm":       f["h_eff"] * 1e3,
        "gammadot_w_1_s": f["gammadot_w"],
        "eta_Pa_s":       f["eta"],
        "p_gate_MPa":     f["p_gate"] / 1e6,
        "F_fill_t":       F_fill / 9810,
        "F_hold_t":       F_hold / 9810,
        "F_clamp_t":      max(F_fill, F_hold) / 9810,
        "t_cool_s":       t_cool,
        "t_recovery_s":   t_rec,
        "t_cycle_s":      t_cycle,
        "parts_per_h":    3600 * case["n_cav"] / t_cycle,
        "V_shot_cm3":     f["V"] * case["n_cav"] * 1e6,
        "S_l_pct":        S_l * 100,
        "sigma_surf_MPa": surf / 1e6,
        "sigma_core_MPa": core / 1e6,
    }


# ---- the course's own solved exercises --------------------------------
def course():
    """ME455 lecture answers that these equations have to give."""
    box = solve(dict(material="PP", material_override={"alpha": 1.0e-7}, geometry=dict(type="strip", L=0.18, W=0.12, h=0.0024),
                     T_melt=230, T_mould=30, T_eject=90, t_fill=1.0, p_hold=30e6, t_pack=2.0, plast_cm3_s=60,
                     t_close=1.5, t_eject=1.5, n_cav=2))
    disc = solve(dict(material="PP", material_override={"m0": 4300.0, "a": 0.0}, geometry=dict(type="disc", R=0.15, h=0.0015),
                      T_melt=230, T_mould=30, t_fill=1.5, p_hold=0.0, t_pack=0.0, t_close=1.0, t_eject=1.0, n_cav=1, Cf=0.0))
    rows = [("Ch.6  storage-box lid, cooling time (s)", box["t_cool_s"], 5.8, 0.05),
            ("Ch.6  storage-box lid, cycle time (s)", box["t_cycle_s"], 9.8, 0.05),
            ("Ch.6  storage-box lid, output (lids/h)", box["parts_per_h"], 735, 3),
            ("Ch.6  storage-box lid, clamp force (t)", box["F_clamp_t"], 132, 0.5),
            ("Ch.6b centre-gated PP lid, gate pressure (MPa)", disc["p_gate_MPa"], 12.3, 0.05),
            ("Ch.6b centre-gated PP lid, clamp force, filling (t)", disc["F_fill_t"], 21, 0.5)]
    print("\nSolved exercises from the ME455 lectures\n")
    ok = True
    for name, v, want, tol in rows:
        good = abs(v - want) <= tol
        ok &= good
        print("  %-52s %9.2f   lecture %7.1f   %s" % (name, v, want, "ok" if good else "MISMATCH"))
    return ok


# ---- runner -----------------------------------------------------------
def run(REF):
    ref = json.load(open(REF))
    out = solve(ref["case"])

    print(f"\nME455 digital twin - reference case: {ref['case']['title']}\n")
    for k, v in ref["case"].items():
        if k != "title":
            print(f"  {k:<12} {v}")
    print("\n  %-18s %14s %14s   %s" % ("quantity", "computed", "expected", ""))
    print("  " + "-" * 62)

    ok = True
    for k, v in out.items():
        exp = ref["expected"].get(k)
        if exp is None:
            mark = "(new)"
        else:
            good = abs(v - exp) <= max(1e-9, abs(exp) * 1e-6)
            mark = "ok" if good else "MISMATCH"
            ok &= good
        print("  %-18s %14.4f %14s   %s" % (k, v, f"{exp:.4f}" if exp is not None else "-", mark))

    if "--write" in sys.argv:
        ref["expected"] = out
        json.dump(ref, open(REF, "w"), indent=2)
        print("\n  expected values rewritten to", os.path.relpath(REF, ROOT))
        return 0

    print("\n  RESULT:", "all values reproduce the stored reference." if ok
          else "one or more values differ from the stored reference.")
    return 0 if ok else 1


if __name__ == "__main__":
    bad = max([run(f) for f in REFS])
    sys.exit(max(bad, 0 if course() else 1))
