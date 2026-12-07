-- V95 DRAFT ONLY: do not apply to production until migration/rehearsal gates pass.
-- Independent, explicitly assigned commercial products. Existing entitlement and
-- sporting authorization remain independent mandatory checks for each operation.
begin;
create table iq_private.saas_product_licenses_v95 (
 id uuid primary key default gen_random_uuid(),
 billing_subject_id uuid not null references public.saas_billing_subjects(id) on delete restrict,
 product_id text not null check (product_id in ('TEAMS','COACHES','PLAYERS','FAMILIES')),
 beneficiary_scope text not null check (beneficiary_scope in ('ACCOUNT_MEMBERS','AUTHORIZED_STAFF','ALL_AUTHORIZED')),
 beneficiary_user_id uuid references public.user_profiles(id) on delete restrict,
 source_type text not null check (source_type in ('BILLING','MIGRATION','FREE','MANUAL','INTERNAL')),
 source_subscription_id uuid references public.saas_subscriptions(id) on delete restrict,
 status text not null default 'ACTIVE' check (status in ('ACTIVE','SUSPENDED','REVOKED')),
 valid_from timestamptz not null default now(),
 valid_until timestamptz,
 revoked_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references public.user_profiles(id) on delete set null,
 check (valid_until is null or valid_until>valid_from),
 check (source_type<>'BILLING' or (valid_until is not null and source_subscription_id is not null)),
 check ((status='REVOKED')=(revoked_at is not null)),
 check (beneficiary_user_id is null or beneficiary_scope='ACCOUNT_MEMBERS')
);
alter table iq_private.saas_product_licenses_v95 enable row level security;
revoke all on table iq_private.saas_product_licenses_v95 from public,anon,authenticated;
create index saas_product_licenses_v95_subject_idx on iq_private.saas_product_licenses_v95(billing_subject_id,product_id,status,valid_until);
create index saas_product_licenses_v95_beneficiary_idx on iq_private.saas_product_licenses_v95(beneficiary_user_id) where beneficiary_user_id is not null;
create index saas_product_licenses_v95_subscription_idx on iq_private.saas_product_licenses_v95(source_subscription_id) where source_subscription_id is not null;
create index saas_product_licenses_v95_creator_idx on iq_private.saas_product_licenses_v95(created_by) where created_by is not null;

-- Deliberately do not use historical legacy profile assignments for strict
-- product eligibility. Active team/club membership must match the exact season.
create function iq_private.saas_context_membership_v95(p_type text,p_subject uuid,p_team_season uuid,p_staff_only boolean)
returns boolean language sql stable security definer set search_path=''
as $f$
 select auth.uid() is not null and public.iq_account_is_active() is true and (
 exists (
  select 1 from public.team_season_memberships m
  join public.team_seasons ts on ts.id=m.team_season_id
  join public.teams t on t.id=ts.team_id
  where m.user_id=auth.uid() and m.status='ACTIVE'
   and (m.valid_from is null or m.valid_from<=now())
   and (m.valid_until is null or m.valid_until>now())
   and (not p_staff_only or m.function_role in ('ADMIN','COORDINADOR','DIRECTOR_DEPORTIVO','ENTRENADOR','AYUDANTE','ANALISTA','PREPARADOR_FISICO'))
   and ((p_type='TEAM' and ts.id=p_team_season and t.id=p_subject)
     or (p_type='PLAYER' and ts.id=p_team_season and public.iq_v3_player_participated_in_team_season(p_subject,ts.id))
     or (p_type='CLUB' and p_team_season is null and t.club_id=p_subject))
 ) or exists (
  select 1 from public.club_season_memberships m
  where m.user_id=auth.uid() and m.status='ACTIVE'
   and (m.valid_from is null or m.valid_from<=now())
   and (m.valid_until is null or m.valid_until>now())
   and (not p_staff_only or m.function_role in ('ADMIN','COORDINADOR','DIRECTOR_DEPORTIVO','ENTRENADOR','AYUDANTE','ANALISTA','PREPARADOR_FISICO'))
   and ((p_type='CLUB' and p_team_season is null and m.club_id=p_subject)
    or exists (
      select 1 from public.team_seasons ts join public.teams t on t.id=ts.team_id
      where ts.id=p_team_season and t.club_id=m.club_id and ts.season_id=m.season_id
       and ((p_type='TEAM' and t.id=p_subject)
        or (p_type='PLAYER' and public.iq_v3_player_participated_in_team_season(p_subject,ts.id)))
    ))
 ));
$f$;
revoke all on function iq_private.saas_context_membership_v95(text,uuid,uuid,boolean) from public,anon,authenticated;

