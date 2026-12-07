# V95 experience rollout for all existing profiles

The production app enables the visual experience independently of strict commercial enrollment. The new presentation groups currently permitted routes into General, product workspaces and Account; shared routes occur once. Mobile quick links are excluded from More. Disabled and role-denied legacy links are not promoted. All existing route metadata, actual RBAC/ABAC guards, existing entitlement checks and database policies remain unchanged.

On the existing General dashboard, a responsive workspace hub links to the existing verified V95 dashboard where one is available, otherwise to an existing role-permitted route. The previous General dashboard remains below it, preserving existing workflows. No role is treated as evidence of a purchased license. Existing package-home gates remain unchanged, and strict mode takes precedence whenever separately activated. No backend migrations, payments, enrollments or data modifications are performed.

Visual rollback: set VITE_IQ_EXPERIENCE_V95=false at build time or revert this commit. Do not enable VITE_IQ_STRICT_NAVIGATION_V95 as part of the visual rollout.

Tests cover every existing role, route retention, shared route uniqueness, locked routes, verified home vs legacy fallback, mobile quick/drawer uniqueness and application wiring. Browser tests use synthetic role data; real authenticated production acceptance remains separate.
