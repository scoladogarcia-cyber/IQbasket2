-- DRAFT ONLY. Requires product identity/operations and empty core enforcement registry.
-- Gate the EXISTING generic entitlement resolver at candidate selection, before
-- ranking/quotas. Existing users not explicitly enrolled keep exact behavior.
begin;
create function iq_private.commercial_player_gate_v95(p_operation text,p_player uuid,p_team_season uuid)
returns boolean language sql stable security definer set search_path=''
as $f$ select case
 when auth.uid() is null or public.iq_account_is_active() is not true then false
 when not iq_private.commercial_enforced_v95() or public.iq_v3_is_global_superadmin() then true
 else iq_private.product_operation_v95(p_operation,'PLAYER',p_player,p_team_season) is true end; $f$;
revoke all on function iq_private.commercial_player_gate_v95(text,uuid,uuid) from public,anon,authenticated;

create function iq_private.commercial_entitlement_products_v95(p_type text,p_code text)
returns text[] language sql immutable security invoker set search_path=''
as $f$
 select coalesce((select m.products from (values
  ('TEAM','ROSTER_MANAGEMENT',array['TEAMS']),
  ('TEAM','CLUB_ADMIN',array['TEAMS']),
  ('TEAM','AUDIT_LOG',array['TEAMS']),
  ('TEAM','API_ACCESS',array['TEAMS']),
  ('TEAM','WHITE_LABEL',array['TEAMS']),
  ('TEAM','MAX_PLAYERS',array['TEAMS']),
  ('TEAM','MAX_ACTIVE_TEAMS',array['TEAMS']),
  ('TEAM','BENCHMARKING',array['COACHES']),
  ('TEAM','AI_INSIGHTS',array['COACHES']),
  ('TEAM','AI_MONTHLY_UNITS',array['COACHES']),
  ('TEAM','AI_WEEKLY_PLAN',array['COACHES']),
  ('TEAM','BASIC_STATS',array['TEAMS','COACHES']),
  ('TEAM','BASIC_TIMELINE',array['TEAMS','COACHES']),
  ('TEAM','GAME_HISTORY',array['TEAMS','COACHES']),
  ('TEAM','LIVE_GAME',array['TEAMS','COACHES']),
  ('TEAM','TRAINING_MANAGEMENT',array['TEAMS','COACHES']),
  ('TEAM','TRAINING_ANALYTICS',array['TEAMS','COACHES']),
  ('TEAM','ADVANCED_ANALYTICS',array['TEAMS','COACHES']),
  ('TEAM','REPORT_EXPORT',array['TEAMS','COACHES']),
  ('TEAM','EXPORT_MONTHLY_UNITS',array['TEAMS','COACHES']),
  ('TEAM','PLAYER_GOALS',array['TEAMS','COACHES']),
  ('TEAM','DEVELOPMENT_PLAN',array['TEAMS','COACHES']),
  ('TEAM','TECHNIFICATION',array['TEAMS','COACHES']),
  ('CLUB','ROSTER_MANAGEMENT',array['TEAMS']),
  ('CLUB','CLUB_ADMIN',array['TEAMS']),
  ('CLUB','AUDIT_LOG',array['TEAMS']),
  ('CLUB','API_ACCESS',array['TEAMS']),
  ('CLUB','WHITE_LABEL',array['TEAMS']),
  ('CLUB','MAX_PLAYERS',array['TEAMS']),
  ('CLUB','MAX_ACTIVE_TEAMS',array['TEAMS']),
  ('CLUB','BENCHMARKING',array['COACHES']),
  ('CLUB','AI_INSIGHTS',array['COACHES']),
  ('CLUB','AI_MONTHLY_UNITS',array['COACHES']),
  ('CLUB','AI_WEEKLY_PLAN',array['COACHES']),
  ('CLUB','BASIC_STATS',array['TEAMS','COACHES']),
  ('CLUB','BASIC_TIMELINE',array['TEAMS','COACHES']),
  ('CLUB','GAME_HISTORY',array['TEAMS','COACHES']),
  ('CLUB','LIVE_GAME',array['TEAMS','COACHES']),
  ('CLUB','TRAINING_MANAGEMENT',array['TEAMS','COACHES']),
  ('CLUB','TRAINING_ANALYTICS',array['TEAMS','COACHES']),
  ('CLUB','ADVANCED_ANALYTICS',array['TEAMS','COACHES']),
  ('CLUB','REPORT_EXPORT',array['TEAMS','COACHES']),
  ('CLUB','EXPORT_MONTHLY_UNITS',array['TEAMS','COACHES']),
  ('CLUB','PLAYER_GOALS',array['TEAMS','COACHES']),
  ('CLUB','DEVELOPMENT_PLAN',array['TEAMS','COACHES']),
  ('CLUB','TECHNIFICATION',array['TEAMS','COACHES']),
  ('PLAYER','BENCHMARKING',array['PLAYERS']),
  ('PLAYER','WELLNESS',array['PLAYERS']),
  ('PLAYER','TECHNIFICATION',array['PLAYERS']),
  ('PLAYER','FAMILY_INSIGHTS',array['FAMILIES']),
  ('PLAYER','PLAYER_PROFILE',array['PLAYERS','FAMILIES']),
  ('PLAYER','GAME_HISTORY',array['PLAYERS','FAMILIES']),
  ('PLAYER','BASIC_STATS',array['PLAYERS','FAMILIES']),
  ('PLAYER','BASIC_TIMELINE',array['PLAYERS','FAMILIES']),
  ('PLAYER','ADVANCED_ANALYTICS',array['PLAYERS','FAMILIES']),
  ('PLAYER','PLAYER_PASSPORT',array['PLAYERS','FAMILIES']),
  ('PLAYER','PLAYER360',array['PLAYERS','FAMILIES']),
  ('PLAYER','PLAYER_GOALS',array['PLAYERS','FAMILIES']),
  ('PLAYER','DEVELOPMENT_PLAN',array['PLAYERS','FAMILIES']),
  ('PLAYER','NUTRITION_RECOVERY',array['PLAYERS','FAMILIES']),
  ('PLAYER','TRAINING_ANALYTICS',array['PLAYERS','FAMILIES']),
  ('PLAYER','REPORT_EXPORT',array['PLAYERS','FAMILIES']),
  ('PLAYER','EXPORT_MONTHLY_UNITS',array['PLAYERS','FAMILIES']),
  ('PLAYER','AI_INSIGHTS',array['PLAYERS','FAMILIES']),
  ('PLAYER','AI_WEEKLY_PLAN',array['PLAYERS','FAMILIES']),
  ('PLAYER','AI_MONTHLY_UNITS',array['PLAYERS','FAMILIES']),
  ('PLAYER','MAX_PLAYERS',array['PLAYERS','FAMILIES'])
 ) m(subject_type,entitlement_code,products) where m.subject_type=upper(trim(p_type)) and m.entitlement_code=upper(trim(p_code))),array[]::text[]);
