# P5 project plan: Space Station: Escape Protocol (reference contract, theme and UX only)

Team : learner-01

Decision recorded: the 3x3 reference contract (board, walls, treasure, exit, 6 moves, API field
names, score rule) is unchanged. The game is presented as Space Station: Escape Protocol.

## Agreed gaps (at most three)

| # | Criterion (observable) | Owner | Timebox | Evidence path | Failing observation BEFORE |
|---|---|---|---|---|---|
| G1 (required) | Won/lost game shows a completion message and disables move buttons; a move after completion is 409 GAME_COMPLETE with unchanged state | learner-01| 90 min | evidence/raw/g1-before.txt, g1-after.txt | 2 FAIL: no #completion; all four moves still enabled |
| G2 | Reload recovery (session ID remembered in browser; server reloads state) + clear hint-unavailable message | learner-01| 60 min | evidence/raw/g2-before.txt, g2-after.txt | 3 FAIL: reload shows "-"; hint message not shown |
| G3 (replaces the theme-only G3, which is kept as a finishing touch) | Failures explain themselves: a blocked move says why (off the board or a barrier) and that no move was spent; a save failure says the position is unchanged and to try again. Every error keeps its contract code (ILLEGAL_ACTION, SAVE_FAILED) and request ID. Server: `Api/Routes.cs` `RejectionMessage`; `Api/Plumbing.cs` SAVE_FAILED message. Browser test: `browser-tests/g3-failures.mjs` (real EDGE and WALL moves; real after-write save failure) | learner-01 | 240 min | evidence/raw/g3-failures-before.txt, g3-failures-after.txt, g3-http-tests-after.txt | before: 4 FAIL, the wording for EDGE/WALL is generic "Move rejected", and the save-failure text lacks "try the move again" (the code and request ID already passed). After: 11 of 11 ok, plus G1 and G2 still pass, 14/14 rules tests, HTTP suite exit 0 |
| Enhancement E1, not one of the three gaps (facilitator approved extra work) | 3D station view with Three.js 0.187.0 (MIT, vendored in `Api/wwwroot/vendor/three/`, licence included). It draws the confirmed state only: astronaut glides between tiles, cores disappear when collected, pod glows on a win. The 2D map stays as the tactical map and the fallback if WebGL is missing. Files: `Api/wwwroot/scene3d.js`, `app.js` (dynamic import, render hook), `index.html`, `styles.css`. Test: `browser-tests/g4-3d-scene.mjs` (its output is labelled "G4" in the logs; this is the enhancement, not a gap) | learner-01 | about 3 h | evidence/raw/g4-3d-before.txt, g4-3d-after.txt, g1-g2-g3-g4-after.txt, g4-http-tests-after.txt, g4-3d-screenshot.png | before: 7 FAIL (no 3D canvas). After: 7 of 7 ok; all browser checks exit 0; 14/14 rules tests; HTTP suite exit 0; no console errors |
| G3 theme (earlier) | Space Station theme: title and heading "Space Station: Escape Protocol"; Mission Control hint label; astronaut, energy core, barrier and escape pod pixel-art sprites in the reference positions | learner-01| 90 min | evidence/raw/g3-space-before.txt, g1-g2-g3-space-after.txt | 8 FAIL: title "Ancient Temple Escape"; hint button "Hint"; no space elements |

Browser checks (all three gaps): `bash scripts/run-browser-checks.sh [workspace]` with `W5_PACKAGE` set.
G1 acceptance test command (expected failure before fix; passing after):

```
W5_BROWSER_DIR="$PWD/../assets/integrated-release/browser" node browser-tests/completed-game.mjs http://127.0.0.1:5055
```
(server started with `run.py serve --source <this project> --workspace <new dir> --hint-mode success --port 5055`)

## Status

- G1: implemented and passing (5 of 5 checks).
- G2: implemented and passing (4 of 4 checks).
- G3 (Space Station theme): implemented and passing (9 of 9 checks, round 3).
- Round 3 checks, all exit 0: browser checks G1/G2/G3 (evidence/raw/g1-g2-g3-space-after.txt);
  HTTP tests `run.py test` (evidence/raw/space-run-test.txt); rehearsal in success and timeout
  hint modes (evidence/raw/space-rehearse-success.txt, space-rehearse-timeout.txt); rules unit
  tests, 14 passed (evidence/raw/space-rules-test.txt).
- Screenshots of the Space Station page: evidence/raw/g3-space-start.png, g3-space-won.png.
- Known limitation: the hint explanation text comes from the supplied hint server and still says
  "treasure" and "exit" (for example "closer to the treasure"). The page's own wording is
  Space Station. Changing the hint server text is a separate, supplied-code decision.
- Not yet run: Podman image build, release.py pipeline/sync/restore, Grafana telemetry, restart
  persistence check on a retained database.

## Evidence note for round 3 "before" run

The G3 "before" run (evidence/raw/g3-space-before.txt) was served by an API process already
listening on port 5055. It was not started by the script, because `dotnet` was not on PATH in
that shell and the serve step failed (its serve.log says so). That process ran the pre-change
page (Ancient Temple title). Result: G1 and G2 pass, G3 fails 8 of 9 checks. The later runs
used a fresh server on port 5075 with `PATH` including `$HOME/.dotnet`.

## Individual contributions

| Learner | Owned code/test/review contribution | Supplied code it builds on | Help received |
|---|---|---|---|
| learner-01 | G1 change: Api/wwwroot/app.js, index.html, styles.css; test browser-tests/completed-game.mjs. G3 (round 3): Space Station theme in index.html, app.js, styles.css; test browser-tests/g3-theme.mjs | Rules, routes, storage, hint path, rehearse checker | Supplied P5 materials; AI assistant for setup and review |
