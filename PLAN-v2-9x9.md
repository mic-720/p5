# Ancient Temple Escape: revised plan for a 9×9 game (for review)

Status: PLAN ONLY. No implementation started. Estimates are rough and need the team's review.
Builds on [PLANNING.md](PLANNING.md) (Phase 1 inspection).

## 1. Environment check (verified)

| Item | Result |
|---|---|
| .NET SDK | **Not installed**. `dotnet` is not on PATH. `~/.dotnet` has only a `corefx` folder, not an SDK. |
| Node.js | 22.22.1 present (course pin 22.23.2). |
| Python 3 | Present. |
| Podman | **Not installed**. |
| Playwright + Chromium | Not checked; facilitator-installed per the brief. |
| Baseline tests | **Not run** (no .NET). Nothing is verified as passing. |

## 2. What must change for a 9×9 game

Every place below currently hard-codes the reference 3×3 contract. Files are relative to this copy.

| Layer | File(s) | Change needed | Risk |
|---|---|---|---|
| Board data | `Api/Contracts.cs` (`ReferenceBoard`), `fixtures/board-reference.json` | New 9×9 board (walls, relics, traps, exit, start, moves). | Low |
| C# models | `Rules/Models.cs` | Add `Trap` and a relic-required count. Keep records, keep camelCase JSON. | Low |
| Rules engine | `Rules/Rules.cs` | Trap behaviour; "exit only after all required relics"; keep pure and immutable. | Medium: the win rule must still pass tests. |
| Rules tests | `Rules.Tests/FixtureParityTests.cs` | Replace or extend F01–F11 with 9×9 fixtures. | Medium |
| Shared fixtures | `fixtures/*.json` (14 files) | Shared with the W2–W4 course contract; do not edit in place. Add a new fixture set. | Medium: it is course-wide. |
| API routes | `Api/Routes.cs` | Board id, and maybe a `GET` that shows the map. The action shape stays the same. | Low |
| Persistence | `Api/SqliteStore.cs`, `Api/GameDb.cs`, `Api/Migrations/` | Stored `StateJson` changes shape. New migration needed; existing rows from the reference board must be handled. | Medium: explicit migration is required. |
| Hint server | `hint-server/server.mjs`, `hint-server/treasure-rules.mjs` | This is a second copy of the rules in JavaScript. It must be updated to match the C# rules, or the hint validation will reject correct advice. | **High**: two rule engines must agree. |
| Browser | `Api/wwwroot/app.js`, `index.html`, `styles.css` | 9×9 grid, pixel-art style, trap display, relic list, completion message, disabled controls. | Low–medium |
| HTTP runner | `Tests/Program.cs`, `Tests/FixtureSupport.cs` | Hard-codes East/East/South/South = score 10 and F01–F11. Needs a new accepted and rejected flow. | **High**: the supplied acceptance check fails on the new game. |
| Browser checker | `browser/rehearse.mjs` (under `assets/integrated-release`) | Hard-codes the reference game. | **High** |
| Telemetry | `Api/Telemetry.cs`, `Api/Program.cs` | Low change; tags may mention the board. | Low |
| Deployment | `Containerfile`, `gitops/` | Board is in code, so no change. Image must be rebuilt. | Low |

## 3. The main decision: which path?

The P5 brief says a different game needs a **facilitator-prepared adapter**. It also says that
without one, you use the reference integration and do not claim your own game was integrated.

| Option | What it means | Effort (rough) | Facilitator needed? | Trade-off |
|---|---|---|---|---|
| **A. Reference contract, theme only** | Keep 3×3 and the acceptance tests. Rename labels and restyle. | ~1 day | No | Meets the brief. Does **not** give the 9×9 game you asked for. |
| **B. Facilitator adapter** | Ask for an alternative-game adapter (browser, routes, rules, hint, fixtures). Build the 9×9 game against it. | Depends on the adapter. | **Yes, required** | This is the brief's intended route. Not available until the facilitator confirms. |
| **C. Fork the contract ourselves** | Change the rules, API, hint server, HTTP tests, browser checker and migrations to 9×9 without a facilitator. | Likely 3+ days of work. Too large for the 540-minute P5 window on its own. | No | Breaks the supplied acceptance (East/East/South/South = 10). Evidence needs redefining, and the instructor must accept it. |

**My recommendation:** ask the facilitator now (Option B). In parallel, work on the Option A theme
work so something playable is always committed. Do not start Option C unless the facilitator agrees
to a changed acceptance test.

## 4. Proposed phases and tasks (for Option B or C)

Times are rough. The 540-minute P5 timebox is the hard limit.

| # | Task | Depends on | Acceptance criterion | Est. |
|---|---|---|---|---|
| 0 | Confirm path with facilitator; install .NET SDK 10 | Facilitator reply; your approval | `dotnet --version` prints 10.0.x | 30 min |
| 1 | Baseline run: `run.py test` and `rehearse --hint-mode timeout`; save exit codes | 0 | Exit codes and log lines recorded | 30 min |
| 2 | Finalise game contract (board, trap rule, relic count, move budget) in a doc | Decision on trap rules (below) | Doc lists every rule and a sample win and loss | 60 min |
| 3 | Write failing tests first: rules (trap, duplicate relic, exit before relics, move after completion) | 2 | Tests fail with the expected message, output saved | 90 min |
| 4 | Implement C# rules and models | 3 | Rules tests pass; output saved | 120 min |
| 5 | API and persistence: new board, migration, restart test | 4 | HTTP test and restart test pass | 120 min |
| 6 | Hint server: port the rules to JavaScript and validate hints | 4 | Hint success, validation and timeout gates pass | 90 min |
| 7 | Browser UI (9×9, pixel art, status, completion message, disabled controls) | 5 | Browser test passes; UI and GET agree | 150 min |
| 8 | Telemetry check: one failed requestId in the log and Grafana | 5 | Evidence file with requestId | 60 min |
| 9 | Release: init, pipeline, select, sync, check; restore known-good | 5, 7 | Pipeline passes; restore works; DB kept | 90 min |
| 10 | Documentation and evidence index; handover | all | `evidence-index.md` and `handover.md` complete | 90 min |

Total rough estimate: **~17 hours** of focused work. That is well over the 540-minute P5 window,
so the scope needs negotiating with the facilitator (the brief allows at most three gaps).

## 5. Decisions I need from you

1. **Path:** A, B or C? (My recommendation: B, with A as the fallback.)
2. **Trap behaviour**, if we build traps. Choose one:
   - a. Trap costs an extra move, and the relic is still collectable.
   - b. Trap sends the explorer back to the start.
   - c. Trap ends the game (loss).
3. **Map and move budget:** do you want me to design the layout in Phase 2, or do you have a layout?
4. **Team and owners:** who owns each task above? P5 requires each learner to own a named contribution.

## 6. Risks to the P5 requirements

- The supplied acceptance (East/East/South/South = score 10) cannot pass on the 9×9 game. Any
  change to that check must be agreed with the instructor and recorded as an adapted criterion.
  Do not drop it silently.
- The hint server holds a second rules engine in JavaScript. Two engines that disagree will cause
  false validation failures. Keep the two in step with shared fixtures.
- The stored state in SQLite changes shape. Use an explicit migration and keep the retained
  database; do not reset storage to hide a problem.
- Without .NET, no test can be run. Everything in this plan is unverified until Task 1 passes.
- The brief says not to add unnecessary technologies. The plan adds none beyond the supplied stack.
