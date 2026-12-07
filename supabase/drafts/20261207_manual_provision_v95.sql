-- DRAFT ONLY. Explicit nonbillable user-specific grants; no automatic enrollment.
begin;
insert into public.saas_plans(code,name,account_type,status,is_public,metadata) values
 ('V95_MANUAL_TEAMS','V95 internal TEAMS','INTERNAL','ACTIVE',false,'{"v95_manual":true,"nonbillable":true}'::jsonb),
 ('V95_MANUAL_COACHES','V95 internal COACHES','INTERNAL','ACTIVE',false,'{"v95_manual":true,"nonbillable":true}'::jsonb),
 ('V95_MANUAL_PLAYERS','V95 internal PLAYERS','INTERNAL','ACTIVE',false,'{"v95_manual":true,"nonbillable":true}'::jsonb),
 ('V95_MANUAL_FAMILIES','V95 internal FAMILIES','INTERNAL','ACTIVE',false,'{"v95_manual":true,"nonbillable":true}'::jsonb);
do $guard$ begin
 if exists(select 1 from (values ('V95_MANUAL_TEAMS','BASIC_STATS'),
 ('V95_MANUAL_TEAMS','BASIC_TIMELINE'),
 ('V95_MANUAL_TEAMS','GAME_HISTORY'),
 ('V95_MANUAL_TEAMS','LIVE_GAME'),
 ('V95_MANUAL_TEAMS','TRAINING_MANAGEMENT'),
 ('V95_MANUAL_TEAMS','TRAINING_ANALYTICS'),
 ('V95_MANUAL_TEAMS','ADVANCED_ANALYTICS'),
 ('V95_MANUAL_TEAMS','REPORT_EXPORT'),
 ('V95_MANUAL_TEAMS','ROSTER_MANAGEMENT'),
 ('V95_MANUAL_COACHES','BASIC_STATS'),
 ('V95_MANUAL_COACHES','BASIC_TIMELINE'),
 ('V95_MANUAL_COACHES','GAME_HISTORY'),
 ('V95_MANUAL_COACHES','LIVE_GAME'),
 ('V95_MANUAL_COACHES','TRAINING_MANAGEMENT'),
 ('V95_MANUAL_COACHES','TRAINING_ANALYTICS'),
 ('V95_MANUAL_COACHES','ADVANCED_ANALYTICS'),
 ('V95_MANUAL_COACHES','BENCHMARKING'),
 ('V95_MANUAL_COACHES','REPORT_EXPORT'),
 ('V95_MANUAL_PLAYERS','PLAYER_PROFILE'),
 ('V95_MANUAL_PLAYERS','PLAYER_PASSPORT'),
 ('V95_MANUAL_PLAYERS','PLAYER360'),
 ('V95_MANUAL_PLAYERS','GAME_HISTORY'),
 ('V95_MANUAL_PLAYERS','BASIC_STATS'),
 ('V95_MANUAL_PLAYERS','BASIC_TIMELINE'),
 ('V95_MANUAL_PLAYERS','PLAYER_GOALS'),
 ('V95_MANUAL_PLAYERS','DEVELOPMENT_PLAN'),
 ('V95_MANUAL_PLAYERS','TECHNIFICATION'),
 ('V95_MANUAL_PLAYERS','REPORT_EXPORT'),
 ('V95_MANUAL_PLAYERS','NUTRITION_RECOVERY'),
 ('V95_MANUAL_FAMILIES','PLAYER_PROFILE'),
 ('V95_MANUAL_FAMILIES','GAME_HISTORY'),
 ('V95_MANUAL_FAMILIES','BASIC_STATS'),
 ('V95_MANUAL_FAMILIES','BASIC_TIMELINE'),
 ('V95_MANUAL_FAMILIES','PLAYER_PASSPORT'),
 ('V95_MANUAL_FAMILIES','PLAYER360'),
 ('V95_MANUAL_FAMILIES','PLAYER_GOALS'),
 ('V95_MANUAL_FAMILIES','DEVELOPMENT_PLAN'),
 ('V95_MANUAL_FAMILIES','FAMILY_INSIGHTS'),
 ('V95_MANUAL_FAMILIES','NUTRITION_RECOVERY'),
 ('V95_MANUAL_FAMILIES','REPORT_EXPORT')) v(plan_code,code) left join public.saas_entitlement_catalog c on c.code=v.code and c.is_active and c.value_type='BOOLEAN' where c.code is null) then raise exception 'V95_MANUAL_CAPABILITY_CATALOG_MISMATCH';end if;