$f$;
revoke all on function iq_private.commercial_entitlement_products_v95(text,text) from public,anon,authenticated;
create function iq_private.commercial_user_enrolled_v95(p_user uuid)
returns boolean language sql stable security definer set search_path=''
as $f$ select exists(select 1 from iq_private.saas_license_enforcement_v95 where user_id=p_user); $f$;
revoke all on function iq_private.commercial_user_enrolled_v95(uuid) from public,anon,authenticated;
create function iq_private.commercial_entitlement_account_v95(p_user uuid,p_account uuid,p_type text,p_subject uuid,p_team_season uuid,p_code text)
returns boolean language plpgsql stable security definer set search_path=''
as $f$
declare v_type text:=upper(trim(p_type)); v_products text[]; v_identity jsonb;
begin
 if not iq_private.commercial_user_enrolled_v95(p_user) then return true;end if;
 -- An on-behalf-of lookup for an opted user must not borrow the caller's license.
 if auth.uid() is null or p_user is distinct from auth.uid() or public.iq_account_is_active() is not true then return false;end if;
 if public.iq_v3_is_global_superadmin() then return true;end if;
 -- Existing privacy authorization is not made dependent on a paid module.
 if upper(trim(p_code))='PRIVACY_CENTER' then return true;end if;
 v_products:=iq_private.commercial_entitlement_products_v95(v_type,p_code);
 if cardinality(v_products)=0 then return false;end if;
 v_identity:=iq_private.saas_product_ids_v95(v_type,p_subject,p_team_season);
 if v_identity->>'status' is distinct from 'VERIFIED' then return false;end if;
 return exists(select 1 from iq_private.saas_eligible_products_v95(v_type,p_subject,p_team_season) e where e.billing_account_id=p_account and e.product_id=any(v_products));
