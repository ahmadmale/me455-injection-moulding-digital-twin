# Simplified Physics-Based Digital Twin for Injection Molding

**ME455 — Manufacturing of Polymeric Structures · METU · Fall 2026–2027**
**Project 2.4 · Group 1**

| Group member | Student ID |
|---|---|
| Ahmed Emad Malek | 2326841 |
| Hasan Mücahit Akdoğan | 2518454 |

### ▶ [Open the live factory](https://claude.ai/artifact/5eEaRBLH3WAi2AQwEz54Dw)

Nothing to install. It can take up to half a minute to appear. Click **Walk in**, then press **T** for the
mould trial (1.5 mm against 3.0 mm) or **M** for the menu. To run it from this repository instead, see section 1.

An interactive educational dashboard for the injection-moulding cycle. It walks through
**filling → packing → cooling → ejection**, computes the process variables at each stage from
simplified engineering models, and lets the user change the processing parameters and watch the
predicted response through virtual sensors, live graphs and a schematic process animation.

---

## 1. Running it

There is **no build step and no package to install**, but the pages have to be served over HTTP:
double-clicking `index.html` does not work, because browsers do not load modules and data from the
file system. From this folder:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

**Software dependencies**

| Component | Requirement |
|---|---|
| Dashboard | Any browser with ES modules and `<canvas>` (Chrome / Edge / Firefox / Safari, 2021+). `index.html` also needs WebGL 2. Three.js r160 is bundled in `vendor/`, so nothing is loaded from the internet. |
| Local server | Python 3.8+ (`http.server`), or any static file server |
| Validator | Python 3.8+, standard library only |

---

## 2. What the model calculates

Everything below is computed in `js/physics.js`. The same equations are implemented independently
in `tools/validate.py`, and the two agree to one part in 10⁶ on both reference cases.

### Melt rheology (Ch. 3)

```math
\eta=m(T)\,\dot\gamma^{\,n-1},\qquad m(T)=m_0\,e^{-a\,(T-T_0)}
```

`m₀, n, a, T₀` are the course Table 3.1 power-law constants (PP, PS, PE-HD, PE-LD, PVC).

### Filling (Ch. 6b)

Film-gated strip (rectangular plate, width `W`, flow length `L`):

```math
\begin{aligned}
\dot\gamma_w&=\frac{2(2n+1)}{n}\,\frac{Q}{W h^2} \\[4pt]
p_{\text{gate}}&=\Delta p=\frac{2L}{h}\,m\,\dot\gamma_w^{\,n} \\[4pt]
F_{\text{fill}}&=\tfrac12\,p_{\text{gate}}\,A_{\text{proj}}
\end{aligned}
```

Centre-gated disc (radius `R`):

```math
\begin{aligned}
\dot\gamma_w(r)&=\frac{2n+1}{n}\,\frac{Q}{\pi r h^2} \\[4pt]
p_{\text{gate}}&=\frac{2m}{h}\left[\frac{(2n+1)\,Q}{n\pi h^2}\right]^{n}\frac{R^{1-n}}{1-n} \\[4pt]
F_{\text{fill}}&=\frac{1-n}{3-n}\,\pi R^2\,p_{\text{gate}}
\end{aligned}
```

Centre-gated cup (radius `R`, height `H`): the base is a disc, and the wall, unrolled, is a strip of
width `2πR` and length `H` that fills after it:

```math
\begin{aligned}
p_{\text{gate}}&=\Delta p_{\text{base}}+\Delta p_{\text{wall}} \\[4pt]
F_{\text{fill}}&=\pi R^2\left[\Delta p_{\text{wall}}+\frac{1-n}{3-n}\,\Delta p_{\text{base}}\right]
\end{aligned}
```

While the cavity fills, the disc needs `p ∝ (share of the volume)^((1−n)/2)`, because the front radius
grows with the square root of the volume. The plotted filling curve and the length of a short shot
use this; the peak values above do not depend on it.

**Frozen-layer correction.** Pure isothermal theory under-predicts the filling pressure because it
ignores the skin that solidifies while the cavity fills. The model narrows the flow channel to

```math
h_{\text{eff}}=h-2\,s_f,\qquad s_f=C_f\sqrt{\alpha\,t_{\text{fill}}}
```

