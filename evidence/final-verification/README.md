# Final verification: Space Station: Escape Protocol

Date: 14 December 2026. Earlier evidence in `evidence/visual-environment/` is kept as it was.

Only tests that actually ran are listed here. Exit codes are the codes the commands returned.

## Environment

- Browser: Google Chrome 158.0.8127.88 at `/opt/google/chrome/chrome`, run headed on Wayland (Ozone: wayland).
- GPU: AMD Radeon Vega 10 Graphics (Picasso/Raven 2, `/dev/dri/renderD128`), Mesa 26.0.8 driver.
- `chrome://gpu` reports the GPU as active. Canvas, Compositing, Rasterization, WebGL and WebGPU are "Hardware accelerated". Video decode is hardware accelerated and video encode is software only. Vulkan is disabled.
- Page WebGL: `WebGL 2.0 (OpenGL ES 3.0 Chromium)`, vendor `Google Inc. (AMD)`, renderer `ANGLE (AMD, AMD Radeon Vega 10 Graphics (radeonsi raven ACO), OpenGL ES 3.2)`.
- Chrome's command line has `--enable-unsafe-swiftshader` (added by Playwright) and `--render-node-override=/dev/dri/renderD128`. These were not removed, so the run is on the real GPU path, but the flags are recorded here.
- GPU process crashes during the runs: 0.
- Frame rate: 60.0 fps measured by requestAnimationFrame over 3 seconds on the 9×9 board. This was an idle page, not a benchmark. It is not a claim about other hardware.
- Nothing here claims hardware acceleration beyond what Chrome's own report shows.

## Results

| Check | Command | Exit | Result |
|---|---|---|---|
| Rules unit tests | `dotnet test Rules.Tests/Rules.Tests.csproj -c Release` | 0 | Passed 14, failed 0 (`rules-tests-20261214-210611.txt`) |
| HTTP integration suite | `run.py test` | 0 | `PASS HTTP integration tests` (`http-suite-20261214-210611.txt`) |
| Full rehearsal (HTTP, hints, browser, restart) | `run.py rehearse` | 1 | HTTP part passed. Browser part failed. See "Open issue" below. (`rehearse-20261214-210611.txt`) |
| Browser G1 completed game | `browser-tests/completed-game.mjs` | 0 | 5/5 (inside `run-browser-checks.sh`) |
| Browser G2 reload and hint unavailable | `g2-reload-and-hint-unavailable.mjs` | 0 | 4/4 |
| Browser G3 failures | `g3-failures.mjs` | 0 | 11/11 |
| Browser G3 theme | `g3-theme.mjs` | 0 | 9/9 |
| Browser G4 3D scene | `g4-3d-scene.mjs` | 0 | 7/7 |
| Browser V1 visual environment, first run | `v1-environment.mjs` | 1 | 9 passed, 1 failed: a 404 for `/favicon.ico` counted as a page error (see "Filter change") |
| Browser V1 visual environment, rerun | `v1-environment.mjs` | 0 | `V1: all checks passed` (`browser-v1-environment-rerun-20261214-211357.txt`) |
| Browser E2 practice board | `e2-practice-board.mjs` | 0 | passed |
| Browser E3 expedition | `e3-expedition.mjs` | 0 | passed |
| Browser E4 keyboard and background, first run | `e4-keyboard-background.mjs` | 1 | same favicon 404 issue as V1 |
| Browser E4 keyboard and background, rerun | `e4-keyboard-background.mjs` | 0 | `PASS E4 check` (`browser-e4-keyboard-background-rerun-20261214-211357.txt`) |
| Browser UI 3D polish | `ui-3d-polish.mjs` | 0 | passed |
| Real-browser checks | `final-real-browser.mjs` | 0 | `final real-browser: all checks passed` (`real-browser.txt`) |
| Responsive checks | `final-responsive.mjs` | 0 | all five sizes passed (`responsive.txt`) |
| Expedition API | `api-tests/expedition.mjs` | 0 | passed (`expedition-api-20261214-210611.txt`) |
| Session persistence across restart | `curl` before and after restarting the server, then GET | 0 | `same`: the state after restart matches the state before it |

The regression runner is `/tmp/claude-1000/s/285337950164/scratchpad/final/run-all.sh`, outside the repo. Its log is `regression-20261214-210611.log`. It ended with `DONE`.

### Filter change

