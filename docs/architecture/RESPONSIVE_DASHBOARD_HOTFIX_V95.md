# V95 responsive dashboard hotfix

The workspace hub and season dashboard previously were sibling flex items in a horizontal main container. A blank-shell overflow test could pass even when real dashboard content forced the hub offscreen. The shell now has one bounded, vertically flowing content stack, with the hub above the dashboard. The real application no longer passes a duplicate dashboard-content-area id.

The compact module hub removes repetitive branding and introductory copy and uses two columns on mobile. General shows the six existing basic KPIs; the six existing advanced metrics are still available in an expandable panel when the V95 experience is active. Legacy embedded dashboards remain expanded. No metric, historical data, authorization, entitlement, or backend change is made.

Browser regression exercises actual rendered SeasonDashboardView inside the shell and checks geometry at 320, 390, 430, 768 and 1280 CSS pixels. It also tests advanced disclosure and unique content id. Module shell coverage checks layout with non-empty dashboard content, not just document scroll width.
