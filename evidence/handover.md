# Handover: Space Station: Escape Protocol (Week 5 release)

Written for an engineer who has not seen this project. Commands assume the setup in
[README.md](../README.md). Replace `<home>` and any personal paths with your own.
Do not add credentials, kubeconfig or private environment records to this document.

## 1. Purpose and controls

An astronaut must collect the energy core and reach the emergency escape pod before the moves run out.
The browser only sends actions and shows what the server confirms. The server decides every move
and keeps the record.

| Control | What it does |
|---|---|
| New mission (button "New game") | Creates a new session with a new ID. The old session stays in storage. |
| Load session | Loads a session by its ID. |
| Four direction buttons | Send one move. Disabled after the game ends or while a request is in flight. |
| Ask Mission Control (hint) | Asks for one permitted move. A hint never moves the astronaut. |
| Fail next save (checkbox) | Training only. Needs `TRAINING_FAILURES=1`; makes the next save fail after writing. |

The board is the 3×3 course reference board: start (0,0), barrier (1,1), energy core (2,0) worth 10,
escape pod (2,2), 6 moves. Winning East, East, South, South gives score 10.

## 2. Architecture

```
browser (Api/wwwroot: app.js, client.js) --HTTP JSON--> ASP.NET Core API (Api/Routes.cs)
                                                          |  rules: Rules/Rules.cs (pure C#)
                                                          |  storage: SqliteStore -> EF Core -> SQLite (GAME_DB)
                                                          \--HTTP--> hint server (hint-server/; simulated model)
```

- The client never sends its own state. The server loads the session before each action.
- A save runs in a transaction; if it fails, nothing is committed and the client keeps the last confirmed state.
- A hint is read-only. It cannot apply a move.

## 3. API examples (captured from a local run)

Full captured output: [raw/api-samples.txt](raw/api-samples.txt).

| Request | Status | Body (abridged) |
|---|---|---|
| `POST /api/sessions` `{"boardId":"reference"}` | 201 | `{"sessionId":"6c3a…","boardId":"reference","state":{"position":{"x":0,"y":0},"movesRemaining":6,"score":0,"collected":[],"status":"playing"},"id":"6c3a…"}` plus `Location` header |
| `POST …/actions` `{"type":"move","direction":"east"}` | 200 | state with `"position":{"x":1,"y":0}`, `"movesRemaining":5` |
| `POST …/actions` south into the barrier | 409 | `{"code":"ILLEGAL_ACTION","message":"Move rejected; confirmed state is unchanged.","requestId":"req-b351d457537d"}` |
| `POST …/actions` malformed JSON | 400 | `{"code":"INVALID_REQUEST","message":"Expected { \"type\": \"move\", \"direction\": \"north|east|south|west\" }.","requestId":"req-65cadb3042ff"}` |
| `GET /api/sessions/{id}` | 200 | the same envelope as the last confirmed action |
| `POST …/hint` | 200 | `{"hint":{"action":{"type":"move","direction":"east"},"explanation":"…"},"source":"model","requestId":"req-17d4…"}` |
| `GET /health` | 200 | `Healthy` (503 if the database schema is missing) |

Every error body has `code`, `message` and `requestId`. The same ID is in the `X-Request-Id` header.
Every response has `X-Lab-Release` and `X-Lab-Environment` headers.

Other codes the API uses: 404 `NOT_FOUND` (unknown session or board), 409 `GAME_COMPLETE` (move after the
game ends), 500 `SAVE_FAILED`, 503 `HINT_UNAVAILABLE` (hint service is down; state unchanged).

## 4. Startup and tests

Setup (once per terminal, from the course folder; see README):

```bash
export PATH="$HOME/.dotnet:$PATH"
export W5_PACKAGE="$PWD/assets/integrated-release"
export W5_ATTEMPT="$(mktemp -d)"
cd p5-academy-game
```

| Purpose | Command | Passing result |
|---|---|---|
| Run the game | `python3 "$W5_PACKAGE/run.py" serve --source "$PWD" --workspace "$W5_ATTEMPT/game" --hint-mode success` | "Serving" line; open http://127.0.0.1:5055/ |
| Rules unit tests | `dotnet test Rules.Tests/Rules.Tests.csproj -c Release` | `Passed! … Total: 14` |
| HTTP tests | `python3 "$W5_PACKAGE/run.py" test --source "$PWD" --workspace "$W5_ATTEMPT/http"` | `PASS run.py test`, exit 0 |
| Rehearsal (HTTP + browser + hint + restart) | `python3 "$W5_PACKAGE/run.py" rehearse --source "$PWD" --workspace "$W5_ATTEMPT/rehearse" --hint-mode success` | `PASS rehearsal`, exit 0 |
| Browser checks G1–G3 | `W5_BROWSER_DIR="$W5_PACKAGE/browser" bash scripts/run-browser-checks.sh` | three `PASS` lines, exit 0 |
| Telemetry (Grafana) | `python3 "$W5_PACKAGE/run.py" telemetry --source "$PWD" --workspace "$W5_ATTEMPT/telemetry"` | `PASS request-filtered data-source check`; Ctrl+C to stop |

Each `--workspace` must be a new path. The tool refuses a folder that already has data.
Browser checks need Playwright and Chromium installed in `$W5_PACKAGE/browser` (`npm ci` and
`npx playwright install chromium`).

