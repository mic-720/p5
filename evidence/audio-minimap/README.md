# Minimap and sound: evidence

Date: 14 December 2026. Earlier evidence is in the other evidence folders and was not changed.

## Files from the earlier version

Files dated 213909 and 214235 come from the version that had a spoken voice. The 214726 and 215028 files come from the current version. The older files are kept as they were, and the screenshots were retaken for the current layout.

## What changed

Frontend only. No C#, rules, API or route file changed. The server still decides every move.

- `Api/wwwroot/sound.js` (new): sound effects synthesised with the Web Audio API. No audio files. Settings (master, effects, mute all) are kept in `localStorage` under `ate.audio`.
- `Api/wwwroot/mission-control.js` (new): all Mission Control messages in one table (`MESSAGES`). Each server-confirmed event plays a sound and shows its caption. There is no spoken voice.
- `Api/wwwroot/minimap.js` (new): draws the board and the confirmed state onto a canvas.
- `Api/wwwroot/app.js`: `notify()` runs after each confirmed envelope. A loaded session is silent. A blocked move (server `ILLEGAL_ACTION`) plays the blocked sound and shows its caption.
- `Api/wwwroot/index.html` and `styles.css`: the minimap in the corner of the 3D panel, a caption under Mission Control, and a collapsed "Sound" panel in the HUD.
- `browser-tests/audio-minimap.mjs` (new): minimap, sound, caption and mute checks, and a check that no speech engine is used.

## Voice removed

The spoken Mission Control voice was removed as requested. Removed: the speech code, the voice volume slider, the voice on/off switch, the Stop voice button, and the speech checks in the test. The written captions remain, because they are text rather than a voice.

A saved setting from the earlier version (`voice`, `voiceOn` in `localStorage`) is ignored.

## Results

| Check | Command | Exit | Result |
|---|---|---|---|
| Minimap, sound, captions, mute (current version) | `node browser-tests/audio-minimap.mjs http://127.0.0.1:5106` | 0 | `AM: all checks passed` (`audio-minimap-nov2-20261214-215028.txt`) |
| First run of the current version | same, port 5105 | 1 | One check failed: "no sound event is counted on reload". The check compared against `NaN`, because the counter is empty after a reload. Test fixed to expect zero (`audio-minimap-nov-20261214-214726.txt`) |
| Completed game (G1) | `browser-tests/completed-game.mjs` | 0 | `browser-completed-game-nov-…txt` |
| G2 reload and hint unavailable | `g2-reload-and-hint-unavailable.mjs` | 0 | `browser-g2-…` |
| G3 failures | `g3-failures.mjs` | 0 | `browser-g3-failures-…` |
| G3 theme | `g3-theme.mjs` | 0 | `browser-g3-theme-…` |
| G4 3D scene | `g4-3d-scene.mjs` | 0 | `browser-g4-3d-scene-…` |
| V1 visual environment | `v1-environment.mjs` | 0 | `browser-v1-environment-…` |
| E2 practice board | `e2-practice-board.mjs` | 0 | `browser-e2-practice-board-…` |
| E3 expedition | `e3-expedition.mjs` | 0 | `browser-e3-expedition-…` |
| E4 keyboard and background | `e4-keyboard-background.mjs` | 0 | `browser-e4-keyboard-background-…` |
| UI 3D polish | `ui-3d-polish.mjs` | 0 | `browser-ui-3d-polish-…` |
| Responsive (5 sizes) | `final-responsive.mjs` | 0 | `responsive-…` |

The existing browser suite ran on a server started from this working tree, on a real GPU (`W5_REAL_GPU=1`, Chrome 158). The suite ran before the reload check was fixed, and that fix touches only the new test, not the game.

Not rerun in this change: the Rules unit tests and the HTTP suite. No C# or API file changed.

## Limits

- Sound was checked through the page's own event counter. Nobody has listened to the output.
- Browser autoplay rules are handled by waiting for the first click or key press. Other browsers have not been tested.
- The minimap is a canvas. Its label gives the position and the core count, and the 2D grid remains the accessible view.
- On a 1280×800 screen the HUD still scrolls.
