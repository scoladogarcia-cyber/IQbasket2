# Four package dashboards V91 — integration candidate

This branch replaces the link-only package home with a common responsive shell and four independent read projections. General navigation, existing data entry, PBP and all database schemas remain untouched.

- `domain/commercial/PackageDashboardMetrics.js`: strict team-season and date selection, null-aware projections, canonical BoxScoreCalculator and StatsEngine reuse, confirmed attendance only.
- `services/commercial/PackageDashboardService.js`: existing authenticated resource scope plus separate functional permission per package; no new grants. Team/player data use the authorized active DataStore projection; coach data read existing RLS-protected training rows in pages with an explicit overflow error. Family uses only the existing relationship/entitlement-checked RPCs; unknown/unlinked player is rejected. Player passport requires existing server snapshot authorization.
- `views/commercial/PackageHomeView.js`: four KPI views, selectors, responsive trend rows, scoped quick links, escaped dynamic text and stale-request guard.
- `locales/packageDashboardsV91.js`: ES, CA, EN, FR new UI copy.
- `tests/package-dashboard-metrics-v91.mjs` and `tests/package-dashboards-v91-browser.mjs`: pure calculation and deterministic browser/permission tests; wired into existing package workflow.

## Release blockers / scope still incomplete
Do NOT merge or deploy as a complete approved release until verified:
1. Existing package policy still exposes package routes to admin/superadmin only. A trusted server-side product entitlement snapshot, independently licensed beneficiaries and backend commercial operation guards remain separate work. Never derive a subscription from a client role or grant a new role just to show a dashboard.
2. Family uses verified linked-player directory; admins without a valid link see an empty state rather than gaining access. Family career totals are explicitly lifetime; date filters affect only recent RPC records (bounded history). Complete authorized season/date family aggregation and calendar/objectives require separate server work.
3. Coach dashboard currently team-season scoped; no independent coach ownership or invitations, no new evaluations, and no reliable per-area workload yet. Player profile uses authorized current-season data; no fabricated skills/objectives or self-reports. Team net rating remains unknown without verified rival possessions; detailed maps/quintets are existing links, not inline widgets.
4. Actual authenticated staging/production-like read checks, complete role/license/resource denial matrix, historical snapshot verification, and regression of all existing workflows are still required. The branch performs no writes to sporting tables and no migration. No database backup claimed or performed.
5. The complete release should integrate all four dashboards together, not merge this candidate alone merely because fixture tests pass.

Rollback before release: discard/revert the branch, leaving main and the database untouched.