end;$f$;
revoke all on function iq_private.commercial_entitlement_account_v95(uuid,uuid,text,uuid,uuid,text) from public,anon,authenticated;

-- Baseline checked against actual production definition. Never overwrite drift.
do $guard$ begin
 if md5(pg_get_functiondef('iq_private.saas_effective_entitlement_for_user(uuid,text,uuid,uuid,text)'::regprocedure))<>'fc071ababcf42e7de2acd15dfac01c66' then raise exception 'V95_ENTITLEMENT_BASELINE_CHANGED';end if;
end;$guard$;
CREATE OR REPLACE FUNCTION iq_private.saas_effective_entitlement_for_user(p_user_id uuid, p_subject_type text, p_subject_id uuid, p_team_season_id uuid, p_entitlement_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_code text:=upper(trim(coalesce(p_entitlement_code,'')));
  v_subject_type text:=upper(trim(coalesce(p_subject_type,'')));
  v_catalog public.saas_entitlement_catalog%rowtype;
  v_result record;
begin
  -- Commercial state never creates authorization to the sports subject.
  if not iq_private.saas_user_can_access_subject(
    p_user_id,p_subject_type,p_subject_id,p_team_season_id
  ) then
    raise exception 'SAAS_SUBJECT_ACCESS_DENIED' using errcode='42501';
  end if;

  select * into v_catalog
  from public.saas_entitlement_catalog c
  where c.code=v_code and c.is_active;
  if v_catalog.code is null then
    return jsonb_build_object(
      'known',false,'allowed',false,'entitlement_code',v_code,
      'reason_code','ENTITLEMENT_UNKNOWN'
    );
  end if;

  with candidates as (
    select
      a.id billing_account_id,
      a.account_type,
      p.code plan_code,
      case
        when o.entitlement_code is not null then bs.subject_type
        when g.id is not null then g.subject_type
        else bs.subject_type
      end source_subject_type,
      coalesce(o.beneficiary_scope,g.beneficiary_scope,pe.beneficiary_scope) beneficiary_scope,
      coalesce(o.boolean_value,g.boolean_value,pe.boolean_value) boolean_value,
      coalesce(o.integer_value,g.integer_value,pe.integer_value) integer_value,
      coalesce(o.text_value,g.text_value,pe.text_value) text_value,
      case
        when o.entitlement_code is not null then 'ACCOUNT_OVERRIDE'
        when g.id is not null then 'SCOPED_GRANT'
        else 'PLAN'
      end entitlement_source,
      case when o.entitlement_code is null then g.source_type else null end grant_source_type,
      case when o.entitlement_code is null then g.valid_until else null end grant_valid_until,
      case bs.subject_type when 'PLAYER' then 30 when 'TEAM' then 20 else 10 end specificity
    from public.saas_subscriptions s
    join public.saas_billing_accounts a on a.id=s.billing_account_id
    join public.saas_plans p on p.id=s.plan_id
    join public.saas_billing_subjects bs on bs.billing_account_id=a.id
    left join public.saas_plan_entitlements pe
      on pe.plan_id=p.id and pe.entitlement_code=v_code
    left join public.saas_entitlement_overrides o
      on o.billing_account_id=a.id and o.entitlement_code=v_code
      and o.valid_from<=now() and (o.valid_until is null or o.valid_until>now())
    left join lateral (
      select sg.*
      from public.saas_entitlement_grants sg
      where sg.billing_account_id=a.id
        and sg.entitlement_code=v_code
        and sg.status='ACTIVE'
        and sg.valid_from<=now() and sg.valid_until>now()
        and (
          (v_subject_type='PLAYER' and sg.subject_type='PLAYER' and sg.player_id=p_subject_id)
          or (v_subject_type='TEAM' and sg.subject_type='TEAM' and sg.team_id=p_subject_id)
          or (v_subject_type='CLUB' and sg.subject_type='CLUB' and sg.club_id=p_subject_id)
        )
      order by sg.valid_from desc,sg.created_at desc
      limit 1
    ) g on true
    where iq_private.saas_subscription_effective(s.id)
      and (pe.entitlement_code is not null or o.entitlement_code is not null or g.id is not null)
      and iq_private.saas_subject_covers(bs.id,p_subject_type,p_subject_id,p_team_season_id)
      and iq_private.commercial_entitlement_account_v95(p_user_id,a.id,p_subject_type,p_subject_id,p_team_season_id,v_code)
      and case coalesce(o.beneficiary_scope,g.beneficiary_scope,pe.beneficiary_scope)
        when 'ACCOUNT_MEMBERS' then iq_private.saas_account_member(a.id,p_user_id)
        when 'AUTHORIZED_STAFF' then case when iq_private.commercial_user_enrolled_v95(p_user_id) and not (p_user_id=auth.uid() and public.iq_v3_is_global_superadmin()) then
          p_user_id=auth.uid() and iq_private.saas_context_membership_v95(v_subject_type,p_subject_id,p_team_season_id,true)
          else iq_private.saas_user_is_staff(p_user_id,p_subject_type,p_subject_id,p_team_season_id) end
        when 'ALL_AUTHORIZED' then true
        else false
      end
  )
  select * into v_result
  from candidates c
  order by
    case v_catalog.value_type
      when 'BOOLEAN' then case when coalesce(c.boolean_value,false) then 1 else 0 end
      when 'INTEGER' then coalesce(c.integer_value,0)
      when 'TEXT' then case when nullif(trim(coalesce(c.text_value,'')),'') is not null then 1 else 0 end
      else 0
    end desc,
    c.specificity desc,
    case c.account_type when 'FAMILY' then 5 when 'TEAM' then 4 when 'CLUB' then 3 when 'ACADEMY' then 2 else 1 end desc
  limit 1;

  if not found then
    return jsonb_build_object(
      'known',true,'allowed',false,'entitlement_code',v_code,
      'value_type',v_catalog.value_type,'reason_code','ENTITLEMENT_NOT_INCLUDED'
    );
  end if;

  return jsonb_build_object(
    'known',true,
    'entitlement_code',v_code,
    'value_type',v_catalog.value_type,
    'billing_account_id',v_result.billing_account_id,
    'account_type',v_result.account_type,
    'plan_code',v_result.plan_code,
    'beneficiary_scope',v_result.beneficiary_scope,
    'source_subject_type',v_result.source_subject_type,
    'entitlement_source',v_result.entitlement_source,
    'grant_source_type',v_result.grant_source_type,
    'grant_valid_until',v_result.grant_valid_until,
    'boolean_value',v_result.boolean_value,
    'integer_value',v_result.integer_value,
    'text_value',v_result.text_value
  );
end;
$function$;
commit;