`C_f` is adjustable in the interface. Setting `C_f = 0` recovers the plain isothermal course result,
which makes the size of the correction visible rather than hidden.

### Cooling (Ch. 6)

One-dimensional slab, **full wall thickness** `h` — the convention used in the course:

```math
\begin{aligned}
t_{\text{cool}}&=\frac{h^2}{\pi^2\alpha}\,\ln\!\left[\frac{8}{\pi^2}\,\frac{T_M-T_W}{T_D-T_W}\right] \\[4pt]
\bar T(t)&=T_W+(T_M-T_W)\sum_{k=1,3,5\ldots}\frac{8}{k^2\pi^2}\;e^{-k^2\pi^2\alpha t/h^2}
\end{aligned}
```

### Cycle and output

```math
\begin{aligned}
t_{\text{cycle}}&=t_{\text{close}}+t_{\text{fill}}+\max\!\left(t_{\text{cool}},\;t_{\text{hold}}+t_{\text{screw}}\right)+t_{\text{eject}} \\[4pt]
t_{\text{screw}}&=\frac{V_{\text{shot}}}{\dot V_{\text{screw}}} \\[4pt]
\text{parts/h}&=\frac{3600\,n_{\text{cav}}}{t_{\text{cycle}}}
\end{aligned}
```

Cooling is counted from the end of filling. Holding and screw recovery run inside it and only set the
cycle when together they take longer; the pages say which of the two it is. The plasticating rate
(30 cm³/s by default) is an assumed machine value that can be changed.

### Clamp force (Ch. 6 and 6b)

The mould has to stay shut against the mean cavity pressure on **all** cavities, both at the end of
filling and during holding. The larger one is reported:

```math
F_{\text{clamp}}=n_{\text{cav}}\,\max\!\left(F_{\text{fill}},\;p_{\text{hold}}\,A_{\text{proj}}\right)
```

`F_fill` is the strip, disc or cup result above. During holding the mean cavity pressure is taken as the
holding pressure, without a loss along the part.

### Shrinkage (Ch. 6c, simplified PvT)

Specific volume is a linearised two-branch curve (solid below the transition temperature, melt
above it) with a constant isothermal compressibility `κ`. `v(T_nf)` is taken on the melt side, so for
PP and PE it includes the step where the crystals form:

```math
\begin{aligned}
S_v&=\frac{v(T_{\text{nf}})-v(25\,^\circ\mathrm C)}{v(T_{\text{nf}})}-\kappa\,p_{\text{hold}} \\[4pt]
S_l&\approx\tfrac13\,S_v
\end{aligned}
```

This reproduces the two trends that matter — more holding pressure gives less shrinkage, a higher
no-flow temperature gives more — without fitting a full Tait equation. For PP it gives about 2 to 3 %,
inside the 1 to 3 % the course quotes for semicrystalline plastics; for PS about 0.2 to 0.4 %, at or
below the low end of the 0.4 to 0.8 % quoted for amorphous ones.

### Frozen-in residual stress (Ch. 6c)

```math
\sigma(z)=E\,\alpha_L\,\Delta T\left(\frac13-\frac{z^2}{s^2}\right),\qquad s=\frac h2
```

Surface compression is exactly twice the core tension, which the plot shows directly.

---

## 3. Calculated vs schematic

The brief asks for this distinction to be explicit, so it is marked on screen:

| | |
|---|---|
| **Calculated** (green badge) | filling pressure, shear rate, viscosity, clamp force, cooling time, cycle time, output, shot volume, shrinkage, residual stress, mean part temperature, pressure profile along the flow path, and the **levels and phase durations** of the cavity-pressure trace |
| **Schematic** (grey badge) | the mould cross-section drawing, the melt-front arrows, and the **shape** of the packing-pressure decay between the computed levels |

---

## 4. Assumptions

1. Isothermal power-law flow in a thin channel; inertia, elasticity and gravity neglected.
2. Thermal effects during filling enter only through the effective thickness `h_eff`.
3. Cooling is one-dimensional through the wall, with constant `α` and a constant mould-wall temperature.
4. The part is full at the moment of switchover; no runner system is modelled.
5. Shrinkage uses a linearised specific-volume curve with constant compressibility, not a Tait fit.
6. Residual stress assumes a fully constrained parabolic temperature profile and purely elastic response.
7. Material properties are representative values for the polymer class, not measured data for a specific grade.

