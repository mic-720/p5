# Visual environment completion (3D station, background, game objects)

Written for: the course facilitator and the learner, to see what changed in the 3D view and how it was checked.

## Background: root cause (fixed)

- **Symptom:** the page background looked black, and the space layers (nebula, planet, stars) never appeared.
- **Cause:** `body` had its own background gradient. The space layer is `position: fixed; z-index: -1`, which sits
  below ordinary block content. A `body` background is painted as ordinary block content, so it covered the space layer.
  The layer was there and running, but hidden.
- **Check:** with `body`'s background removed, the layer shows (`01-diagnosis-space-layer-with-body-background-removed.png`).
  `00-before-body-hid-background.png` is the screenshot from before the fix.
- **Fix:** `body` is transparent. The radial glow moved into `.space-bg`. The planet moved to the upper left, smaller and softer.
- **Why the older check missed it:** E4 checked the layer's CSS properties, not the painted pixels. V1 now samples a painted pixel.

## What changed in the 3D view (`Api/wwwroot/scene3d.js`)

- **Station:** a metal deck under the board, with trim, glowing navigation lines on its edges, four pylons and girders
  underneath, corner warning lights that blink out of step, and a rear antenna mast with a beacon.
- **Barriers:** a dark plinth, a steel block, a hazard-striped band (drawn texture) and two amber lights on top.
- **Energy cores:** faceted crystals with a bright heart, floating and turning. On collection a core shrinks and rises
  while a burst plays, and the astronaut hops.
- **Escape pod:** a white hull on a landing pad, a green-lit door and light strip, three struts, a roof beacon and a
  glowing marker ring. On a win the hull lifts, the lights pulse and green rings spread out. The astronaut shrinks into the pod.
- **Astronaut:** rebuilt with a larger helmet, a dark visor band, a chest panel and two backpack tanks. It hovers and
  bobs when idle, and its legs and arms swing while it moves.
- **Lighting:** a sky/ground light, a soft ambient light, a sun and a cool rim light from behind the station.
- **Performance:** floors and tile edges are merged into one instanced mesh, and barrier parts are instanced.
  The sun's shadow map, the board data, the rule that the server decides every move, and every page attribute
  (`data-board`, `data-cores`, `data-status`, `data-explorer`) are unchanged. The ground shadow is a little lighter (0.45 to 0.4).

Fixes found during testing: a reload no longer replays the pickup animation for cores that are already collected, and
a second win in the same session now celebrates again.

## Results

| Check | Result |
|---|---|
| V1 visual environment (new: planet pixel, 3x3, 6x6, 9x9, pickup, win) | exit 0, 10 of 10 checks |
| E4 keyboard and background (12 checks) | exit 0 |
| UI 3D polish | exit 0 |
| G1 completion | exit 0 |
| G2 reload and hint unavailable | exit 0 |
| G3 failures | exit 0 |
| G3 theme | exit 0 |
| G4 3D scene | exit 0 |
| E2 6x6 practice board | exit 0 |
| E3 expedition browser | exit 0 |
| Expedition API (12 maps, uniqueness, budgets, 400 for an unknown difficulty) | `PASS EXP check`, exit 0 |

Full browser output: `browser-regression.txt`. Expedition API output: `expedition-api.txt` and `expedition-api-layouts.txt`.
Each file is a fresh record for this change. Earlier evidence folders were not overwritten.

## Screenshots (fresh, from the final code)

| File | Shows |
|---|---|
| `v4-01-full-3x3.png` | Full screen on the 3×3 board: planet, nebula, stars, station, astronaut |
| `v4-02-station-3x3.png` | Station close-up before any move |
| `v4-03-core-collect.png` | After the pickup: the core is gone |
| `v4-04-win.png` | Mission complete banner and the pod lifted |
| `v4-05-win-station.png` | Station close-up at the win; the astronaut has boarded the pod |
| `v4-06-6x6.png` | 6×6 training board |
| `v4-07-9x9-full.png` | 9×9 expedition, full screen |
| `v4-08-9x9-station.png` | 9×9 station close-up |

## Not verified and still open

- **Real GPU:** not tested. Every browser check ran in headless Chromium with software WebGL (SwiftShader). Frame rates
  measured here were 2–7 fps, and they do not represent a laptop GPU. This must be checked on a real machine.
- **Tablet and phone:** the layout was not re-screenshotted after this change. The earlier `06-mobile-390x844.png` and
  `05-tablet-820x1180.png` in `evidence/keyboard-background/` predate the visual changes.
- **Release:** the Podman release drill was not re-run on this code.
- **Git:** nothing is committed. The branch is `feature/3d-low-poly-game`, and all work is uncommitted.
