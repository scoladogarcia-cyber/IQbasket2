# IQBasket Tactics · handoff to the basketball tactical-analysis workstream

Status: V1 development foundation, derived from IQBasket2 V103 (main at 8e40607466d5be9521f440ccc15794b0b0c80c8b).
**Not a production feature:** this branch intentionally does not alter routes, permissions, entitlement mappings, Supabase, public deployment or existing sports records. The preview operates only on fictional local data and explicit JSON exchange, without subscriptions, remote calls or browser storage. Do not merge/deploy the production coach route until the gates below are satisfied.

## Research and decision
- Reference: https://x.com/ryotactics_hoop/status/2135939930698477883 (24 Dec 2026), read via indexed mirror https://www.teapawt.net/RYOTactics_hoop/status/2135939930698477883.
- Reference library: https://github.com/PabloCorso/tactical-board, MIT. Its reusable React adapter/board engine is useful technically, but IQBasket2 is native JS with Vite, not React. Implemented an original framework-free editor, without importing that code or adding a React runtime dependency.
- One reusable tactic model is the source of truth. A diagram is not a screenshot; preserve structured geometry, semantics, step ids and provenance. Playbooks, training, decision trees, scouting reports and Vision should reference that same model, not create duplicate copies or separate ontologies.
- A tactical recommendation is a coach-editable hypothesis, not a measured statistic. A video-derived movement is only a trace until semantically reviewed.

## What exists in this branch
| File | Responsibility |
|---|---|
| `domain/tactics/TacticsDocument.js` | V1 interchange schema; creation, checked edits, safe import/export, bounded data, DAG decisions, animation interpolation. |
| `domain/tactics/VisionTacticsAdapter.js` | Converts reviewed, calibrated Vision samples into reusable diagrams. |
| `views/tactics/TacticsCourt.js` | Original vector pitch and visual vocabulary (attackers, defenders, ball, cones, movement, pass, dribble and screens). |
| `views/tactics/TacticsStudio.js` | Local coach editor, library, ordered playbooks, alternate decision branches, sequence playback, coordinate/keyboard editing, file exchange. |
| `styles/tactics-studio.css` | Scoped, responsive and accessible styling. |
| `tools/tactics-preview/index.html` | Standalone demo on fictional, editable diagrams. |
| `tests/tactics-document-v1.mjs` | Domain tests: round trip, bounds, graph, version, references, interpolation and Vision ingestion. |
| `tests/tactics-studio-browser-v1.mjs` | Browser regression test on Chromium/WebKit. |
| `.github/workflows/tactics-studio-v1.yml` | CI for isolated browser and domain checks, if accepted and run. |

Run domain tests: `node --test tests/tactics-document-v1.mjs`.
Preview using a local static server from repo root: `python3 -m http.server 4173 --bind 127.0.0.1`, then open `http://127.0.0.1:4173/tools/tactics-preview/`. Nothing is synchronized; export the JSON before closing.
Browser tests: use Playwright installed in a development environment, with Chromium and WebKit browsers; then `node tests/tactics-studio-browser-v1.mjs` while that HTTP server is running.

## Interchange contract: IQBasket Vision ↔ Tactics
The workspace is `{schema:"iqbasket.tactics.workspace",version:1,plays,playbooks}`. Each play has id/title/type/court/notes/frames/edges and optional source. All coordinates are **metres**, x=0..15 from left sideline, y=0..14 (half) or 0..28 (full) from near baseline. Vision must normalize orientation and apply its already-existing court homography; never pass pixel coordinates into the tactics editor. Frame entity ids are anonymous stable roles, not roster ids, enabling movement interpolation; the ball appears at most once per frame. Edges connect forward in time, so branches terminate. Edges store conditions in human-readable text. Stable ids can link a reviewed diagram to training and scouting without identifying children.

The Vision adapter accepts a structured clip object, not raw video:
```json
{
  "reviewStatus":"approved",
  "coordinateSystem":"fiba-metres-v1",
  "clipId":"clip_123",
  "title":"Off-ball cut",
  "type":"scouting",
  "court":"half",
  "startMs":1500,
  "endMs":3500,
  "frames":[
    {"durationMs":1000,"entities":[{"roleId":"off_1","type":"attacker","label":"1","x":7.5,"y":9}]},
    {"durationMs":1000,"entities":[{"roleId":"off_1","type":"attacker","label":"1","x":5,"y":4}]}
  ]
}
```
Clip ids are opaque; resolve them through a local Vision session or authorized backend attachment only. For production, keep tracking confidence, raw visual observations, calibration/geometry and tactical interpretation separately. The adapter does not perform tracking, action detection, classification or AI. It must not be used as if it did.

