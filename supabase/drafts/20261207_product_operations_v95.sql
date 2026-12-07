-- DRAFT ONLY. Apply after revised product identity draft; no data RLS changes here.
begin;
-- Boolean operation capabilities are resolved inside EACH eligible billing
-- account, using the existing plan / scoped grant / override precedence.
-- No global "best account" result can mask a valid independently paid module.
-- Quantitative quotas remain at the real endpoint; never interpret them as flags.
create function iq_private.saas_boolean_for_account_v95(p_account uuid,p_type text,p_subject uuid,p_team_season uuid,p_code text)
returns boolean language sql stable security definer set search_path=''
as $f$
 select auth.uid() is not null and public.iq_account_is_active() is true
 and iq_private.saas_user_can_access_subject(auth.uid(),p_type,p_subject,p_team_season) is true
 and exists (
 select 1 from public.saas_subscriptions s
 join public.saas_billing_accounts a on a.id=s.billing_account_id
 join public.saas_billing_subjects bs on bs.billing_account_id=a.id
 join public.saas_entitlement_catalog c on c.code=p_code and c.is_active and c.value_type='BOOLEAN'
 left join public.saas_plan_entitlements pe on pe.plan_id=s.plan_id and pe.entitlement_code=p_code
 left join public.saas_entitlement_overrides o on o.billing_account_id=a.id and o.entitlement_code=p_code
  and o.valid_from<=now() and (o.valid_until is null or o.valid_until>now())
 left join lateral (
  select g.* from public.saas_entitlement_grants g
  where g.billing_account_id=a.id and g.entitlement_code=p_code and g.status='ACTIVE'
   and g.valid_from<=now() and g.valid_until>now()
   and ((p_type='TEAM' and g.subject_type='TEAM' and g.team_id=p_subject)
     or (p_type='PLAYER' and g.subject_type='PLAYER' and g.player_id=p_subject)
     or (p_type='CLUB' and g.subject_type='CLUB' and g.club_id=p_subject))
  order by g.valid_from desc,g.created_at desc,g.id limit 1
 ) g on true
 where a.id=p_account and a.status='ACTIVE' and iq_private.saas_subscription_effective(s.id) is true
  and iq_private.saas_subject_covers(bs.id,p_type,p_subject,p_team_season) is true
  and coalesce(o.boolean_value,g.boolean_value,pe.boolean_value,false) is true
  and case coalesce(o.beneficiary_scope,g.beneficiary_scope,pe.beneficiary_scope)
   when 'ACCOUNT_MEMBERS' then iq_private.saas_account_member(a.id,auth.uid())
   when 'AUTHORIZED_STAFF' then iq_private.saas_context_membership_v95(p_type,p_subject,p_team_season,true)
   when 'ALL_AUTHORIZED' then true else false end
 );
$f$;
revoke all on function iq_private.saas_boolean_for_account_v95(uuid,text,uuid,uuid,text) from public,anon,authenticated;

