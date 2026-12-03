# P5 Ancient Temple Escape: Phase 1 inspection and checklist

Status: planning only. No game code has been written. Based on the files in this copy
(prepared from the W5.10 checkpoint) and the P5 slide deck and learner manual.

## 1. What the starter provides (verified by reading)

| Area | File(s) | What it does |
|---|---|---|
| Rules (C#) | `Rules/Rules.cs`, `Rules/Models.cs` | Pure move logic: walls, edges, treasure, win/loss. Records, no HTTP. |
| Board contract | `Api/Contracts.cs` (`ReferenceBoard`), `fixtures/board-reference.json` | The one supported board: 3x3, wall (1,1), treasure t1 (2,0) value 10, exit (2,2), 6 moves. |
| Routes | `Api/Routes.cs` | `GET /api/boards/{id}`, `POST /api/sessions`, `GET /api/sessions/{id}`, `POST .../actions`, `POST .../hint`. |
| Storage | `Api/SqliteStore.cs`, `Api/GameDb.cs`, `Api/Migrations/`, `Api/MemoryStore.cs` | SQLite via EF Core, transaction around save, explicit migration. |
| Telemetry | `Api/Telemetry.cs`, `Api/TracedMemoryStore.cs`, `Api/Program.cs` | Action spans, request IDs, structured logs. |
| Hint path | `Api/HintClient.cs`, `hint-server/server.mjs`, `hint-server/treasure-rules.mjs` | Server loads state, calls simulated model, validates, falls back. |
| Browser | `Api/wwwroot/index.html`, `app.js`, `client.js`, `styles.css` | Plain board, direction buttons, hint button, state panel, error line. |
| HTTP tests | `Tests/Program.cs`, `Tests/FixtureSupport.cs` | Accepted flow, rejected flow, atomic save, run by `run.py test`. |
| Unit tests | `Rules.Tests/FixtureParityTests.cs` | Fixtures F01-F11 against the C# rules (xUnit). |
| Release | `Containerfile`, `gitops/`, `release.py`, `run.py` | Image recipe, GitOps templates, local reconcile. |
| Templates | `projects/p5/starter/*.md` | Project plan, evidence index, handover outline. |

Not supplied: a browser test for completed games, any completion or "game over" UI, disabled
move controls after the game ends, and an alternative-game adapter. Also not supplied: the
transcript `rough(1).txt` (it is not in the repo). The slide deck is a `.pptx`, not the `.pdf`
named in the brief; its text was read from the file.

## 2. Compatibility finding: the game design vs. the contract

The rules and API are fixed to the reference board. The routes call `ReferenceBoard.Value`
directly, and the hint server mirrors the same rules. The P5 brief says changing fixtures alone
does not adapt the integration to another game.

| Proposed design item | Compatible? | Reason |
|---|---|---|
| Grid map, four directions, walls block | Yes | Already the reference rules. |
| Collect relics, score, moves left | Yes | Already `treasures`, `score`, `movesRemaining`. |
| Win by reaching exit after collecting relics | Yes | Already the rule (exit AND all treasures). |
| Lose at zero moves | Yes | Already `status: lost`. |
| Hint = Explorer Guidance | Yes | Same endpoint; only the label changes. |
| New session / restart | Yes | `New game` already creates a new session. |
| Larger map, more relics, other move budget | **No** | Changes the contract; breaks F01-F11 parity, the HTTP runner, the hint server and the P5 win check (East/East/South/South = 10). |
| New API field names | **No** | Breaks the shared contract and the checker. |

**Recommendation (Phase 2 input):** Keep the reference 3x3 board, the boardId `reference`, and
all API field names. Make Ancient Temple Escape a theme and presentation layer: a new title,
temple styling, pixel art, and labels such as "Explorer", "Relic", "Temple Exit" and
"Explorer Guidance" in the UI only. Do not change board data.

This is a reskin of the supplied reference game. The brief says a different game needs a
facilitator-prepared adapter. **Action: ask the facilitator whether an alternative-game
adapter exists.** If not, record in the handover that this is the reference integration with a
new theme, and do not claim an independent game was integrated.

## 3. Candidate gaps (at most three; to agree with the team)

Gaps are candidates only. Owners and timeboxes are not yet assigned.

| # | Criterion (observable) | Current observation | Evidence path |
|---|---|---|---|
| G1 (user-visible, required) | When the game is won or lost, show a clear completion message and disable the four move buttons. A browser test plays E, E, S, S, sees "won" with score 10, then checks moves are disabled and a direct API action returns `409 GAME_COMPLETE` with unchanged stored state. | `app.js` only sets the status text; move buttons stay enabled after completion. Not yet run. | `evidence/g1-completed-game.md` |
| G2 (reload recovery) | After a page reload, the user can load the saved session ID and see the same state. Show a clear message when the hint service is unavailable (503). | Load-session exists; the 503 message path has no dedicated test. Not yet run. | `evidence/g2-reload-hint.md` |
| G3 (optional) | Theme-only change: rename the page and labels to Ancient Temple Escape with no change to API or data. | Not started. | `evidence/g3-theme.md` |

G1 is the required user-visible gap. G2 and G3 are optional.

## 4. Environment status

- Node 22.22.1: present (course pin 22.23.2; close enough to check, not identical).
- Python 3: present.
- .NET SDK: **missing**. Needed for `run.py test` and `rehearse`. Pin: 10.0.x (`global.json`).
- Podman: **missing**. Needed for W5.07-W5.09 telemetry and image builds.
- Playwright and Chromium: not checked yet; facilitator-installed per the brief.

No baseline test has been run. Nothing in this file is a pass.

## 5. Implementation checklist

- [ ] Install .NET SDK 10.0.x and Podman (needs your approval; system change).
- [ ] Ask facilitator: alternative-game adapter available? Hint server up?
- [ ] Baseline: `run.py test` and `run.py rehearse --hint-mode timeout` with exit codes saved.
- [ ] Agree gaps (G1 required) with owner and timebox in `projects/p5/starter/project-plan.md`.
- [ ] G1 failing-before: write the browser test first and record its failing output.
- [ ] G1 implement: `app.js`, `index.html`, `styles.css`; API unchanged.
- [ ] G1 passing-after; add HTTP test for `GAME_COMPLETE` with unchanged GET.
- [ ] Negative tests: malformed body, wall, after completion.
- [ ] Persistence: serve, create, move, stop, restart same ID, compare every field.
- [ ] Hint: success, validation, timeout; record three usefulness judgements separately.
- [ ] Telemetry: one failed requestId traced through the .NET log and Grafana.
- [ ] Release: `release.py init`, pipeline, select, sync, check; restore known-good.
- [ ] Evidence index, handover (11 parts), individual demo notes.
- [ ] Theme (G3 optional) in the same pass as G1 only if time allows.

## 6. Architecture (as supplied, unchanged)

```
browser (wwwroot: app.js) --HTTP JSON--> ASP.NET Core API (Routes.cs)
                                            |  rules: Rules.cs (pure C#)
                                            |  storage: SqliteStore -> EF Core -> SQLite (GAME_DB)
                                            \--HTTP--> hint server (simulated model; trusted state only)
```

Preserved boundaries: client never sends authoritative state; server loads the session before
each action; a failed save is rolled back; hints never apply an action.
