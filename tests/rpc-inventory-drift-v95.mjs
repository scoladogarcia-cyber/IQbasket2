import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const inventory=JSON.parse(readFileSync(new URL('../supabase/preflight/v95-rpc-inventory.json',import.meta.url),'utf8'));
const query=execFileSync(process.execPath,[fileURLToPath(new URL('../scripts/prepare-v95-rpc-drift-check.mjs',import.meta.url))],{encoding:'utf8'});
assert.match(query,/full join actual a using\(schema,name,args\)/);
assert.match(query,/is distinct from row\(a\.returns,a\.security_definer,a\.fingerprint,a\.auth_exec,a\.anon_exec\)/);
assert.match(query,/as drift_count/);
for (const row of inventory.functions) {
  assert.ok(query.includes(row.fingerprint),row.name);
}
for (const name of ['iq_core_ux_save_boxscore_correction','iq_v7_save_manual_boxscore']) {
  assert.equal(inventory.functions.find(r=>r.name===name).review,'REVIEW_REQUIRED');
}
assert.doesNotMatch(query,/^\s*(insert|update|delete|alter|drop|create|grant|revoke|truncate)\s/im);
console.log('V95_RPC_DRIFT_CONTRACT_OK');