## Production integration (next workstream)
1. Audit current branch, active tactical-analysis work and deployed schema before coding. Reuse existing taxonomy, teams/seasons/roster memberships, games, training sessions, Passport evidence, commercial licenses and authorized users. No data replacement or duplicate players. Existing V95 strict navigation and scoped read guards are the boundaries.
2. Product/UI: expose a single Táctica entry inside COACHES once enabled; use `index.js`, `services/LazyViewRegistry.js`, `views/LayoutView.js`, existing package navigation and strict route scope. Use central i18n ES/CA/EN/FR (preview strings currently Spanish). Scope to selected team-season; load lazily; avoid adding dependencies to initial bundle.
3. Data: additive migrations after verifying actual schema. Suggested tables: tactical_documents (team-season scope, id, type, status, version, optimistic revision, structured json), tactic_revisions (immutable history), tactical_playbooks and ordered entries, tactical_assignments (training/game refs), and reviewed tactical evidence references. Reuse existing foreign keys and membership model. Soft archive, audit log and idempotent imports. Do not authorize using a user-supplied scope or locally cached role. Validate JSON schema/limits on the trusted server; a browser validator is not authorization. No raw clip in diagram or client logs.
4. RBAC/actions: separately authorize VIEW_TACTICS, CREATE_TACTICS, EDIT_TACTICS, ARCHIVE_TACTICS, SHARE_TACTICS, IMPORT_TACTICS, EXPORT_TACTICS, REVIEW_TACTICAL_EVIDENCE, GENERATE_TACTICS_AI, MANAGE_TACTICS. Add them to the central permissions matrix and server resource-scoped RPC/RLS; check actual authenticated role, current active membership, approved season scope, account status and verified product entitlement. SUPERADMIN only via server-confirmed global privilege. Explicit deny to anonymous, cross-team-season, revoked staff, unauthorized players/families and non-entitled users. Shared read-only published plays should be a separate explicit permission and scope. No automatic propagation of private coaches' notes. Provide no direct table grants beyond least privilege.
5. Licensing: add TACTICS_BOARD, TACTICS_PLAYBOOK, TACTICS_INTELLIGENCE as capability codes, not hardcoded plan labels. Decide packaging/pricing with owner: board + playbook in coach tier, optional advanced intelligence with quotas, club-scoped reuse. Do not infer access from UI, role alone or localStorage. Server must return verified route/capability grants in existing V95 entitlement system. Off by default until applied and tested.
6. Persistence: implement authenticated repository/service with explicit authorization and revision locking, RLS, import/export, audit trail and error states. For offline drafts, explicitly isolate by authenticated user + team-season with protected local persistence and revocation/session switch handling. Never automatically upload, overwrite, or expose imported private information. Keep user-owned drafts portable JSON.
7. Tactical integration: use versioned play ids as references in training/scouting; log actual occurrences per game separately from intended play. Link reviewed evidence to tactical competence via the existing Passport model. Metrics should show sample counts, observed/not observed, confidence, definitions and denominators; do not observe a play based solely on a diagram.
8. Vision: remain fully offline with one fixed camera and manual correction; reuse calibrated tracking and tactical engine. Produce candidate play graphs from geometry/trajectories and evidence. Human reviews before materializing then imports via a scoped connector/draft; preserve source provenance; no classifier confidence claimed without validation on real labelled video.
9. AI: one service boundary independent of provider. Prefer deterministic library search/rules and optional locally run open model to avoid recurring dependency; no player personal data goes to an external model. Generate constrained candidate documents, validate schema and require coach edit/review. Do not treat generated suggestions as observed performance. Provide explicit cost/availability if cloud is ever offered; offline baseline must remain functional independently.
10. Exports: SVG + JSON available in preview. Add print PDF, PNG and optional rendered video (no copyrighted music) with editable context and clear provenance. Add player-friendly view, animate branching choices, preview on touch screen, ensure reduced motion and keyboard alternatives for all drawing tools.
11. Acceptance: domain, UI, browser/mobile, accessibility, RLS/permission and cross-account licensing tests; DB dry-run/additive migration backup, rollback and integrity check; compare legacy stats/training/play-by-play before/after; only deploy once tested and reviewed. Do not touch production until the coach product scope and server mapping are confirmed.

## Handoff message
Continue the ongoing basketball tactical-analysis / IQBasket Vision work using this same V1 document model, not a second tactical board. The IQBasket2 coach UI should own authoring and playbooks; Vision owns video detection, calibrated positions and tracking evidence; a Tactical Engine owns interpretation and reviewed classification. Do not merge a second schema or deploy a production route until permission and data-boundary gates are implemented. Keep historic data intact, preserve 100% offline Vision and avoid paid AI dependency. Use the branch/PR containing this document as the shared implementation reference.

## Verification at initial handoff
Eight domain tests passed locally on Node 24. Syntax checks passed for the editor and browser test. The local execution environment has no working browser binary, so Chromium/WebKit validation was prepared but not completed locally. No production data was consulted or changed.

## Integration checkpoint (28 Dec 2026)
See [IQBASKET_TACTICS_V1_INTEGRATION_STATUS.md](IQBASKET_TACTICS_V1_INTEGRATION_STATUS.md) for the actual pre-production implementation, audits, tests and remaining release gates.
