/** Ordered, single-transaction database release. It does NOT connect to a DB.
 * Default is rollback. Installation requires an independently verified backup
 * and restore reference; those strings are attestations, not backup verification.
 */
export const V95_DRAFT_ORDER=Object.freeze(["supabase/drafts/20261207_product_licenses_v95.sql","supabase/drafts/20261207_license_admin_v95.sql","supabase/drafts/20261207_product_operations_v95.sql","supabase/drafts/20261207_result_only_v95.sql","supabase/drafts/20261207_core_commercial_enforcement_v95.sql","supabase/drafts/20261207_entitlement_enforcement_v95.sql","supabase/drafts/20261207_scoped_read_guards_v95.sql","supabase/drafts/20261207_manual_provision_v95.sql","supabase/drafts/20261207_rollout_status_v95.sql"]);
export const V95_PROTECTED_TABLES=Object.freeze(["games","game_period_scores","player_game_stats","game_events","play_by_play_events","team_game_stats","lineup_game_stats","game_lineup_events","game_live_sessions","training_sessions","training_participants","user_profiles","team_season_memberships","club_season_memberships","roster_memberships","user_player_links","player360_subject_relationships","saas_billing_accounts","saas_billing_account_members","saas_billing_subjects","saas_subscriptions","clubs","teams","team_seasons","seasons","players","training_blocks","training_block_participation","training_session_deletion_audit","game_capture_delegations","game_capture_delegation_events","game_capture_write_audit","game_boxscore_corrections","game_play_state_transitions","game_lock_history","game_lock_requests","game_event_attribution_audit","game_event_edit_audit","game_deletion_audit","game_minutes_recovery_audit","player_development_cycles","player_development_actions","player_development_action_evidence","external_development_sessions","player360_measurements","player360_wellness_entries","player360_processing_authorizations","player360_sensitive_access_grants","player360_sensitive_access_requests","player360_privacy_audit_log"]);
function stripBoundary(sql){
 const lines=String(sql).split(/\r?\n/),start=lines.findIndex(x=>/^\s*begin;\s*$/i.test(x)),end=lines.findLastIndex(x=>/^\s*commit;\s*$/i.test(x));
 if(start<0||end<=start||lines.slice(start+1,end).some(x=>/^\s*(begin|commit|rollback|end transaction|begin transaction)\s*;/i.test(x))||lines.slice(end+1).some(x=>x.trim()&&!x.trim().startsWith("--")))throw Error("V95_UNEXPECTED_TRANSACTION_BOUNDARY");
 return lines.slice(start+1,end).join("\n");
}
function fingerprint(table,target){
 // Ignore only the intentionally additive games.capture_detail column.
 const source=table==="games"?"(to_jsonb(x)-'capture_detail')":"to_jsonb(x)";
 return "insert into pg_temp."+target+" select '"+table+"',count(*),coalesce(md5(string_agg(h,'' order by h)),md5('')) from (select md5(("+source+")::text) as h from public."+table+" x) r;";
}
export function buildV95ReleaseBundle({readDraft,mode="rehearse",backupReference="",restoreReference=""}={}){
 if(typeof readDraft!=="function"||!["rehearse","install"].includes(mode))throw Error("V95_INVALID_RELEASE_MODE");
 if(mode==="install"&&[backupReference,restoreReference].some(v=>typeof v!=="string"||v.trim().length<3))throw Error("V95_BACKUP_AND_RESTORE_EVIDENCE_REQUIRED");
 const chunks=V95_DRAFT_ORDER.map(p=>stripBoundary(readDraft(p)));
 const snapshot=name=>V95_PROTECTED_TABLES.map(t=>fingerprint(t,name)).join("\n");
 const pre="begin isolation level repeatable read;\nset local lock_timeout='1000ms';\nset local statement_timeout='15000ms';\ncreate temp table v95_before(table_name text primary key,n bigint,digest text) on commit drop;\ncreate temp table v95_after(like v95_before including all) on commit drop;";
 const verify=`do $verify$ begin
 if exists(select 1 from pg_temp.v95_before b full join pg_temp.v95_after a using(table_name) where b.n is distinct from a.n or b.digest is distinct from a.digest) then raise exception 'V95_HISTORICAL_DATA_CHANGED';end if;
 if exists(select 1 from iq_private.saas_license_enforcement_v95) or exists(select 1 from iq_private.saas_rollout_release_v95) or exists(select 1 from iq_private.saas_rollout_user_reviews_v95) or exists(select 1 from iq_private.saas_product_licenses_v95) then raise exception 'V95_UNEXPECTED_ENROLLMENT_OR_LICENSE';end if;
 if exists(select 1 from public.games where capture_detail<>'FULL') then raise exception 'V95_EXISTING_GAME_CHANGED';end if;
 if (select count(*) from public.saas_plans where code like 'V95_MANUAL_%' and not is_public and account_type='INTERNAL')<>4 then raise exception 'V95_MANUAL_PLANS_MISSING';end if;
end;$verify$;`;
 return [pre,snapshot("v95_before"),...chunks,snapshot("v95_after"),verify,"select 'V95_HISTORICAL_FINGERPRINTS_MATCH' as result,count(*) as protected_tables from pg_temp.v95_before;",mode==="install"?"commit;":"rollback;",mode==="rehearse"?"select 'V95_ROLLBACK_CONFIRMED' as result,to_regclass('iq_private.saas_license_enforcement_v95') is null as enforcement_not_persisted,to_regclass('iq_private.saas_rollout_release_v95') is null as approval_not_persisted;":""].join("\n");
}