### What the assumptions do to the results

The two cases of the presentation (PP strip 120 × 60 mm, 2 cavities, 230 °C melt, 30 °C mould, 1.0 s fill,
35 MPa hold, 3 s packing; A = 1.5 mm wall, B = 3.0 mm wall), solved again with one assumption changed at a time:

| Assumption | Changed to | Effect |
|---|---|---|
| Frozen skin, `C_f = 1` | no skin, `C_f = 0` | filling pressure falls from 32.2 to 13.1 MPa in A and from 7.5 to 5.0 MPa in B |
| Mould wall stays at 30 °C | 40 °C | cooling rises from 2.52 to 2.85 s in A and from 10.07 to 11.40 s in B; B makes 500 parts/h instead of 551, A is unchanged because holding and the screw set its cycle |
| Mean cavity pressure in holding = 35 MPa | 25 MPa, as if pressure were lost along the part | clamp force falls from 51.4 to 36.7 t, linear shrinkage rises from 2.43 to 2.60 % |

In all three checks the thin wall still needs more filling pressure and still makes more parts per hour, so the
comparison does not depend on them. Each row can be repeated on `dashboard.html`: the skin coefficient is under
**Model options**, the mould temperature and holding pressure are in the settings.

## 5. Limitations

- The filling pressure is the least certain result. With `C_f = 0` it is the plain isothermal value, which
  is on the low side; with the skin it is an estimate that depends on the assumed `C_f`.
- No weld lines, air traps, sink marks, warpage direction, fibre orientation or mould deflection.
- The cup is treated as straight-sided; its draft, rim and the cap's thread are not in the flow calculation.
- The gear is calculated as a plain disc with the thickness of its web. Teeth, hub and rim are drawn only.
- One material at a time, no hot runner and no sequential valve gating.
- Shrinkage is a trend indicator, not a dimensional prediction — do not size a tool from it.
- It is a teaching and process-monitoring aid, not a substitute for a 3-D filling simulation.

---

## 6. Reproducing the reference example

The first stored case is a **PP centre-gated disc lid, R = 60 mm, h = 2 mm, 2 cavities**, moulded at
230 °C melt / 30 °C mould, 1.0 s fill, 35 MPa hold, 3 s packing.

```bash
python3 tools/validate.py
```

Expected output:

```
  quantity                 computed       expected   
  --------------------------------------------------------------
  Q_cm3_s                   22.6195        22.6195   ok
  m_Pa_sn                 6651.9033      6651.9033   ok
  s_f_mm                     0.3000         0.3000   ok
  h_eff_mm                   1.4000         1.4000   ok
  gammadot_w_1_s           283.5661       283.5661   ok
  eta_Pa_s                 200.5858       200.5858   ok
  p_gate_MPa                 7.8635         7.8635   ok
  F_fill_t                   4.2906         4.2906   ok
  F_hold_t                  80.7015        80.7015   ok
  F_clamp_t                 80.7015        80.7015   ok
  t_cool_s                   4.4759         4.4759   ok
  t_recovery_s               1.5080         1.5080   ok
  t_cycle_s                  7.5080         7.5080   ok
  parts_per_h              958.9816       958.9816   ok
  V_shot_cm3                45.2389        45.2389   ok
  S_l_pct                    2.4345         2.4345   ok
  sigma_surf_MPa           -13.5000       -13.5000   ok
  sigma_core_MPa             6.7500         6.7500   ok

  RESULT: all values reproduce the stored reference.
```

To see the same case in the dashboard, select **PP**, cavity type **Centre-gated disc**, R = 60 mm,
h = 2.0 mm, 2 cavities, melt 230 °C, mould 30 °C, fill 1.0 s, hold 35 MPa, packing 3.0 s. The tiles
show 7.9 MPa peak filling pressure, 80.7 t clamp force, 4.48 s cooling and 959 parts/h.

The script then checks a second case the same way: a **PP drinking cup, R = 33 mm, H = 90 mm,
h = 1.4 mm** (`tools/reference_cup.json`): 39.0 MPa, 31.4 t and 2.18 s of cooling.
Here holding plus screw recovery take 3.06 s, so the screw sets the cycle and not the cooling.

Last, it solves two exercises from the ME455 lectures and compares with the lecture answers:

