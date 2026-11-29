# Four package dashboards V91

All four package home routes use a responsive common shell with independently scoped read services. Existing General navigation, statistical calculations, data entry and historical rows are preserved.

## Files and responsibilities
- `domain/commercial/PackageDashboardMetrics.js`: played-state, team/season/period isolation, canonical PIR/FIBA and shot-map engine reuse, observed lineups, attendance and confirmed modality, objective cycle projection.
- `services/commercial/PackageAccessService.js`: contextual RBAC plus server-side existing entitlement check (advanced analytics, training management, player passport, family profile). Admin navigation remains available for internal rollout; global superadmin data review is explicitly verified by the existing backend RPC, not inferred from local state. Family always requires a real linked beneficiary and a license.
- `services/commercial/PackageDashboardService.js`: read-only scoped data, paginated event/lineup/training evidence, multi-context sessions registered by current coach; own-player identity constraint. No broad or synthetic fallback on denied access.
- `services/family/FamilyWorkspaceService.js`: complete family period read via V91 RPC, without mixing career totals and date-filtered data.
- `views/commercial/PackageHomeView.js`: responsive views, period/player filters, family team-season filter and agenda, coach cross-context selector, shot charts, recorded lineups, shared goals and authorized quick links.
- `index.js`, `views/LayoutView.js`, `domain/commercial/PackageNavigationPolicy.js`: connect server-verified capabilities to route/menu presentation without removing existing legacy routes.
- `locales/packageDashboardsV91.js`: ES/CA/EN/FR.
- `supabase/migrations/20261129102344_package_dashboard_family_period_v91.sql`: applied additive private read helper plus public security-invoker wrapper; authenticated only; checks verified child relation and separate feature entitlement; transactional unauthorized and real-link smoke checks. Ready copy documents the rollout. No sports-table or subscription mutations.
- `tests/package-dashboard-metrics-v91.mjs`, `tests/package-dashboards-v91-browser.mjs`: calculation, scope, unknown values, four languages, phone/tablet/desktop, family filters and denied resources. Existing package workflow runs both. Family passport browser runner pinned to Ubuntu 24.04 to retain Playwright 1.55 compatibility.

## Production data verification
Before and after additive migration, five table fingerprints matched exactly: games 33; game_events 3181; player_game_stats 358; training_sessions 39; training_participants 348. This is an integrity comparison, not a full database backup. Public endpoint is SECURITY INVOKER and anonymous execution is revoked. Supabase security advisors reported no lint referencing V91.

## Explicit limits and release conditions
- The existing commercial catalog still has only FAMILY_FREE as an active subscription; paid plans are drafts. No plans or grants are activated. Dashboard capability gating reuses the existing entitlements; future separate paid SKUs and a coach-specific billing subject need commercial approval and schema work. Existing shared module authorization stays intact.
- Cross-context coach view counts sessions *registered by* that authenticated coach, not sessions inferred to have been led by them. Standalone coaches with no team-season context still need a new workspace model and invitation workflow; current training tables require team_season_id.
- Net rating is unknown where opponent possession evidence cannot be verified. Existing source statistics are not overwritten or extrapolated. Shot charts only show actual coordinates; lineups only use recorded five-player data. Goals use the current cycle, not inferred percentages of talent.
- Existing general dashboard stays unchanged. The four package views share one release; only merge after current-head regression and actual authenticated verification. Do not claim that fixture tests constitute a production login smoke test.
