# Collision feedback: evidence

Date: 14 December 2026. Earlier evidence is in the other evidence folders and was not changed.

## What changed

Frontend only. No C#, rules, API or route file changed. The server still decides every refusal.

- `Api/wwwroot/collision.js` (new): one reaction per refused action. It plays the impact sound, calls the 3D impact, and shows the HUD note. A 350 ms cooldown suppresses repeats. The note text is chosen from the server's message: "cannot leave" is a boundary, anything else is an obstacle.
- `Api/wwwroot/scene3d.js`: `impact(dx, dy, kind)` replaces `flashRejected`. It draws a red ring and orange particles at the edge (boundary) or the barrier cell (obstacle), starts a 130 ms camera shake, and leans the astronaut model away from the hit. The astronaut's board position is not changed. Reduced motion keeps a static ring and drops the shake, lean and particles.
- `Api/wwwroot/app.js`: a refused move (`ILLEGAL_ACTION`) calls `reportCollision` once, then the Mission Control caption. The direction is passed from the button that was pressed, so the keyboard and the buttons behave the same.
- `Api/wwwroot/sound.js`: the `blocked` tone is replaced by an `impact` tone. The page now records whether a sound would be audible (`data-sfx-audible`).
- `Api/wwwroot/index.html`, `styles.css`: the HUD note over the bottom of the station panel.
- `browser-tests/collision-feedback.mjs` (new): 57 check lines.
- `browser-tests/audio-minimap.mjs`: the blocked-move sound expectation changed from `blocked` to `impact`.

## Rules

- Effects happen only after the server answers `ILLEGAL_ACTION`.
- Position, moves and score do not change on a refusal (checked after each refusal).
- One sound, one impact and one shake per refused action (checked by counting).
- Repeated reactions inside 350 ms are suppressed (checked by calling the module with fixed times).
- Mute: the event is counted, the page reports it as not audible, and the HUD note still shows.
- Reduced motion (`emulateMedia`): no shake, no lean, no particles. The flash, sound and note still happen.
- Mission Control captions still show for refusals.

## Results

| Check | Command | Exit | Result |
|---|---|---|---|
| Collision feedback (new) | `node browser-tests/collision-feedback.mjs http://127.0.0.1:5109` | 0 | `CF: all checks passed` (`collision-feedback-20261214-215632.txt`) |
| Full suite, first run | see below | 1 for audio-minimap only | `audio-minimap` expected `blocked` as the sound name; the sound is now `impact`. Test updated |
| Audio and minimap | `node browser-tests/audio-minimap.mjs http://127.0.0.1:5112` | 0 | `AM: all checks passed` (`browser-audio-minimap-am2-20261214-220126.txt`) |
| Collision feedback, full run | `node browser-tests/collision-feedback.mjs http://127.0.0.1:5110` | 0 | `browser-collision-feedback-suite-20261214-215710.txt` |
| Completed game (G1) | `completed-game.mjs` | 0 | `browser-completed-game-suite-…` |
| G2 reload and hint unavailable | `g2-reload-and-hint-unavailable.mjs` | 0 | `browser-g2-…-suite-…` |
| G3 failures | `g3-failures.mjs` | 0 | `browser-g3-failures-suite-…` |
| G3 theme | `g3-theme.mjs` | 0 | `browser-g3-theme-suite-…` |
| G4 3D scene | `g4-3d-scene.mjs` | 0 | `browser-g4-3d-scene-suite-…` |
| V1 visual environment | `v1-environment.mjs` | 0 | `browser-v1-environment-suite-…` |
| E2 practice board | `e2-practice-board.mjs` | 0 | `browser-e2-practice-board-suite-…` |
| E3 expedition | `e3-expedition.mjs` | 0 | `browser-e3-expedition-suite-…` |
| E4 keyboard and background | `e4-keyboard-background.mjs` | 0 | `browser-e4-keyboard-background-suite-…` |
| UI 3D polish | `ui-3d-polish.mjs` | 0 | `browser-ui-3d-polish-suite-…` |
| Responsive (5 sizes) | `final-responsive.mjs` | 0 | `responsive-suite-…` |

All browser runs used a server started from this working tree, on a real GPU (`W5_REAL_GPU=1`, Chrome 158).

The full-suite run used the server on port 5110. The audio-minimap test was rerun on 5112 after its expectation was corrected. Nothing else in the game changed between the runs.

Not rerun: the Rules unit tests and the HTTP suite. No C# or API file changed.

## Screenshot

`impact-boundary-1280x900.png`: a refused West move at (0,0). The HUD note "BOUNDARY REACHED!" shows over the bottom of the station, the server's refusal is in the error box, and the position is still (0,0) with 6 moves.

## Limits

- There are no locked doors yet (Phase 2). The "locked obstacle" case is tested with the existing barrier, the only obstacle type in the game.
- The 3D shake and lean were checked by reading the code and by the test counters. They were not measured frame by frame, and I have not watched a video of them.
- Sound was checked by counters and the page's audible flag, not by listening to the output.
- The reduced-motion check uses Chrome's emulation of the `prefers-reduced-motion` setting. The operating-system setting itself was not changed.