end;$guard$;
insert into public.saas_plan_entitlements(plan_id,entitlement_code,beneficiary_scope,boolean_value)
select p.id,v.code,'ACCOUNT_MEMBERS',true from (values ('V95_MANUAL_TEAMS','BASIC_STATS'),
 ('V95_MANUAL_TEAMS','BASIC_TIMELINE'),
 ('V95_MANUAL_TEAMS','GAME_HISTORY'),
 ('V95_MANUAL_TEAMS','LIVE_GAME'),
 ('V95_MANUAL_TEAMS','TRAINING_MANAGEMENT'),
 ('V95_MANUAL_TEAMS','TRAINING_ANALYTICS'),
 ('V95_MANUAL_TEAMS','ADVANCED_ANALYTICS'),
 ('V95_MANUAL_TEAMS','REPORT_EXPORT'),
 ('V95_MANUAL_TEAMS','ROSTER_MANAGEMENT'),
 ('V95_MANUAL_COACHES','BASIC_STATS'),
 ('V95_MANUAL_COACHES','BASIC_TIMELINE'),
 ('V95_MANUAL_COACHES','GAME_HISTORY'),
 ('V95_MANUAL_COACHES','LIVE_GAME'),
 ('V95_MANUAL_COACHES','TRAINING_MANAGEMENT'),
 ('V95_MANUAL_COACHES','TRAINING_ANALYTICS'),
 ('V95_MANUAL_COACHES','ADVANCED_ANALYTICS'),
 ('V95_MANUAL_COACHES','BENCHMARKING'),
 ('V95_MANUAL_COACHES','REPORT_EXPORT'),
 ('V95_MANUAL_PLAYERS','PLAYER_PROFILE'),
 ('V95_MANUAL_PLAYERS','PLAYER_PASSPORT'),
 ('V95_MANUAL_PLAYERS','PLAYER360'),
 ('V95_MANUAL_PLAYERS','GAME_HISTORY'),
 ('V95_MANUAL_PLAYERS','BASIC_STATS'),
 ('V95_MANUAL_PLAYERS','BASIC_TIMELINE'),
 ('V95_MANUAL_PLAYERS','PLAYER_GOALS'),
 ('V95_MANUAL_PLAYERS','DEVELOPMENT_PLAN'),
 ('V95_MANUAL_PLAYERS','TECHNIFICATION'),
 ('V95_MANUAL_PLAYERS','REPORT_EXPORT'),
 ('V95_MANUAL_PLAYERS','NUTRITION_RECOVERY'),
 ('V95_MANUAL_FAMILIES','PLAYER_PROFILE'),
 ('V95_MANUAL_FAMILIES','GAME_HISTORY'),
 ('V95_MANUAL_FAMILIES','BASIC_STATS'),
 ('V95_MANUAL_FAMILIES','BASIC_TIMELINE'),
 ('V95_MANUAL_FAMILIES','PLAYER_PASSPORT'),
 ('V95_MANUAL_FAMILIES','PLAYER360'),
 ('V95_MANUAL_FAMILIES','PLAYER_GOALS'),
 ('V95_MANUAL_FAMILIES','DEVELOPMENT_PLAN'),
 ('V95_MANUAL_FAMILIES','FAMILY_INSIGHTS'),
 ('V95_MANUAL_FAMILIES','NUTRITION_RECOVERY'),
 ('V95_MANUAL_FAMILIES','REPORT_EXPORT')) v(plan_code,code) join public.saas_plans p on p.code=v.plan_code;