```
Solved exercises from the ME455 lectures

  Ch.6  storage-box lid, cooling time (s)                   5.80   lecture     5.8   ok
  Ch.6  storage-box lid, cycle time (s)                     9.80   lecture     9.8   ok
  Ch.6  storage-box lid, output (lids/h)                  734.63   lecture   735.0   ok
  Ch.6  storage-box lid, clamp force (t)                  132.11   lecture   132.0   ok
  Ch.6b centre-gated PP lid, gate pressure (MPa)           12.25   lecture    12.3   ok
  Ch.6b centre-gated PP lid, clamp force, filling (t)      20.89   lecture    21.0   ok
```

`python3 tools/validate.py --write` regenerates the stored expected values after a model change.

---

## 7. Repository layout

```
index.html              the factory you walk into (first person, Three.js)
js/game.js              walking, the control panel, guard interlock, inspecting, running the cycle
js/machine.js           the machine's geometry in metres, and pose(), which moves it
js/catalog.js           the six products: size, material, settings and how each mould works
js/product.js           the moulded part: a closed solid, its mould layout and what its cut face shows
js/revolve.js           the round parts (cup, thermos cap, gear) and the steel that shapes them
js/cut.js               cutting solids open and drawing the cut faces
js/skin.js              projects the painted elevations back onto that geometry
js/world.js             the hall, floor reflections, props and the line of machines
js/pellets.js           the plastic: box, hose, hopper level, emptying, refilling and purging
js/people.js            the crew: walking, working, giving way (loads after the page is ready)
assets/world/           painted surfaces for the hall and the machine (see §9)
assets/people/          six workers and their recorded movements (see §9)
css/game.css            styling of the factory page
vendor/three/           Three.js r160 (MIT)
dashboard.html          the earlier photographic stage + charts page
css/style.css           styling
js/physics.js           all engineering models (pure functions)
js/equations.js         the equations, typeset once with MathJax and stored as drawings
js/controls.js          the touchscreen, push buttons, signal tower and the two posts
js/charts.js            dependency-free canvas plotting
js/photostage.js        photographic stage - plate cross-fading and live overlays
js/scene3d.js           tiny dependency-free 3-D engine (no WebGL, no libraries)
js/animation.js         the 3-D machine model built on scene3d.js
js/app.js               UI wiring, presets, case comparison, stage switching
assets/stage-*.jpg      the four machine plates (see §9)
assets/hall.jpg         factory backdrop for the 3-D view
data/materials.json     power-law, thermal, PvT and mechanical data + sources
tools/validate.py       recomputes the reference case and checks it
tools/reference_case.json   the stored disc case and expected values
tools/reference_cup.json    the stored cup case and expected values
```

### Walking the floor

`index.html` puts you on the factory floor in first person. Moving the mouse looks round, the arrow keys
or **W A S D** walk in all four directions, **Shift** runs,
**E** or a click uses whatever you are looking at. On a phone the left thumb walks and the right
thumb looks.

- **Choose the product.** On the control panel (or by clicking a mould in the rack) pick one of six:
  rectangular lid, round lid, phone case, drinking cup, thermos cap or gear wheel. The crane takes
  the old mould out, puts it in the rack and fits the new one; **Skip** goes straight to the end.
  The material, wall, temperatures and times for that product are loaded and can then be changed.
  One sample of each product is kept on the bench.

  | Product | Calculated as | How it leaves the mould |
  |---|---|---|
  | Rectangular lid, phone case | film-gated strip | ejector pins |
  | Round lid | centre-gated disc | ejector pins |
  | Drinking cup | base disc + unrolled wall | stripper ring round the rim, air valve in the base |
  | Thermos cap | base disc + unrolled wall | cores turned out of the thread by a rack and gears |
  | Gear wheel | disc of the web's thickness | ejector pins on the web |

- **The pellets change too.** After the mould, the plastic is changed: the machine opens, the old pellets run
  out of the hopper, a box of the new ones is brought and sucked up, and the screw pushes the old melt out of
  the barrel. Gear wheel (PP to PE-HD) shows it best. If the plastic and colour are the same, the pellets stay.
  To change only the plastic, click the pellet box and choose PP, PS, PE-HD, PE-LD or PVC on the touchscreen;
  the model then calculates with that material's data and typical temperatures. The change itself is an
  animation: its duration is not calculated and is not part of the cycle time.
