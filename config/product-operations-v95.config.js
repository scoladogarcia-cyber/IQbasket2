/** Proposed V95 product/operation capability contract. Not activated.
 * Existing role/resource checks and sensitive-data consent remain mandatory.
 * Operations for broad roster, team reports and training must not be used for
 * individual/family scopes. Missing operations are not implicitly licensed.
 */
export const PRODUCT_OPERATIONS_V95=Object.freeze({
  "TEAM_HOME": {
    "type": "TEAM",
    "products": [
      "TEAMS"
    ],
    "entitlement": "BASIC_STATS",
    "permission": "VIEW_DASHBOARD"
  },
  "COACH_HOME": {
    "type": "TEAM",
    "products": [
      "COACHES"
    ],
    "entitlement": "TRAINING_MANAGEMENT",
    "permission": "VIEW_DASHBOARD"
  },
  "TEAM_READ": {
    "type": "TEAM",
    "products": [
      "TEAMS"
    ],
    "entitlement": "BASIC_STATS",
    "permission": "VIEW_TEAM"
  },
  "ROSTER_READ": {
    "type": "TEAM",
    "products": [
      "TEAMS",
      "COACHES"
    ],
    "entitlement": "BASIC_STATS",
    "permission": "VIEW_ROSTER"
  },
  "GAME_READ": {
    "type": "TEAM",
    "products": [
      "TEAMS",
      "COACHES"
    ],
    "entitlement": "GAME_HISTORY",
    "permission": "VIEW_GAMES"
  },
  "GAME_CREATE": {
    "type": "TEAM",
    "products": [
      "TEAMS",
      "COACHES"
    ],
    "entitlement": "LIVE_GAME",
    "permission": "CREATE_GAME"
  },
  "GAME_EDIT": {
    "type": "TEAM",
    "products": [
      "TEAMS",
      "COACHES"
    ],
    "entitlement": "LIVE_GAME",
    "permission": "EDIT_GAME"
  },
  "GAME_DELETE": {
    "type": "TEAM",
    "products": [
      "TEAMS",
      "COACHES"
    ],
    "entitlement": "LIVE_GAME",
    "permission": "DELETE_GAME"
  },
  "GAME_QUICK": {
    "type": "TEAM",
    "products": [
      "TEAMS",
      "COACHES"
    ],
    "entitlement": "LIVE_GAME",
    "permission": "RECORD_QUICK_GAME"
  },
  "GAME_LIVE": {
    "type": "TEAM",
    "products": [
      "TEAMS",
      "COACHES"
    ],
    "entitlement": "LIVE_GAME",
    "permission": "RECORD_LIVE_GAME"
  },
  "BOXSCORE_READ": {
    "type": "TEAM",
    "products": [
      "TEAMS",
      "COACHES"
    ],
    "entitlement": "GAME_HISTORY",
    "permission": "VIEW_BOXSCORE"
  },
  "BOXSCORE_EDIT": {
    "type": "TEAM",
    "products": [
      "TEAMS",
      "COACHES"
    ],
    "entitlement": "LIVE_GAME",
    "permission": "EDIT_BOXSCORE"
  },
  "LINEUPS_READ": {
    "type": "TEAM",
    "products": [
      "TEAMS"
    ],
    "entitlement": "ADVANCED_ANALYTICS",
    "permission": "VIEW_LINEUPS"
  },
  "ADVANCED_READ": {
    "type": "TEAM",
    "products": [
      "TEAMS",
      "COACHES"
    ],
    "entitlement": "ADVANCED_ANALYTICS",
    "permission": "VIEW_ADVANCED_TEAM_STATS"
  },
  "HEATMAP_READ": {
    "type": "TEAM",
    "products": [
      "TEAMS",
      "COACHES"
    ],
    "entitlement": "ADVANCED_ANALYTICS",
    "permission": "VIEW_ADVANCED_PLAYER_STATS"
  },
  "COMPARATOR_READ": {
    "type": "TEAM",
    "products": [
      "COACHES"
    ],
    "entitlement": "BENCHMARKING",
    "permission": "USE_COMPARATOR"
  },
  "TRAINING_READ": {
    "type": "TEAM",
    "products": [
      "TEAMS",
      "COACHES"
    ],
    "entitlement": "TRAINING_MANAGEMENT",
    "permission": "VIEW_TRAINING"
  },
  "TRAINING_CREATE": {
    "type": "TEAM",
    "products": [
      "TEAMS",
      "COACHES"
    ],
    "entitlement": "TRAINING_MANAGEMENT",
    "permission": "CREATE_TRAINING"
  },
  "TRAINING_EDIT": {
    "type": "TEAM",
    "products": [
      "TEAMS",
      "COACHES"
    ],
    "entitlement": "TRAINING_MANAGEMENT",
    "permission": "EDIT_TRAINING"
  },
  "TRAINING_ARCHIVE": {
    "type": "TEAM",
    "products": [
      "TEAMS",
      "COACHES"
    ],
    "entitlement": "TRAINING_MANAGEMENT",
    "permission": "DELETE_TRAINING"
  },
  "TRAINING_IMPORT": {
    "type": "TEAM",
    "products": [
      "TEAMS",
      "COACHES"
    ],
    "entitlement": "TRAINING_MANAGEMENT",
    "permission": "IMPORT_TRAINING_ATTENDANCE"
  },
  "TEAM_REPORT": {
    "type": "TEAM",
    "products": [
      "TEAMS",
      "COACHES"
    ],
    "entitlement": "REPORT_EXPORT",
    "permission": "GENERATE_REPORT"
  },
  "TEAM_EXPORT": {
    "type": "TEAM",
    "products": [
      "TEAMS",
      "COACHES"
    ],
    "entitlement": "REPORT_EXPORT",
    "permission": "EXPORT_REPORT"
  },
  "AI_TEAM": {
    "type": "TEAM",
    "products": [
      "COACHES"
    ],
    "entitlement": "AI_INSIGHTS",
    "permission": "USE_AI"
  },
  "PLAYER_HOME": {
    "type": "PLAYER",
    "products": [
      "PLAYERS"
    ],
    "entitlement": "PLAYER_PASSPORT",
    "permission": "VIEW_DASHBOARD"
  },
  "FAMILY_HOME": {
    "type": "PLAYER",
    "products": [
      "FAMILIES"
    ],
    "entitlement": "PLAYER_PROFILE",
    "permission": "VIEW_FAMILY_WORKSPACE"
  },
  "PASSPORT_READ": {
    "type": "PLAYER",
    "products": [
      "PLAYERS",
      "FAMILIES"
    ],
    "entitlement": "PLAYER_PASSPORT",
    "permission": "VIEW_PLAYER_PASSPORT"
  },
  "PASSPORT_EXPORT": {
    "type": "PLAYER",
    "products": [
      "PLAYERS",
      "FAMILIES"
    ],
    "entitlement": "PLAYER_PASSPORT",
    "permission": "EXPORT_PLAYER_PASSPORT"
  },
  "PLAYER360_READ": {
    "type": "PLAYER",
    "products": [
      "PLAYERS"
    ],
    "entitlement": "PLAYER360",
    "permission": "VIEW_PLAYER_360"
  },
  "FAMILY_READ": {
    "type": "PLAYER",
    "products": [
      "FAMILIES"
    ],
    "entitlement": "PLAYER_PROFILE",
    "permission": "VIEW_FAMILY_WORKSPACE"
  },
  "FAMILY_ADVISOR": {
    "type": "PLAYER",
    "products": [
      "FAMILIES"
    ],
    "entitlement": "FAMILY_INSIGHTS",
    "permission": "VIEW_FAMILY_ADVISOR"
  },
  "NUTRITION_READ": {
    "type": "PLAYER",
    "products": [
      "PLAYERS",
      "FAMILIES"
    ],
    "entitlement": "NUTRITION_RECOVERY",
    "permission": "VIEW_NUTRITION"
  }
});