create table iq_private.saas_manual_provisions_v95(
 license_id uuid primary key references iq_private.saas_product_licenses_v95(id) on delete restrict,
 account_id uuid not null unique references public.saas_billing_accounts(id) on delete restrict,
 subscription_id uuid not null unique references public.saas_subscriptions(id) on delete restrict,
 user_id uuid not null references public.user_profiles(id) on delete restrict,
 subject_type text not null check(subject_type in ('TEAM','PLAYER')),
 subject_id uuid not null,
 product_id text not null check(product_id in ('TEAMS','COACHES','PLAYERS','FAMILIES')),
 created_at timestamptz not null default now());
alter table iq_private.saas_manual_provisions_v95 enable row level security;
revoke all on table iq_private.saas_manual_provisions_v95 from public,anon,authenticated;
create index saas_manual_provisions_v95_scope_idx on iq_private.saas_manual_provisions_v95(user_id,subject_type,subject_id,product_id);
-- Explicit target-user membership; never reuse an admin's broad access.
create function iq_private.manual_candidates_v95()
returns table(user_id uuid,user_label text,subject_type text,subject_id uuid,team_season_id uuid,subject_label text,product_id text)
language sql stable security definer set search_path=''
as $f$
 with staff_contexts as (
 select m.user_id,ts.team_id,ts.id as team_season_id from public.team_season_memberships m join public.team_seasons ts on ts.id=m.team_season_id
 where m.status='ACTIVE' and (m.valid_from is null or m.valid_from<=now()) and (m.valid_until is null or m.valid_until>now()) and m.function_role in ('ADMIN','COORDINADOR','DIRECTOR_DEPORTIVO','ENTRENADOR','AYUDANTE','ANALISTA','PREPARADOR_FISICO') and ts.data_status='ACTIVE'
 union
 select m.user_id,ts.team_id,ts.id from public.club_season_memberships m join public.teams t on t.club_id=m.club_id join public.team_seasons ts on ts.team_id=t.id and ts.season_id=m.season_id
 where m.status='ACTIVE' and (m.valid_from is null or m.valid_from<=now()) and (m.valid_until is null or m.valid_until>now()) and m.function_role in ('ADMIN','COORDINADOR','DIRECTOR_DEPORTIVO','ENTRENADOR','AYUDANTE','ANALISTA','PREPARADOR_FISICO') and ts.data_status='ACTIVE'
 ), personal as (
 select l.user_id,l.player_id,l.relation_type as relationship_type from public.user_player_links l where l.status='ACTIVE' and (l.valid_from is null or l.valid_from<=now()) and (l.valid_until is null or l.valid_until>now()) and l.relation_type in ('SELF','GUARDIAN')
 union
 select r.user_id,r.player_id,r.relationship_type from public.player360_subject_relationships r where r.status='ACTIVE' and r.valid_from<=now() and (r.valid_until is null or r.valid_until>now()) and r.relationship_type in ('SELF','GUARDIAN')
 ), candidates as (
 select s.user_id,'TEAM'::text as subject_type,s.team_id as subject_id,s.team_season_id,coalesce(t.name,t.id::text)::text as subject_label,p.product_id
 from staff_contexts s join public.teams t on t.id=s.team_id cross join (values('TEAMS'),('COACHES')) p(product_id)
 union
 select r.user_id,'PLAYER',r.player_id,null::uuid,coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),p.id::text),case r.relationship_type when 'SELF' then 'PLAYERS' else 'FAMILIES' end
 from personal r join public.players p on p.id=r.player_id
 )
 select distinct c.user_id,coalesce(nullif(trim(concat_ws(' ',u.first_name,u.last_name)),''),u.id::text),c.subject_type,c.subject_id,c.team_season_id,c.subject_label,c.product_id
 from candidates c join public.user_profiles u on u.id=c.user_id
 where public.iq_account_is_active_for_user(u.id) and coalesce(u.global_role,'')<>'SUPERADMIN';