- **Press the real buttons.** Everything can be worked from inside the hall; the on-screen menu is only a
  shortcut. The control panel beside the yellow door has a touchscreen (RUN, PRODUCT, SET, CHARTS, MODEL, MOULD TRIAL)
  and START, STOP, GUARD DOOR, an AUTO/HAND switch and an emergency stop that has to be released before
  the machine runs again. The service post in front has START, STOP, CUT OPEN, X-RAY and WATCH A PART,
  the inspection stand has CHECK THE LAST PART and the machine manual, and the conveyor has its own speed
  switch. The signal tower shows green when running, amber when it waits and red for guard or emergency stop.
- **Mould trial.** Trial shots before production, with one setting changed. It is the MOULD TRIAL page of the
  machine's own touchscreen; T or the button at the bottom left shows the same trial in a large panel. Two inputs, thickness and number of parts, a
  real-time timer, and the results in large numbers. The timer shows the cooling time, counted from the end
  of filling; **Total time** switches it to the whole order. Press *1.5 mm*, then *Start*: the machine makes the
  order while the timer counts real seconds. Press *3.0 mm* and *Start* again. The table then compares both
  orders and gives the reason for each change. Expected with the default lid: 32.2 and 7.5 MPa filling
  pressure, 2.52 and 10.07 s cooling, 6.72 and 13.07 s cycle, 1071 and 551 parts per hour, 51.4 t clamp
  force in both. Ten parts take 33.60 and 65.35 s, because each shot fills both cavities and makes two parts
  at once. The smallest order is therefore one shot; other numbers are rounded up to whole shots.
- **Run it.** Press START on the machine's own control panel. Its screen plots the calculated
  cavity pressure. The toggle folds, the screw strokes, the parts fill, cool, drop onto the
  conveyor and collect in the crate, all on the solver's times.
- **Watch a part being made** (V). The front half of the mould is taken away so that you see the
  parts fill, glow and cool, get pushed off the core and ride out on the conveyor; then the finished
  part is put in your hand. Filling is shown at 0.4 of its real speed here.
- **Pick a part up.** Click any part on the conveyor or in the crate. Turn it over, cut it open
  with the slider, and colour the cut by the temperature through the wall or by the frozen-in
  stress. Its card gives the size after shrinkage, the weight of the flat wall and a verdict.
- **Drive it by hand.** Turn the switch on the control panel to HAND: the touchscreen then moves the mould, the screw and the ejector pins (Settings has the same as levers).
  The interlocks are real: it will not inject into an open mould or close on the pins. Open too
  early and the part is reported as taken out too hot.
- **Cut open** (C) slices the whole machine along its axis. **Machine parts** opens each component
  in place or takes it out so that it can be turned round. **X-ray** (X) fades the covers instead.
- **Guard.** Open the yellow door and the interlock stops the machine; it will not start again
  until the door is closed.

- **The crew.** Three people walk through the hall, two work at the machines behind yours, which run on
  their own, and one checks a list. They walk round the machines and stop if you stand in their way.
  **Hide people** in the menu takes them away; on a slow computer that happens by itself. They are
  scenery: nothing they do changes the process or any number.

**Marks from the mould.** Each part carries the marks this mould would leave: gate mark, ejector pin
marks (on the cup a stripper ring and air valve ring instead), parting line, flow lines, sink marks, weld line behind a hole, vent marks, drag marks,
date clock and cavity number, plus flash when there is any. Tapping a name turns the part to the mark.
A short shot only carries the marks that the melt reached.
They sit where the gate, pins, vents, ribs and hole of the modelled mould are. Two of them follow the
solver: flow and weld lines get stronger with the frozen share of the wall at the end of filling
(`2*s_f/h`), and sinks deepen with the linear shrinkage `S_l`. How deep or how visible any mark looks is
drawn and exaggerated so that it can be seen; it is not a prediction, and the hole is not in the
flow calculation.

What the settings do to the part: above 180 MPa of filling pressure the melt stops short, at the
fraction of the flow path that 180 MPa can reach; when the clamp force exceeds the machine's
capacity the part gets flash. Both limits are solver values. The rim, ribs, lettering and the
shape of the flash are drawn, not calculated, and so are the insides of the covers.