-- Central eligibility predicate used by identity and operation queries.
create function iq_private.saas_eligible_products_v95(p_subject_type text,p_subject_id uuid,p_team_season_id uuid)
returns table(product_id text,billing_account_id uuid)
language sql stable security definer set search_path=''
as $f$
 select distinct l.product_id,a.id
 from iq_private.saas_product_licenses_v95 l
 join public.saas_billing_subjects bs on bs.id=l.billing_subject_id
 join public.saas_billing_accounts a on a.id=bs.billing_account_id
 where auth.uid() is not null and public.iq_account_is_active() is true
 and a.status='ACTIVE' and l.status='ACTIVE' and l.revoked_at is null
 and l.valid_from<=now() and (l.valid_until is null or l.valid_until>now())
 and iq_private.saas_subject_covers(bs.id,p_subject_type,p_subject_id,p_team_season_id) is true
 and (p_subject_type='PLAYER' or iq_private.saas_context_membership_v95(p_subject_type,p_subject_id,p_team_season_id,false) is true)
 and (l.source_subscription_id is null or exists(select 1 from public.saas_subscriptions s where s.id=l.source_subscription_id and s.billing_account_id=a.id and iq_private.saas_subscription_effective(s.id) is true))
 and (l.source_type<>'BILLING' or l.source_subscription_id is not null)
 and (l.beneficiary_user_id is null or l.beneficiary_user_id=auth.uid())
 and ((l.beneficiary_scope='ACCOUNT_MEMBERS' and iq_private.saas_account_member(a.id,auth.uid()) is true)
 or (l.beneficiary_scope='AUTHORIZED_STAFF' and iq_private.saas_context_membership_v95(p_subject_type,p_subject_id,p_team_season_id,true) is true)
 or l.beneficiary_scope='ALL_AUTHORIZED')
 and ((p_subject_type='TEAM' and l.product_id in ('TEAMS','COACHES'))
 or (p_subject_type='CLUB' and l.product_id in ('TEAMS','COACHES'))
 or (p_subject_type='PLAYER' and l.product_id in ('PLAYERS','FAMILIES')));
$f$;
revoke all on function iq_private.saas_eligible_products_v95(text,uuid,uuid) from public,anon,authenticated;

-- Self-only, narrow read. No user/account override parameter. No billing IDs,
-- prices or other users' information returned. Validate the season before using
-- legacy helper functions, some of which assume the caller's context is valid.
create function iq_private.saas_product_ids_v95(p_subject_type text,p_subject_id uuid,p_team_season_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare
 v_user uuid:=auth.uid();
 v_type text:=upper(trim(coalesce(p_subject_type,'')));
 v_ids jsonb:='[]'::jsonb;
 v_admin boolean:=false;
begin
 if v_user is null or public.iq_account_is_active() is not true then
  return jsonb_build_object('status','DENIED','globalSuperadmin',false,'productIds',v_ids);
 end if;
 v_admin:=public.iq_v3_is_global_superadmin() is true;
 if v_type='' and p_subject_id is null and p_team_season_id is null and v_admin then
  return jsonb_build_object('status','VERIFIED','globalSuperadmin',true,
   'scope',jsonb_build_object('subjectType',null,'subjectId',null,'teamSeasonId',null),
   'productIds',jsonb_build_array('TEAMS','COACHES','PLAYERS','FAMILIES'));
 end if;
 if p_subject_id is null or v_type not in ('TEAM','PLAYER','CLUB') then
  return jsonb_build_object('status','DENIED','globalSuperadmin',false,'productIds',v_ids);
 end if;
 if v_type='TEAM' then
  if p_team_season_id is null or not exists(select 1 from public.team_seasons ts where ts.id=p_team_season_id and ts.team_id=p_subject_id) then
   return jsonb_build_object('status','DENIED','globalSuperadmin',false,'productIds',v_ids);
  end if;
 elsif v_type='PLAYER' then
  if not exists(select 1 from public.players p where p.id=p_subject_id) or
     (p_team_season_id is not null and public.iq_v3_player_participated_in_team_season(p_subject_id,p_team_season_id) is not true) then
   return jsonb_build_object('status','DENIED','globalSuperadmin',false,'productIds',v_ids);
  end if;
 elsif v_type='CLUB' then
  if p_team_season_id is not null or not exists(select 1 from public.clubs c where c.id=p_subject_id) then
   return jsonb_build_object('status','DENIED','globalSuperadmin',false,'productIds',v_ids);
  end if;
 end if;
 if iq_private.saas_user_can_access_subject(v_user,v_type,p_subject_id,p_team_season_id) is not true then
  return jsonb_build_object('status','DENIED','globalSuperadmin',false,'productIds',v_ids);
 end if;
 if v_admin then
  v_ids:=jsonb_build_array('TEAMS','COACHES','PLAYERS','FAMILIES');
 else
  select coalesce(jsonb_agg(q.product_id order by q.product_id),'[]'::jsonb) into v_ids
  from (
   select distinct e.product_id from iq_private.saas_eligible_products_v95(v_type,p_subject_id,p_team_season_id) e
  ) q;
 end if;
 return jsonb_build_object('status','VERIFIED','globalSuperadmin',v_admin,
  'scope',jsonb_build_object('subjectType',v_type,'subjectId',p_subject_id,'teamSeasonId',p_team_season_id),
  'productIds',v_ids);
end;
$function$;
revoke all on function iq_private.saas_product_ids_v95(text,uuid,uuid) from public,anon,authenticated;
grant execute on function iq_private.saas_product_ids_v95(text,uuid,uuid) to authenticated;

-- The exposed wrapper is SECURITY INVOKER. The private implementation performs
-- the checked commercial lookup; no direct license-table access is granted.
create function public.iq_saas_product_ids_v95(p_subject_type text,p_subject_id uuid,p_team_season_id uuid default null)
returns jsonb language sql stable security invoker set search_path=''
as $function$
 select iq_private.saas_product_ids_v95(p_subject_type,p_subject_id,p_team_season_id);
$function$;
revoke all on function public.iq_saas_product_ids_v95(text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.iq_saas_product_ids_v95(text,uuid,uuid) to authenticated;
commit;
-- Intentionally no seeded product licenses, automatic conversion, payment
-- changes or modifications to existing RLS policies / authorization RPCs.
