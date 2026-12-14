# Space Station: Escape Protocol (P5)

A browser game where an astronaut collects the energy core and reaches the emergency escape pod
before running out of moves. The rules, storage and hints run on the server (ASP.NET Core, C#,
SQLite). The browser only sends actions and shows what the server confirms.

This is the course reference game (3×3 board) with the Space Station theme. The board, rules and
API are unchanged; only the presentation is new. See
[PLANNING.md](PLANNING.md) and [PLAN-v2-9x9.md](PLAN-v2-9x9.md) for the design decisions.

## Requirements

| Tool | Version | Check |
|---|---|---|
| .NET SDK | 10.0.x | `dotnet --version` |
| Python | 3.x | `python3 --version` |
| Node.js | 22.x | `node --version` |
| Playwright + Chromium | 1.61.0 | installed once, see step 1 |

## Setup (once)

Run these from the course folder `w05-dotnet-application-development`.

1. Install the browser checker (facilitator step in the course; done here):

   ```bash
   cd assets/integrated-release/browser
   npm ci
   npx playwright install chromium
   cd ../../..
   ```

2. Set the two variables for each terminal:

   ```bash
   export PATH="$HOME/.dotnet:$PATH"
   export W5_PACKAGE="$PWD/assets/integrated-release"
   export W5_ATTEMPT="$(mktemp -d)"
   ```

## Run the game in a browser

```bash
cd p5-academy-game
python3 "$W5_PACKAGE/run.py" serve --source "$PWD" --workspace "$W5_ATTEMPT/game" --hint-mode success
```

Open <http://127.0.0.1:5055/> in your browser. Press Ctrl+C to stop.

Running the same command again with the same `--workspace` reloads your saved games (the
database is kept). Use a new workspace path for a fresh database.

## Play

- **New mission** starts a session. **Load session** loads one by ID. The page does not start a mission by itself.
- Move with **W A S D** or the **arrow keys**, or with the four direction buttons. Blocked moves cost nothing.
- Modes: **Classic Mission** (3×3 official reference board), **Training Mission** (6×6 practice board, 24 moves) and
  **Expedition** (a new seeded 9×9 map each time, Easy, Medium or Hard).
- The 3D station is the main view. **Show 2D map** shows the same state as a flat grid.
- The **station minimap** (top right of the 3D view) shows the astronaut, the energy core and the escape pod, from the server's confirmed state.
- **Collisions:** a refused move into a wall or the edge of the station gives a short camera shake, a red-orange impact flash, a small lean of the astronaut, an impact sound and a HUD note ("Boundary reached!" or "Obstacle detected!"). The server decides the refusal; nothing changes for a refused move. Reduced motion turns off the shake and lean.
- **Sound** (in the HUD, collapsed by default): sound effects for moves, blocks, cores and the end of a mission. Each Mission Control message also appears as a caption. Sound starts after your first click or key press. You can set the master and effects volume, and mute all. The settings are kept in this browser only.
- **Ask Mission Control** (the Hint button) asks for one permitted move. A hint never moves you.
- Win: reach the escape pod after collecting the energy core (East, East, South, South gives score 10).
- Lose: run out of moves.
- After a game ends, the move buttons are disabled and a message appears.
- Reloading the page brings back your last game.

## Run the tests

Run each command from the `p5-academy-game` folder.

| What | Command | Expected |
|---|---|---|
| Rules unit tests | `dotnet test Rules.Tests/Rules.Tests.csproj -c Release` | `Passed! ... Total: 14` |
| HTTP tests | `python3 "$W5_PACKAGE/run.py" test --source "$PWD" --workspace "$W5_ATTEMPT/http"` | `PASS run.py test`, exit 0 |
| Full rehearsal (browser + hints + restart) | `python3 "$W5_PACKAGE/run.py" rehearse --source "$PWD" --workspace "$W5_ATTEMPT/rehearse" --hint-mode success` | `PASS rehearsal`, exit 0 on the classroom-supplied flow; currently exit 1 at the browser step (see Limits) |
| Browser checks G1, G2, G3 | `bash scripts/run-browser-checks.sh` | three `PASS` lines, exit 0 |
| Visual environment (V1) | `W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/v1-environment.mjs http://127.0.0.1:<port>` | `V1: all checks passed`, exit 0 |
| Procedural maps (Expedition) | `node api-tests/expedition.mjs http://127.0.0.1:<port>` | `PASS EXP check`, exit 0 |
| Minimap, sound and captions | `W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/audio-minimap.mjs http://127.0.0.1:<port>` | `AM: all checks passed`, exit 0 |
| Collision feedback | `W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/collision-feedback.mjs http://127.0.0.1:<port>` | `CF: all checks passed`, exit 0 |

Each `--workspace` must be a new path. The tool refuses to reuse a folder that already has data.

## Project gaps

| Gap | What it adds | Test |
|---|---|---|
| G1 (required) | Completion message; move buttons disabled after the game ends | `browser-tests/completed-game.mjs` |
| G2 | Reload recovery; clear message when the hint service is unavailable | `browser-tests/g2-reload-and-hint-unavailable.mjs` |
| G3 | Space Station: Escape Protocol title, Mission Control label and pixel-art space theme | `browser-tests/g3-theme.mjs` |

Evidence for each gap is in [evidence/](evidence/).

## Project layout

| Path | What it is |
|---|---|
| `Rules/` | C# game rules (pure logic, no HTTP) |
| `Api/` | ASP.NET Core API, storage, hints client, telemetry |
| `Api/wwwroot/` | Browser page (HTML, CSS, JavaScript) |
| `Rules.Tests/` | Unit tests for the rules |
| `Tests/` | HTTP tests run by `run.py test` |
| `browser-tests/` | Browser tests for G1, G2, G3, the 3D view, keyboard and environment (V1) |
| `api-tests/` | Node HTTP test for the procedural 9×9 maps |
| `hint-server/` | Simulated hint server |
| `scripts/` | `run-browser-checks.sh` |
| `evidence/` | Command record, raw logs and the project plan |

## Limits

- No live AI model, no credentials, no deployment platform. Hints come from a simulated model.
- The 3D view was checked in Chrome 158 on a real GPU (AMD Radeon Vega, Mesa driver, hardware acceleration reported active by `chrome://gpu`). The frame rate measured was from an idle page and is not a benchmark. Other GPUs and browsers have not been tested. The headless SwiftShader runs are kept as a separate check. See `evidence/final-verification/README.md`.
- The supplied `rehearse` script waits for the 2D `.cell` grid to be visible, but the 3D view is the default and the 2D map is hidden. Under this layout that step fails unless the 2D map is shown first. See `evidence/final-verification/README.md`.
- The release workflow (Podman image, `release.py`) is not run yet. See the project plan.
