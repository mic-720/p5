# Commands run (exit codes from actual runs)

Setup: .NET SDK 10.0.404 installed to ~/.dotnet (dotnet-install.sh, channel 10.0).
Playwright 1.61.0 + Chromium installed with `npm ci` and `npx playwright install chromium`
in assets/integrated-release/browser (facilitator step done by learner).

| # | Command (abridged) | Exit | Output file |
|---|---|---|---|
| 1 | run.py test --source p5-academy-game (before change) | 0 | raw/ (HTTP suite, all checks ok) |
| 2 | dotnet test Rules.Tests (before change) | 0 | 14 passed |
| 3 | run.py rehearse --hint-mode timeout (before change) | 0 | browser SKIP (no Playwright at that time) |
| 4 | run.py rehearse --hint-mode success (before change, with Playwright) | 0 | raw/rehearse-success.txt (10 browser checks PASS) |
| 5 | serve + completed-game.mjs (G1 failing-before) | 1 | raw/g1-before.txt: 2 FAIL (completion message, controls enabled) |
| 6 | serve + completed-game.mjs (G1 after fix) | 0 | raw/g1-after.txt: 5 checks PASS |
| 7 | run.py rehearse --hint-mode success (after fix) | 0 | raw/after-success.txt |
| 8 | run.py rehearse --hint-mode timeout (after fix) | 0 | raw/after-timeout.txt |
| 9 | run.py test (after fix) | 0 | raw/after-test.txt |
| 10 | dotnet test Rules.Tests (after fix) | 0 | 14 passed |

Not yet run: Podman image build, release.py pipeline/sync/restore, telemetry (Grafana), persistence restart on a retained database.

## Round 2: G2 and G3 (path A)

| # | Command | Exit | Output file |
|---|---|---|---|
| 11 | scripts/run-browser-checks.sh (before G2/G3 code) | 1 | raw/g2-before.txt (3 FAIL), raw/g3-before.txt (2 FAIL) |
| 12 | scripts/run-browser-checks.sh (after G2/G3) | 0 | raw/g1-after-rerun.txt, raw/g2-after.txt, raw/g3-after.txt |
| 13 | run.py rehearse --hint-mode success (after G2/G3) | 0 | raw/after2-success.txt |
| 14 | run.py rehearse --hint-mode timeout (after G2/G3) | 0 | raw/after2-timeout.txt |
| 15 | run.py test (after G2/G3) | 0 | raw/after2-test.txt |
| 16 | dotnet test Rules.Tests (after G2/G3) | 0 | 14 passed |

## Round 3: G3 Space Station theme (path: Space Station)

Run with `PATH="$HOME/.dotnet:$PATH"`, `W5_PACKAGE=<SENG-2026-main>/w05-dotnet-application-development/assets/integrated-release`, `PORT=5075`
(port 5061 is blocked by Chromium; port 5055 was already in use by another server).

| # | Command (abridged) | Exit | Output file |
|---|---|---|---|
| 17 | scripts/run-browser-checks.sh (G3 test rewritten for Space Station; code not yet changed) | 1 | raw/g3-space-before.txt (G1 pass, G2 pass, G3 8 FAIL; see project-plan note on the server used) |
| 18 | scripts/run-browser-checks.sh after Space Station UI (first run; server did not start, stale server answered) | 1 | not kept: stale server on 5055 returned the old page |
| 19 | scripts/run-browser-checks.sh after Space Station UI, port 5075 (h1 uppercase CSS fixed) | 0 | raw/g1-g2-g3-space-after.txt (G1 5/5, G2 4/4, G3 9/9) |
| 20 | run.py test | 0 | raw/space-run-test.txt |
| 21 | run.py rehearse --hint-mode success | 0 | raw/space-rehearse-success.txt |
| 22 | run.py rehearse --hint-mode timeout | 0 | raw/space-rehearse-timeout.txt |
| 23 | dotnet test Rules.Tests | 0 | raw/space-rules-test.txt (14 passed) |
| 24 | screenshots via Playwright (start and won states) | 0 | raw/g3-space-start.png, raw/g3-space-won.png |