The first run of V1 and E4 failed on one check: "no page errors". The only error was `Failed to load resource: ... 404`. That is the browser asking for `/favicon.ico`, which the game does not serve. The same request was already accepted as expected in `final-real-browser.mjs`.

I changed V1 and E4 to ignore the browser's console message for a 404, and to count any 404 by URL instead. Only `/favicon.ico` is allowed. Any other 404 still fails the check. I confirmed `/favicon.ico` returns 404. Both checks then passed (rerun, exit 0). The first-run logs are kept unchanged.

### Real-browser checks (`real-browser.txt`)

- WebGL available, Three.js r187 rendering.
- Planet pixel painted (rgb 52, 81, 172), so the background layer is visible.
- Astronaut starts at (0,0) with one energy core.
- ArrowRight moves to (1,0). D moves to (2,0). The core is picked up and removed from the view.
- S moves to (0,1). D into the barrier is refused with `ILLEGAL_ACTION`, and no move is spent.
- Win: status `won`, and the "Mission complete" banner shows in `#outcome`.
- 6×6 training board loads. A refused move into a barrier works there too.
- 9×9 expedition board loads. A legal move works.
- Measured frame rate: 60.0 fps on an idle 9×9 page (see above).
- Expected responses: 5 (refused moves answer 409, and `/favicon.ico` answers 404). No unexpected errors.
- Screenshots: `real-browser/01-…` to `07-…`.

### Responsive checks (`responsive.txt`)

| Size | Input | Board visible | Horizontal overflow | Overlapping panels | Smallest text | Result |
|---|---|---|---|---|---|---|
| Desktop 1920×1080 | keyboard | 1468×848 | none | none | 12.48px | pass |
| Laptop 1366×768 | keyboard | 1035×536 | none | none | 12.48px | pass. HUD scrolls inside its panel. |
| Tablet portrait 820×1180 | touch | 785×736 | none (scroll width 805) | none | — | pass |
| Tablet landscape 1180×820 | touch | 890×588 | none | none | — | pass. HUD scrolls inside its panel. |
| Mobile 390×844 | touch | 370×527 | none | none | — | pass |

Screenshots: `responsive/`.

Limitation seen in the screenshots: at 1280×800 the right HUD panel scrolls, so the bottom of the "Controls" text needs scrolling to be read. The user asked for no visual redesign, so this is recorded, not fixed.

## Open issue: the supplied rehearsal script

`assets/integrated-release/browser/rehearse.mjs` waits for `.cell` to be visible before its first step. The 2D grid is hidden by default because the 3D view comes first. The step therefore times out after 30 seconds.

- The supplied file was not changed.
- In a scratch copy, adding `await page.click('#toggle-2d')` before that wait made all 10 supplied browser checks pass. This was run outside the repo, and its result is not in this evidence folder.
- Decision for the user: either show the 2D map by default (against "no visual redesign"), or ask the facilitator to update `rehearse.mjs` to click `#toggle-2d` first.

## Release readiness (read-only inspection, nothing executed)

- `release.py pipeline` refuses uncommitted source. Everything in the working tree is uncommitted, so the pipeline cannot produce a passing record until the work is committed. No commit was made.
- Known-good images exist (for example `localhost/academy-w5-api:known-good-a8e99ddb2b1e`). They were not touched.
- Commit IDs `a8e99ddb2b1e` and `866ea7af8052` named in the older evidence docs are not in the current history, which was rewritten earlier to remove the Claude trailer.
- `release.py sync` has two modes. Without `W5_GITOPS_REMOTE` it does a local reconcile with Podman. With it set, it uses the classroom Argo CD path, which runs `git push --force`. That path was not run, and `W5_GITOPS_REMOTE` must not be set.
- `kubectl` and `kind` are installed but were not used.

## Not verified

- No real GPU other than the AMD Vega 10 on this machine, and no other browser.
- No hardware frame-rate benchmark.
- The release pipeline (Podman build, `release.py` commands) was not run.
- The classroom Argo CD path was not tested and must not be run.
- The supplied `rehearse.mjs` browser step fails as described above.
- Favicon: the game serves no icon, so every page load logs a 404 for `/favicon.ico`.

## Screenshot folders

The `real-browser/` and `responsive/` screenshot folders from the first run were deleted by mistake. The final reruns (`real-browser.txt`, `responsive.txt`) ran with `W5_SHOTS` set and wrote them again. The earlier run's text output was overwritten by those reruns.
