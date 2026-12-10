# P5 evidence index: Space Station: Escape Protocol

Label every supplied or offline trace as analysis; it cannot replace runtime evidence.
All runs below are local runtime runs unless marked otherwise. Paths are relative to `evidence/`.
Sample lines are copied from the raw logs in `evidence/raw/`.

| # | Acceptance criterion | Exact command(s) | Exit | Sample response / key lines | Evidence path | Limitations |
|---|---|---|---|---|---|---|
| 1 | Playable browser flow: East/East/South/South wins, score 10; UI and GET agree | `run.py rehearse --hint-mode success`; `scripts/run-browser-checks.sh` | 0 | `ok G1: game is won with score 10 (status=won, score=10)`; `ok G3: score is 10 after collecting the energy core (got "10")`; `ok browser: subsequent GET agrees: won, score 10` (rehearse) | raw/g1-g2-g3-space-after.txt, raw/space-rehearse-success.txt, raw/g1-after-rerun.txt | Browser checks run on Chromium via Playwright (local). Also run on the deployed candidate (see criterion 6). |
| 2 | Malformed, wall and after-completion actions rejected; status/code/requestId; unchanged GET; own test | `run.py test`; `dotnet test Rules.Tests`; `node browser-tests/completed-game.mjs` | 0 | `ok South into the wall returns 409`; `ok South into the wall: code ILLEGAL_ACTION`; `ok malformed JSON returns 400`; `ok unknown direction 'up' returns 400`; `ok GET after the wall equals the confirmed envelope`; G1: `move after completion: 409 GAME_COMPLETE`, `stored state unchanged` | raw/space-run-test.txt, raw/space-rules-test.txt (14 passed), raw/g1-before.txt (failing before), raw/g1-g2-g3-space-after.txt (passing after) | The own test is `browser-tests/completed-game.mjs` (G1, failing before the fix). The HTTP rejected-flow checks are supplied by the course. |
| 3 | Stop/restart with retained database; original ID; every field; explicit migration; New game vs deleting storage | `run.py rehearse` (restart check); `run.py serve` restarted on the same workspace; release re-sync | 0 | `ok restart: GET 131e97f2bdff4f6cbb396162424710e9 equals the last confirmed state`; release check: `ok prior session be14e1a3eb284b50bbd01250b46e6480 equals the retained envelope` | raw/space-rehearse-success.txt, raw/space-rehearse-timeout.txt; release logs (see handover, section 7) | Restart check is inside `rehearse` (API process stopped and started on the same database). A manual Ctrl+C and restart of `serve` has not been recorded as its own run; the owner should do it and add it here. Migration is explicit (`--migrate`); the migration output is in the release logs. |
| 4 | Hint success, validation and timeout fallback; authoritative state; no mutation; three human usefulness judgements | `run.py rehearse --hint-mode success`; `--hint-mode validation`; `--hint-mode timeout` | 0, 0, 0 | success: hint source model; validation: `hint: source is fallback (mode validation)`, `Fallback (simulated model answer failed validation): east is the first permitted direction`; timeout: `hint: source is fallback (mode timeout)`; all three: `hint did not change stored state` | raw/space-rehearse-success.txt, raw/space-rehearse-timeout.txt, raw/space-rehearse-validation.txt, raw/rehearsal-validation.json | Simulated model only; no live model. **Human usefulness judgements (three questions) are NOT recorded yet.** The learner must rate one or more hints and record it here. |
| 5 | Failed action requestId through .NET log and Grafana; response and stored state | `run.py telemetry --source <project> --workspace <new dir>` | 0 (PASS; the run was stopped with Ctrl+C) | `requestId of the failed action: req-ac293f9e6cff`; `GET after failure: {"position": {"x": 1, "y": 0}, "movesRemaining": 5, "score": 0, ...}`; `ok status 500`; `ok record with this requestId reached the data source`; `PASS request-filtered data-source check` | raw/telemetry-run-1.txt, grafana-request-view.png (Grafana screenshot, request `req-96fc4ca68653`, status 500, outcome rejected, traceId present) | The first run's output was in `~/p5-telemetry-1` (outside the repo). The screenshot was taken with Chromium, not by a person opening Grafana. The brief asks for a manual view: the learner should open Grafana themselves and record it. |
| 6 | Review, source commit, pipeline/image identity, configuration revision, ready Service action; restore known-good | `release.py init`, `pipeline` (x2), `select`, `sync`, `check` (x6); browser checks on the deployed URL | 0 for all steps | known-good image `localhost/academy-w5-api:known-good-a8e99ddb2b1e` (source commit `a8e99ddb2b1e…`, unchanged checkpoint); candidate image `localhost/academy-w5-api:known-good-866ea7af8052` (source commit `866ea7af8052…`, with G1-G3); `runtime image ID ...; ready True`; restore: `image localhost/academy-w5-api:known-good-a8e99ddb2b1e`, same volume; final: candidate selected; `PASS G1/G2/G3` on the deployed URL | raw/release-drill/ (all release steps, numbered 01-16; see commands.md, Round 4) | **Local reconcile, not Argo CD**: the classroom GitOps remote, Kubernetes cluster and Argo CD connection are facilitator-supplied and pending. **Independent review decision is NOT recorded yet** (a second learner must review the diff). The release label in the supplied source is "known-good" for both images, so health output cannot tell them apart. The first attempt selected the candidate before the known-good image (migration image recorded as the candidate's); it was kept as a record and superseded by the correct-order run. |
| 7 | This index, limitations and revisit plan | this file; `evidence/project-plan.md`; `evidence/commands.md` | n/a | n/a | evidence/evidence-index.md, handover.md, project-plan.md, commands.md | See the limitations column and the open items below. |

### Criterion 4: hint judgements (learner-recorded, success mode)

The hint text and position are copied from screenshots. The three answers and the comment are the learner's own judgements and must be filled in by the learner.

| # | Position and moves left | Hint given (as shown) | Fit | Permitted | Relevant | Comment |
|---|---|---|---|---|---|---|
| 1 | (0,0), 6 moves | "east – Simulated model: east moves you closer to the treasure." |yes: the start, and east is the first step toward the treasure  | yes: (1,0) is open| yes: the explanation is accurate and doesn't promise a win| says "treasure", which doesn't match the Space Station theme|
| 2 | (2,1), 3 moves, relic collected | "south – Simulated model: south moves you closer to the exit." | yes: one step from the exit, relic already collected| yes: the exit is open once the relic is collected| yes: "closer to the exit" is accurate| fits well|
| 3 | (0,1), 5 moves | "north – Simulated model: north moves you closer to the treasure." | yes: north is a valid route toward the treasure, though not the only good move| yes: (0,0) is open | yes: moving north does bring you closer to the treasure| the explanation is correct but generic; the hint model gives the same kind of answer each time |

Session IDs: hint 1 `bc1320d66f234699b542b061576974d6`; hint 2 `e5220e3f38d14308817ce6c72f9815fb`; hint 3 `a35d2a0c5afc40d9b595a46fc30f1dce`. Screenshots are in the learner's own record; not yet copied into `evidence/raw/`.

## Open items (cannot be completed by the tool; a learner must do them)

- [ ] Three human usefulness judgements on hints (criterion 4).
- [ ] Independent review of the owned diff by a second learner, with the review decision recorded (criterion 6).
- [x] Manual Grafana view opened by the learner (criterion 5). Learner-run, telemetry session `telemetry`: request ID `req-009efc9d34f6`, status 500, outcome rejected, traceId `d8a0d2cd80a1e789251cbd8d919f8c3f`, job `academy-w5-actions`, span status Error. Screenshot: `evidence/raw/grafana-manual-view.png` (Last 30 minutes, dashboard "Hint request evidence").
- [x] Manual stop and restart of `run.py serve` with the same session ID (criterion 3). Learner-run, `serve --hint-mode success` on the same workspace. Session ID `3b660e90c1124c66a12456b279ccda35`.

  | Field | Before restart (after two East moves) | After restart (Load session) |
  |---|---|---|
  | Session ID | `3b660e90c1124c66a12456b279ccda35` | same |
  | Position | (2,0) | (2,0) |
  | Moves remaining | 4 | 4 |
  | Score | 10 | 10 |
  | Energy cores collected | t1 | t1 |
  | Status | playing | playing |

  The terminal printed `Reusing retained database … restart/data/game.db` on the second start, so the same database was used. Screenshots: `evidence/raw/restart-01-new-game.png` (start, (0,0), 6 moves), `restart-02-after-east.png` ((1,0), 5 moves), `restart-03-after-east-east.png` ((2,0), 4 moves, score 10), `restart-04-after-restart.png` (after restart, same values). Result: all fields match, yes.
- [ ] Individual demonstration: each learner explains the request path and their own diff (see the P5 brief).
- [ ] Owner names replaced in `project-plan.md`.

## Final release choice after recovery

- Image: `localhost/academy-w5-api:known-good-866ea7af8052` (source commit `866ea7af8052…`, with G1-G3).
- Configuration revision: `4abfc79b6b57…` (the final select and sync, step 14 in `raw/release-drill/`).
- Restore revision used earlier in the drill: `1795c5f8e92b…` (known-good image, step 11).
- Individual revisit plan: each learner to name one practice need in the reflection section of the handover.
