import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PRODUCT_OPERATIONS_V95} from "../config/product-operations-v95.config.js";
const sql=readFileSync(new URL("../supabase/drafts/20261207_product_operations_v95.sql",import.meta.url),"utf8");
for(const [id,r] of Object.entries(PRODUCT_OPERATIONS_V95)){
 const row="('"+id+"','"+r.type+"',array["+r.products.map(p=>"'"+p+"'").join(",")+"],'"+r.entitlement+"')";
 assert.ok(sql.includes(row),id);
}
assert.ok(sql.includes("saas_boolean_for_account_v95(e.billing_account_id"));
assert.ok(sql.includes("a.id=p_account"));
assert.ok(sql.includes("auth.uid() is null"));
assert.ok(sql.includes("p_subject_type is distinct from v_type"));
assert.ok(sql.includes("security invoker"));
console.log("PRODUCT_OPERATION_SQL_CONTRACT_V95_OK");