$f$;
revoke all on function iq_private.manual_candidates_v95() from public,anon,authenticated;
create function iq_private.license_candidates_v95(p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path=''
as $f$ declare result jsonb;begin
 perform iq_private.require_license_admin_v95();
 if p_offset is null or p_offset<0 then raise exception 'INVALID_OFFSET';end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.user_label,q.user_id,q.subject_label,q.subject_id,q.product_id,q.team_season_id),'[]'::jsonb) into result
 from (select c.*,exists(select 1 from iq_private.saas_manual_provisions_v95 m join iq_private.saas_product_licenses_v95 l on l.id=m.license_id
 where m.user_id=c.user_id and m.subject_type=c.subject_type and m.subject_id=c.subject_id and m.product_id=c.product_id and l.status in ('ACTIVE','SUSPENDED') and l.valid_until>now()) as already_provisioned
 from iq_private.manual_candidates_v95() c order by c.user_label,c.user_id,c.subject_label,c.subject_id,c.product_id,c.team_season_id limit 21 offset p_offset) q;
 return result;
end;$f$;
create function iq_private.license_provision_v95(p_user uuid,p_type text,p_subject uuid,p_team_season uuid,p_product text,p_until timestamptz,p_reason text)
returns uuid language plpgsql volatile security definer set search_path=''
as $f$
declare c record; v_account uuid; v_subject uuid; v_subscription uuid; v_plan uuid; v_license uuid;
begin
 perform iq_private.require_license_admin_v95();
 if p_reason is null or length(trim(p_reason)) not between 3 and 500 or p_until is null or not isfinite(p_until) or p_until<=now() then raise exception 'INVALID_LICENSE_INPUT';end if;
 perform 1 from public.user_profiles where id=p_user for update;
 if not found then raise exception 'INVALID_LICENSE_CANDIDATE';end if;
 select * into c from iq_private.manual_candidates_v95() x where x.user_id=p_user and x.subject_type=p_type and x.subject_id=p_subject and x.team_season_id is not distinct from p_team_season and x.product_id=p_product;
 if not found then raise exception 'INVALID_LICENSE_CANDIDATE';end if;
 if exists(select 1 from iq_private.saas_manual_provisions_v95 m join iq_private.saas_product_licenses_v95 l on l.id=m.license_id where m.user_id=p_user and m.subject_type=p_type and m.subject_id=p_subject and m.product_id=p_product and l.status in ('ACTIVE','SUSPENDED') and l.valid_until>now()) then raise exception 'LICENSE_OVERLAP';end if;
 select id into v_plan from public.saas_plans where code='V95_MANUAL_'||p_product and account_type='INTERNAL' and status='ACTIVE' and not is_public and metadata->>'v95_manual'='true';
 if not found then raise exception 'MANUAL_PLAN_UNAVAILABLE';end if;
 insert into public.saas_billing_accounts(account_type,display_name,owner_user_id,source,metadata) values('INTERNAL','Manual · '||p_product||' · '||c.subject_label||' · '||c.user_label,p_user,'INTERNAL','{"v95_manual":true,"nonbillable":true}') returning id into v_account;
 -- Existing production owner trigger may already have created this member.
 insert into public.saas_billing_account_members(billing_account_id,user_id,member_role,status) values(v_account,p_user,'OWNER','ACTIVE') on conflict(billing_account_id,user_id) do update set member_role='OWNER',status='ACTIVE';
 insert into public.saas_billing_subjects(billing_account_id,subject_type,team_id,player_id,source) values(v_account,p_type,case when p_type='TEAM' then p_subject else null end,case when p_type='PLAYER' then p_subject else null end,'INTERNAL') returning id into v_subject;
 insert into public.saas_subscriptions(billing_account_id,plan_id,status,current_period_start,current_period_end,source,metadata) values(v_account,v_plan,'ACTIVE',now(),p_until,'INTERNAL','{"v95_manual":true,"nonbillable":true}') returning id into v_subscription;
 insert into iq_private.saas_product_licenses_v95(billing_subject_id,product_id,beneficiary_scope,beneficiary_user_id,source_type,source_subscription_id,valid_until,created_by) values(v_subject,p_product,'ACCOUNT_MEMBERS',p_user,'MANUAL',v_subscription,p_until,auth.uid()) returning id into v_license;
 insert into iq_private.saas_manual_provisions_v95(license_id,account_id,subscription_id,user_id,subject_type,subject_id,product_id) values(v_license,v_account,v_subscription,p_user,p_type,p_subject,p_product);
 insert into iq_private.saas_license_audit_v95(license_id,actor_id,action,reason,next_status,next_until) values(v_license,auth.uid(),'GRANT',trim(p_reason),'ACTIVE',p_until);
 return v_license;
