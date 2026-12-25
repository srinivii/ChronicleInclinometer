# Chronicle Inclinometer

A medieval parchment-themed 2D HTML5 Canvas balancing game built with vanilla **HTML**, **CSS**, and **JavaScript** (zero external dependencies).

## Features
- **5 Progressive Levels (16 Mountain Passes):**
  - **Level 1:** Guided tutorial passes (*Inclinometer Basics*, *Plumb Bob Balance*, *Mountain Grading*).
  - **Level 2:** Twin-peak alpine ridges with tighter switchback grades.
  - **Level 3:** Jagged triple-peak crags with periodic ambient 90° gravity shifts.
  - **Level 4:** Faster drifting marginalia ink hazards and rapid gravity shifts.
  - **Level 5:** The final *Chronicle Apex* combining every mechanic.
- **Rotating Inclinometer & Plumb Bobs:** Real-time brass dial, color-coded angle readout, and gravity-driven swinging plumb bobs showing `BALANCED` vs `UNBALANCED`.
- **Gravity Rotation:** Gravity rotates **90° clockwise** every 5 player actions (plus timed shifts in Levels 3–5) with an animated compass indicator.
- **Marginalia Ink:** Drifting, fading medieval glyphs that telegraph before becoming hazardous.
- **HUD & Persistence:** Live Level, Angle, Balance, Actions, Progress, Ink Time, Score, and Lives, with `localStorage` persistence for best score, sound preference, and unlocked levels.

## Controls
- **Rotate / tilt beam:** `←` / `→`, `A` / `D`, mouse drag, or mouse wheel
- **Nudge orb:** `Q` / `E`
- **Adjust beam length:** `W` / `S` or `↑` / `↓`
- **Level beam:** `Space`
- **Pause / Resume:** `P`
- **Restart current level:** `R`

## Deploying to GitHub Pages
1. Push this repository to GitHub.
2. Open **Settings → Pages**.
3. Under **Source**, choose **Deploy from a branch**, select your default branch (`main`) and `/ (root)`.
4. Save — your game will be live at `https://<username>.github.io/<repo>/`.
