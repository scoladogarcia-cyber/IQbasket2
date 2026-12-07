# V95 Essential & Modular — staged implementation

## Commercial model
Independent cumulative products TEAMS, COACHES, PLAYERS, FAMILIES; shared sports entities remain single-source. A purchase is a product grant, not a role or generic entitlement. Essential/advanced presentation is independent of payment and cannot grant additional access. Global superadmin is verified on the server; a club administrator is scoped and does not inherit global licenses.

## Current audit
- PackageNavigationPolicy keeps a LEGACY fallback for empty/failed package lists and a LICENSED remainder of unrelated legacy routes.
- PackageAccessService derives IDs from individual capability entitlements; these are not proof that independently purchasable products were contracted.
- LayoutView has a separate mobile bottom bar and only partial role filtering; route checks in index.js cover package homes but not a complete commercial route boundary.
- Current package home links use role checks, not explicit product grants.
- The existing commercial catalog marks independent coach licenses DESIGN_REQUIRED. Do not equate role or plan code with a purchase.

## Implemented foundation (not activated)
StrictLicenseNavigationV95 accepts an authenticated, resource-scoped server snapshot with status VERIFIED, explicit active product grants (packageId, active, homeAllowed, routeKeys), globalSuperadmin, systemRouteKeys, operationalRouteKeys. Product route keys intersect the existing catalog. Only a verified global superadmin sees all products. Single product is flattened; multi-product shared routes appear once in General. Zero, expired, unknown, unverified or unavailable grants do not fall back to legacy access. Existing metadata is preserved, disabled links excluded. This is a presentation policy, not authorization. Tests cover all 16 combinations, duplicates, denial, admin, and failures.

The existing policy remains the default until server-backed grants and the following migration/acceptance steps are complete. No production DB, payment, subscriptions or data are changed.

## Integration required before release
1. Add explicit product purchase identity and beneficiary grants on server, scoped to user, club/team/season/player, with active/expiry/revocation. Preserve current free entitlements and existing customer access using a reviewed grandfathering mapping (never infer purchases). Self-only snapshot must use auth.uid() and existing RBAC/ABAC; fail closed, invalidate on identity, team, season, or subscription change. Keep existing billing provider independent.
2. Enforce commercial capability AND effective permissions on backend/RPC/RLS and operation-level write actions. Verify direct URLs, API calls, exports, AI quotas and cross-tenant access. Family access is linked-child only and requires authorization; team licenses never allow accessing unrelated players. No historical data deletion on lapse.
3. Adapt index.js, LayoutView, bottom navigation, package home shortcuts, links, direct route guards and account/no-license landing to a single access model. Avoid old dashboard exposing content. Display at most five mobile shortcuts chosen from allowed routes, with rest in menu. Global admin sees all allowed routes; ordinary scoped admin follows grants. Review shared route ownership (including player-scoped game history vs team game management).
4. Essential dashboard by profile: three to four verified KPIs, evidence-linked observations with coverage and period, clear next action. Family/player focus on own progress; no peer rankings. Preserve season comparisons and detailed graphs in expandable Advanced. Coach team result/attendance/pending reviews; use observed counts only, distinguish missing from zero. Localize ES/CA/EN/FR.
5. Quick match entry and training entry reuse existing controllers and write paths. Progressive capture, autosave/validation and no fabricated boxscore or PBP; reporting and AI only within entitled, authorized scope. Keep offline capture and historical data intact.
6. Test all 16 product combinations, expired/no license/backend unavailable, multiple resource grants, account/role switching, mobile/desktop, routes, backend denial, RLS, regression of existing stats, games, PBP, training and individual progress. No merge or deploy before tests and controlled migration review.

## Rollback
This branch is additive and isolated. Until activation no production behavioral changes. Migration must be additive with verified rollback and backup. Disable strict rollout if verified compatibility fails; do not convert an unavailable snapshot into full commercial access.