end;$f$;
create function iq_private.sync_manual_provision_v95() returns trigger
language plpgsql security definer set search_path=''
as $f$ declare m iq_private.saas_manual_provisions_v95%rowtype;begin
 select * into m from iq_private.saas_manual_provisions_v95 where license_id=new.id;
 if not found then return new;end if;
 if new.source_subscription_id is distinct from m.subscription_id or new.beneficiary_user_id is distinct from m.user_id or new.product_id<>m.product_id then raise exception 'MANUAL_PROVISION_IMMUTABLE';end if;
 update public.saas_subscriptions set status=case new.status when 'ACTIVE' then 'ACTIVE' when 'SUSPENDED' then 'SUSPENDED' else 'CANCELLED' end,current_period_end=new.valid_until,updated_at=clock_timestamp()
 where id=m.subscription_id and billing_account_id=m.account_id and source='INTERNAL' and metadata->>'v95_manual'='true';
 if not found then raise exception 'MANUAL_SUBSCRIPTION_MISMATCH';end if;return new;
end;$f$;
revoke all on function iq_private.sync_manual_provision_v95() from public,anon,authenticated;
create trigger trg_v95_sync_manual_provision after update on iq_private.saas_product_licenses_v95 for each row execute function iq_private.sync_manual_provision_v95();
revoke all on function iq_private.license_candidates_v95(integer) from public,anon,authenticated;
grant execute on function iq_private.license_candidates_v95(integer) to authenticated;
create function public.iq_license_candidates_v95(p_offset integer default 0) returns jsonb language sql stable security invoker set search_path='' as $f$ select iq_private.license_candidates_v95(p_offset); $f$;
revoke all on function public.iq_license_candidates_v95(integer) from public,anon,authenticated;
grant execute on function public.iq_license_candidates_v95(integer) to authenticated;
revoke all on function iq_private.license_provision_v95(uuid,text,uuid,uuid,text,timestamptz,text) from public,anon,authenticated;
grant execute on function iq_private.license_provision_v95(uuid,text,uuid,uuid,text,timestamptz,text) to authenticated;
create function public.iq_license_provision_v95(p_user uuid,p_type text,p_subject uuid,p_team_season uuid,p_product text,p_until timestamptz,p_reason text) returns uuid language sql volatile security invoker set search_path='' as $f$ select iq_private.license_provision_v95(p_user,p_type,p_subject,p_team_season,p_product,p_until,p_reason); $f$;
revoke all on function public.iq_license_provision_v95(uuid,text,uuid,uuid,text,timestamptz,text) from public,anon,authenticated;
grant execute on function public.iq_license_provision_v95(uuid,text,uuid,uuid,text,timestamptz,text) to authenticated;
create or replace function iq_private.license_grant_v95(p_subject uuid,p_product text,p_until timestamptz,p_reason text)
returns uuid language plpgsql volatile security definer set search_path='' as $f$
declare v_subject public.saas_billing_subjects%rowtype; v_id uuid; v_scope text;
begin
 perform iq_private.require_license_admin_v95();
 if p_reason is null or length(trim(p_reason)) not between 3 and 500 or p_until is null or not isfinite(p_until) or p_until<=now() then raise exception 'INVALID_LICENSE_INPUT'; end if;
 select * into v_subject from public.saas_billing_subjects bs where bs.id=p_subject for update;
 if not found or v_subject.status<>'ACTIVE' or v_subject.valid_from>now() or (v_subject.valid_until is not null and v_subject.valid_until<p_until)
 or not exists(select 1 from public.saas_billing_accounts a where a.id=v_subject.billing_account_id and a.status='ACTIVE') then raise exception 'INVALID_BILLING_SUBJECT'; end if;
 if exists(select 1 from iq_private.saas_manual_provisions_v95 where account_id=v_subject.billing_account_id) then raise exception 'MANUAL_PROVISION_DEDICATED_ACCOUNT';end if;
 if v_subject.subject_type in ('TEAM','CLUB') and p_product in ('TEAMS','COACHES') then v_scope:='AUTHORIZED_STAFF';
 elsif v_subject.subject_type='PLAYER' and p_product in ('PLAYERS','FAMILIES') then v_scope:='ACCOUNT_MEMBERS';
 else raise exception 'INVALID_PRODUCT_SCOPE'; end if;
 if exists(select 1 from iq_private.saas_product_licenses_v95 l where l.billing_subject_id=p_subject and l.product_id=p_product and l.status='ACTIVE' and (l.valid_until is null or l.valid_until>now()) and l.valid_from<p_until) then raise exception 'LICENSE_OVERLAP'; end if;
 insert into iq_private.saas_product_licenses_v95(billing_subject_id,product_id,beneficiary_scope,source_type,valid_until,created_by)
 values(p_subject,p_product,v_scope,'MANUAL',p_until,auth.uid()) returning id into v_id;
 insert into iq_private.saas_license_audit_v95(license_id,actor_id,action,reason,next_status,next_until) values(v_id,auth.uid(),'GRANT',trim(p_reason),'ACTIVE',p_until);
 return v_id;
