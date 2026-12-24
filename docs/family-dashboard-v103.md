# V103 · Family-readable analytics and two valuation rates

- The General dashboard keeps its per-game ranking and shows a second,
  non-ranking normalization: total valuation × 40 / total recorded minutes.
  Current PIR/FIBA preference still applies. Sorting uses unrounded per-game values.
- IndividualProgressV94 carries the authorized team-season ID in each row.
  DecisionDashboardV101 checks actual participating records rather than all
  memberships. Multiple real contexts are not silently mixed; missing metrics
  remain missing. An empty second enrollment cannot block six-game trends.
- FamilyDashboardV103 is a pure projection of the existing authorized history;
  strengths and opportunities describe changes between the latest two three-game
  windows, not talent, causal claims or clinical recommendations.
- FamilyDashboardV103View renders a player portrait when available from trusted
  app storage, summary, participation, attendance, accessible graphics, and
  actionable family recommendations. Peer comparison and first/second halves
  are separate dialogs. Detailed analytics and the local assistant remain
  accessible. The anonymous peer API is invoked only on opening its view or
  preparing an authorized full-season PDF; no peer identity is returned.
- PDF preview uses ReportAccessPolicy and the existing ReportExporter, with
  authorized history re-read, export permission checked again before opening,
  and browser print/Save as PDF. No third-party model is used: deterministic
  evidence templates avoid external disclosure, costs and invented claims.
- Spanish/Catalan/English/French new copy lives in familyDashboardV103.js.
- No migration, deletion, write to historical sporting data, schema change or
  new permission. Existing individual/private backend and anonymous sample
  thresholds are preserved.
- Regression fixture: nine games (117 PIR, 198 minutes) plus an empty roster
  context; verify 13 PIR/game, 23.6 PIR/40, 4+5 split, recent trend, multi-context
  and missing data guards. Browser workflow tests Chromium/WebKit at mobile
  and desktop widths, lazy comparison, dialog navigation and export revocation.
