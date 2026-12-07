-- Synthetic extensions to exercise the exact real entitlement resolver.
alter table public.saas_billing_accounts add column account_type text default 'TEAM';
create table public.saas_plans(id uuid primary key,code text);
alter table public.saas_plan_entitlements add column integer_value integer,add column text_value text;
alter table public.saas_entitlement_overrides add column integer_value integer,add column text_value text;
alter table public.saas_entitlement_grants add column integer_value integer,add column text_value text,add column source_type text;
create function iq_private.saas_user_is_staff(p_user_id uuid,p_subject_type text,p_subject_id uuid,p_team_season_id uuid)
returns boolean language sql stable security definer set search_path='' as $f$ select iq_private.saas_user_can_access_subject(p_user_id,p_subject_type,p_subject_id,p_team_season_id); $f$;
revoke all on function iq_private.saas_user_is_staff(uuid,text,uuid,uuid) from public,anon,authenticated;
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
      and case coalesce(o.beneficiary_scope,g.beneficiary_scope,pe.beneficiary_scope)
        when 'ACCOUNT_MEMBERS' then iq_private.saas_account_member(a.id,p_user_id)
        when 'AUTHORIZED_STAFF' then iq_private.saas_user_is_staff(
          p_user_id,p_subject_type,p_subject_id,p_team_season_id
        )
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
revoke all on function iq_private.saas_effective_entitlement_for_user(uuid,text,uuid,uuid,text) from public,anon,authenticated;
create function public.test_entitlement_v95(p_type text,p_subject uuid,p_season uuid,p_code text) returns jsonb language sql stable security definer set search_path='' as $f$ select iq_private.saas_effective_entitlement_for_user(auth.uid(),p_type,p_subject,p_season,p_code); $f$;
revoke all on function public.test_entitlement_v95(text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.test_entitlement_v95(text,uuid,uuid,text) to authenticated;