## 5. Simulated hint modes

The hint server uses a simulated model. No live AI model, provider key or credential is used.

| Mode | What happens | Gate it proves |
|---|---|---|
| `success` | The simulated model's answer passes validation. Source: `model`. | A valid answer is returned. |
| `validation` | The model's answer fails validation. The server falls back to the first permitted direction in N, E, S, W order. Source: `fallback`. | Invalid model output is replaced by a permitted move. |
| `timeout` | The model does not answer in time. Same fallback. Source: `fallback`. | A slow model cannot block the player. |

A hint is advice only. The check in every mode confirms the stored state is unchanged afterwards.
The hint server is separate from the game: stopping it gives 503 `HINT_UNAVAILABLE`, not a timeout.

Limitation: the explanation text from the hint server still says "treasure" and "exit" (for example
"closer to the treasure"), because that server is supplied course code. The page wording is Space Station.

## 6. Identities (synthetic, for this release)

| Item | Value |
|---|---|
| Known-good source commit (unchanged checkpoint) | `a8e99ddb2b1e…` |
| Known-good image | `localhost/academy-w5-api:known-good-a8e99ddb2b1e` (image ID `6cfb2a71…`) |
| Candidate source commit (with G1–G3 browser changes) | `866ea7af8052…` |
| Candidate image | `localhost/academy-w5-api:known-good-866ea7af8052` (image ID `dc7cf5bb…`) |
| Final configuration revision | `4abfc79b6b57…` (selects the candidate image) |

The release label inside the supplied source is `known-good` for both images, so the health output
does not tell them apart. Use the image name and the image ID to tell them apart.

## 7. Retained directory and reset semantics

- Game data is kept in a database file in the workspace (`data/game.db`) for local runs, and in a
  retained volume (`academy-w5-rel-…-data`) for release runs.
- Running `serve` again with the same `--workspace` reloads the same sessions. This is the retained restart.
- **New game** creates a new session. It does not delete anything.
- **Never delete the storage folder or volume to reset the game.** Deleting it removes every player's
  progress. For a fresh start, use a new workspace path.
- Restoring an older image does not roll back data. The schema and the migration step are fixed.

## 8. Migration assumptions

- The database schema is created by an explicit migration (`InitialSessions`), run with `--migrate`.
  The server does not change the schema on start-up.
- The release flow runs the migration in an init step before the app starts. It reports
  "Applied migrations" on the first run and "No pending migrations" on later runs.
- Both known-good and candidate images use the same schema, so restoring one does not require a
  database change.
- Note for the first selection: the migration image is set by the first `select`. Select the
  known-good image first, then the candidate. Otherwise the migration image recorded is the candidate's.

## 9. Restore commands

From the release workspace (see the release tool's help: `python3 "$W5_PACKAGE/release.py" --help`):

```bash
python3 "$W5_PACKAGE/release.py" select --workspace "$RELEASE_WS" --image localhost/academy-w5-api:known-good-a8e99ddb2b1e
python3 "$W5_PACKAGE/release.py" sync   --workspace "$RELEASE_WS"
python3 "$W5_PACKAGE/release.py" check  --workspace "$RELEASE_WS"
```

Then record the final choice (image and configuration revision) in `evidence/evidence-index.md`.
To return to the candidate, select the candidate image, sync and check again.

Limitation: `sync` is a **local reconcile**, not Argo CD. The classroom Git remote, Kubernetes cluster and
Argo CD connection are facilitator-supplied and were not available. The Service step is therefore local.

## 10. Request-ID diagnosis

1. The browser shows an error such as `ILLEGAL_ACTION: Move rejected … (request req-…)`. Copy the request ID.
2. Search the server log (`api.log` in the workspace) for that ID.
3. Find the action record in `action-spans.jsonl` (status, outcome, `traceId`, duration).
4. Open the Grafana dashboard "Hint request evidence" and type the request ID in the Request ID box
   (last 15 minutes). Grafana reads the same records from Loki.
5. Check the stored state with `GET /api/sessions/{id}`. For a rejected action it must equal the
   last confirmed state.

Worked example: request `req-96fc4ca68653` (telemetry run) shows status 500, outcome rejected, with a trace ID.
The screenshot is [raw/grafana-request-view.png](raw/grafana-request-view.png).

## 11. Limitations and follow-up owners

| Limitation | Owner (to confirm) | Next step |
|---|---|---|
| Release sync is local, not Argo CD | facilitator | Run `sync` against the classroom remote when it is available. |
| Hint explanations say "treasure" and "exit" (supplied hint server) | team, with facilitator | Decide whether to change the supplied hint server text. |
| Release label is `known-good` for both images | team | Set the label from the candidate build if the course allows it. |
| Human usefulness judgements on hints not recorded | learner-01 (to confirm) | Rate three hints and record them in the evidence index. |
| Independent review of the owned diff not recorded | second learner (to be named) | Review the three browser files and record the decision. |
| Manual Grafana view and manual serve restart not recorded | learner-01 (to confirm) | Do both and add them to the evidence index. |
| Public repo history contains a personal path in an early commit | learner-01 (to confirm) | Decide whether to rewrite history; see project notes. |