The temperature on a cut face is the 1-D slab series solution,
`T(x,t) = T_W + (T_M - T_W) * sum 4/(k*pi) * sin(k*pi*x/h) * exp(-k^2*pi^2*alpha*t/h^2)`, k = 1, 3, 5 ...,
whose first term, averaged over the wall, is the mean temperature used for the cooling time. During
filling a small fixed fraction of the filling time is used so that the skin can be seen forming.

How the picture is made: the machine is a 3-D model in metres. It was rendered flat from the
front, back and both ends, each render was painted photorealistically by Gemini, and `skin.js`
projects the paintings back onto the same model. The hall's walls, roof and floor were made the
same way from scale drawings. The ground steel of the moulds and the bench top are Gemini
textures laid on modelled blocks. The moulded parts are drawn up to 2.5 times real size so that they can be
seen, and at most four cavities are drawn; the numbers always use the real values.

### The two stages (dashboard.html)

The page shows one machine in two interchangeable ways, switched with the **3-D view / Photo view**
button on the transport bar.

**Photo view (default).** Four photographic plates of the *same* machine in the *same* framing -
idle, injecting, cooling, ejecting - are cross-faded by the solver as the cycle runs, and the live
quantities are drawn over the picture: the melt front climbing through the cavity at the computed
fill fraction, the flow streak along the barrel while melt is being fed, the frozen skin closing in
from both mould faces during cooling, and the part reaching the conveyor at ejection.

**3-D view.** A complete machine built from primitives - bed, clamping unit with tie bars and
toggle links, the two mould halves with their cooling channels, the part in the parting plane,
screw, barrel, heater bands, hopper, guard and take-off conveyor. Drag to orbit, shift + scroll to
zoom. Here the clamp really does open, the screw really does stroke, and the wall section is
visible, which the photographs cannot show.

### Inspecting the machine

The part inspector links to the same part in the 3-D factory, where it can be cut open and turned.

In the 3-D view every part is pickable. Hovering highlights it; clicking opens an inspector that
gives the part's name, what it is for, and the quantities from the solver that it governs - the tie
bars report the force per bar and the percentage of machine capacity used, the cooling channels
report `t_cool` and its share of the cycle, the screw reports `Q` and the wall shear rate, the
frozen skin reports `s_f`, `h_eff` and the surface residual stress. A grouped list of all 23 parts
is in the same panel, so nothing has to be hunted for on screen.

Two sliders sit above the transport bar:

- **X-ray** fades the covers, guard, barrel and mould halves so the inside is visible.
- **Explode** separates every part along its own axis, pulling the camera back as it goes.

Picking is done by walking the painter's-algorithm face list from nearest to farthest and testing
point-in-polygon, so it needs no extra buffer and stays exact under orbit, x-ray and explode.

## 8. Using it for the two-case comparison

Set up a case, press **Store as Case A**, change one parameter, press **Store as Case B**. The
comparison table and the overlaid cavity-pressure curves then show both. Useful pairs:

| Vary | What to look for |
|---|---|
| Wall thickness 1.5 → 3 mm | cooling time grows with `h²`, output falls, filling pressure falls, clamp force stays (holding sets it) |
| Fill time 0.3 → 2 s | shear-thinning versus frozen-layer growth — pressure is non-monotonic |
| Melt temperature 210 → 260 °C | `m(T)` falls exponentially, so the filling pressure falls |
| Holding pressure 10 → 80 MPa | shrinkage falls, clamp force rises in proportion once holding sets it |
| PP versus PS | `n` and `a` differ, so the same geometry needs very different pressure |

---

## 9. Honesty note on the imagery

The surfaces in `assets/world/`, the four machine plates in
`assets/stage-*.jpg` and the hall backdrop in `assets/hall.jpg` are
**AI-generated illustrations** (Google Gemini). They are scenery. No dimension, temperature,
pressure or time is measured from them, and nothing in the model depends on them: no
number the page reports comes from them. The workers are avatars from Microsoft Rocketbox (MIT licence,
`assets/people/LICENSE.md`), with its motion-captured movements; Gemini repainted their clothes. The machine is a generic toggle-clamp machine, not a
model of a real product.

What *is* real is everything the page calculates. Each quantity is marked **calculated** in the
interface, the equations behind it are printed in the "Model, assumptions and limitations" panel,
and `tools/validate.py` checks the JavaScript solver against an independent Python implementation
of the same equations on a stored reference case.
