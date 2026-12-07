/** Emit metadata-only SQL; never connect to or mutate a database. */
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const inventory = JSON.parse(read('supabase/preflight/v95-rpc-inventory.json'));
const fields = ['schema','name','args','returns','security_definer','fingerprint','auth_exec','anon_exec'];
const seen = new Set();
const rows = inventory.functions.map(row => {
  const key = JSON.stringify([row.schema,row.name,row.args]);
  if (seen.has(key) || !/^[a-f0-9]{32}$/.test(row.fingerprint) ||
      !['public','iq_private'].includes(row.schema) ||
      fields.some(f => typeof row[f] !== (['security_definer','auth_exec','anon_exec'].includes(f) ? 'boolean' : 'string'))) {
    throw new Error('Invalid RPC inventory baseline: ' + key);
  }
  seen.add(key);
  return Object.fromEntries(fields.map(f => [f,row[f]]));
});
if (!rows.length) throw new Error('Empty RPC inventory baseline');
const baseline = JSON.stringify(rows).replaceAll("'", "''");
const current = read('supabase/preflight/20261207_commercial_rpc_inventory_v95.sql').trim().replace(/;$/, '');
console.log(`-- Read-only preflight. Zero rows in drift means no observed lexical-inventory drift, not security approval.
with expected as (
  select * from jsonb_to_recordset('${baseline}'::jsonb) as x(
    schema text,name text,args text,returns text,security_definer boolean,
    fingerprint text,auth_exec boolean,anon_exec boolean)
), actual as (
${current}
), drift as (
  select coalesce(e.schema,a.schema) as schema,coalesce(e.name,a.name) as name,
    coalesce(e.args,a.args) as args,
    case when e.name is null then 'NEW'
         when a.name is null then 'MISSING'
         else 'CHANGED' end as status
  from expected e full join actual a using(schema,name,args)
  where e.name is null or a.name is null or
    row(e.returns,e.security_definer,e.fingerprint,e.auth_exec,e.anon_exec)
    is distinct from row(a.returns,a.security_definer,a.fingerprint,a.auth_exec,a.anon_exec)
)
select (select count(*) from expected) as expected_count,
       (select count(*) from actual) as actual_count,
       (select count(*) from drift) as drift_count,
       coalesce((select jsonb_agg(to_jsonb(d) order by d.schema,d.name,d.args) from drift d),'[]'::jsonb) as drift;
`);