end;$f$;
create or replace function iq_private.license_subjects_v95(p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare v_result jsonb;
begin
 perform iq_private.require_license_admin_v95();
 if p_offset is null or p_offset<0 then raise exception 'INVALID_OFFSET'; end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.display_name,q.id),'[]'::jsonb) into v_result
 from (select bs.id,a.display_name,bs.subject_type,coalesce(bs.player_id,bs.team_id,bs.club_id) as subject_id,exists(select 1 from iq_private.saas_manual_provisions_v95 where account_id=a.id) as managed
 from public.saas_billing_subjects bs join public.saas_billing_accounts a on a.id=bs.billing_account_id
 where a.status='ACTIVE' and bs.status='ACTIVE' and bs.valid_from<=now() and (bs.valid_until is null or bs.valid_until>now())
 order by a.display_name,bs.id limit 21 offset p_offset) q;
 return v_result;
end;$f$;
create or replace function iq_private.commercial_entitlement_account_v95(p_user uuid,p_account uuid,p_type text,p_subject uuid,p_team_season uuid,p_code text)
returns boolean language plpgsql stable security definer set search_path=''
as $f$
declare v_type text:=upper(trim(p_type)); v_products text[]; v_identity jsonb; v_managed boolean;
begin
 v_managed:=exists(select 1 from iq_private.saas_manual_provisions_v95 where account_id=p_account);
 if not v_managed and not iq_private.commercial_user_enrolled_v95(p_user) then return true;end if;
 if v_managed and not exists(select 1 from iq_private.saas_manual_provisions_v95 m where m.account_id=p_account and m.user_id=p_user) then return false;end if;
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
commit;
