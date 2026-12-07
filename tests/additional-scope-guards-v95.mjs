import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const sql=readFileSync(new URL("../supabase/drafts/20261207_scoped_read_guards_v95.sql",import.meta.url),"utf8");
const inventory=JSON.parse(readFileSync(new URL("../supabase/preflight/v95-rpc-inventory.json",import.meta.url),"utf8"));
for(const [name,scope] of [["iq_v13_game_play_state_snapshot","commercial_game_gate_v95('GAME_READ',p_game_id)"],["iq_v61_game_capture_rebase_status","commercial_game_gate_v95('GAME_LIVE',p_game_id)"],["iq_v57_resolve_training_players","commercial_team_gate_v95('TRAINING_EDIT',p_team_season_id)"]]){
 const start=sql.indexOf("CREATE OR REPLACE FUNCTION public."+name+"("),end=sql.indexOf("$function$;",start);
 assert.ok(start>=0&&end>start);
 assert.ok(sql.slice(start,end).includes(scope));
 const row=inventory.functions.find(r=>r.name===name);
 assert.equal(row.review,"STAGED_EXPLICIT_GUARD");
 assert.ok(sql.includes(row.fingerprint));
}
assert.ok(sql.includes("commercial_player_game_gate_v95(p_game_id,ps.player_id)"));
console.log("V95_ADDITIONAL_SCOPE_GUARDS_CONTRACT_OK");