create function iq_private.product_operation_v95(p_operation text,p_subject_type text,p_subject_id uuid,p_team_season_id uuid)
returns boolean language plpgsql stable security definer set search_path=''
as $f$
declare v_type text; v_products text[]; v_entitlement text; v_identity jsonb;
begin
 if auth.uid() is null or public.iq_account_is_active() is not true then return false; end if;
 select m.subject_type,m.products,m.entitlement into v_type,v_products,v_entitlement
 from (values
  ('TEAM_HOME','TEAM',array['TEAMS'],'BASIC_STATS'),
  ('COACH_HOME','TEAM',array['COACHES'],'TRAINING_MANAGEMENT'),
  ('TEAM_READ','TEAM',array['TEAMS'],'BASIC_STATS'),
  ('ROSTER_READ','TEAM',array['TEAMS','COACHES'],'BASIC_STATS'),
  ('GAME_READ','TEAM',array['TEAMS','COACHES'],'GAME_HISTORY'),
  ('GAME_CREATE','TEAM',array['TEAMS','COACHES'],'LIVE_GAME'),
  ('GAME_EDIT','TEAM',array['TEAMS','COACHES'],'LIVE_GAME'),
  ('GAME_DELETE','TEAM',array['TEAMS','COACHES'],'LIVE_GAME'),
  ('GAME_QUICK','TEAM',array['TEAMS','COACHES'],'LIVE_GAME'),
  ('GAME_LIVE','TEAM',array['TEAMS','COACHES'],'LIVE_GAME'),
  ('BOXSCORE_READ','TEAM',array['TEAMS','COACHES'],'GAME_HISTORY'),
  ('BOXSCORE_EDIT','TEAM',array['TEAMS','COACHES'],'LIVE_GAME'),
  ('LINEUPS_READ','TEAM',array['TEAMS'],'ADVANCED_ANALYTICS'),
  ('ADVANCED_READ','TEAM',array['TEAMS','COACHES'],'ADVANCED_ANALYTICS'),
  ('HEATMAP_READ','TEAM',array['TEAMS','COACHES'],'ADVANCED_ANALYTICS'),
  ('COMPARATOR_READ','TEAM',array['COACHES'],'BENCHMARKING'),
  ('TRAINING_READ','TEAM',array['TEAMS','COACHES'],'TRAINING_MANAGEMENT'),
  ('TRAINING_CREATE','TEAM',array['TEAMS','COACHES'],'TRAINING_MANAGEMENT'),
  ('TRAINING_EDIT','TEAM',array['TEAMS','COACHES'],'TRAINING_MANAGEMENT'),
  ('TRAINING_ARCHIVE','TEAM',array['TEAMS','COACHES'],'TRAINING_MANAGEMENT'),
  ('TRAINING_IMPORT','TEAM',array['TEAMS','COACHES'],'TRAINING_MANAGEMENT'),
  ('TEAM_REPORT','TEAM',array['TEAMS','COACHES'],'REPORT_EXPORT'),
  ('TEAM_EXPORT','TEAM',array['TEAMS','COACHES'],'REPORT_EXPORT'),
  ('AI_TEAM','TEAM',array['COACHES'],'AI_INSIGHTS'),
  ('PLAYER_HOME','PLAYER',array['PLAYERS'],'PLAYER_PASSPORT'),
  ('FAMILY_HOME','PLAYER',array['FAMILIES'],'PLAYER_PROFILE'),
  ('PASSPORT_READ','PLAYER',array['PLAYERS','FAMILIES'],'PLAYER_PASSPORT'),
  ('PASSPORT_EXPORT','PLAYER',array['PLAYERS','FAMILIES'],'PLAYER_PASSPORT'),
  ('PLAYER360_READ','PLAYER',array['PLAYERS'],'PLAYER360'),
  ('FAMILY_READ','PLAYER',array['FAMILIES'],'PLAYER_PROFILE'),
  ('FAMILY_ADVISOR','PLAYER',array['FAMILIES'],'FAMILY_INSIGHTS'),
  ('NUTRITION_READ','PLAYER',array['PLAYERS','FAMILIES'],'NUTRITION_RECOVERY')
 ) m(operation,subject_type,products,entitlement)
 where m.operation=p_operation;
 if not found or p_subject_type is distinct from v_type then return false; end if;
 -- Existing identity function validates the sports subject and season.
 v_identity:=iq_private.saas_product_ids_v95(p_subject_type,p_subject_id,p_team_season_id);
 if v_identity->>'status' is distinct from 'VERIFIED' then return false; end if;
 -- Only the server-confirmed global admin bypasses the commercial layer.
 -- Endpoint-specific authorization, consent and resource checks still apply.
 if v_identity->>'globalSuperadmin'='true' then return true; end if;
 if not exists(select 1 from jsonb_array_elements_text(v_identity->'productIds') p(product_id) where p.product_id=any(v_products)) then return false; end if;
 -- Intersect within each same-account pair, never across billing accounts.
 return exists(select 1 from iq_private.saas_eligible_products_v95(v_type,p_subject_id,p_team_season_id) e
  where e.product_id=any(v_products)
   and iq_private.saas_boolean_for_account_v95(e.billing_account_id,v_type,p_subject_id,p_team_season_id,v_entitlement) is true);
end;$f$;
revoke all on function iq_private.product_operation_v95(text,text,uuid,uuid) from public,anon,authenticated;
-- Browser can ask a narrow boolean; this is not a data access RPC.
grant execute on function iq_private.product_operation_v95(text,text,uuid,uuid) to authenticated;
create function public.iq_product_operation_v95(p_operation text,p_subject_type text,p_subject_id uuid,p_team_season_id uuid default null)
returns boolean language sql stable security invoker set search_path='' as $f$
 select iq_private.product_operation_v95(p_operation,p_subject_type,p_subject_id,p_team_season_id);
$f$;
revoke all on function public.iq_product_operation_v95(text,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.iq_product_operation_v95(text,text,uuid,uuid) to authenticated;
commit;
