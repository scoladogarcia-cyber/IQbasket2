-- DRAFT ONLY: apply after product identity draft in an isolated rehearsal.
begin;
create table iq_private.saas_license_audit_v95 (
 id uuid primary key default gen_random_uuid(),
 license_id uuid not null references iq_private.saas_product_licenses_v95(id) on delete restrict,
 actor_id uuid not null references public.user_profiles(id) on delete restrict,
 action text not null check(action in ('GRANT','REVOKE','RENEW','SUSPEND','RESUME')),
 previous_status text,
 next_status text,
 previous_until timestamptz,
 next_until timestamptz,
 reason text not null check(length(trim(reason)) between 3 and 500),
 occurred_at timestamptz not null default now()
);
alter table iq_private.saas_license_audit_v95 enable row level security;
revoke all on table iq_private.saas_license_audit_v95 from public,anon,authenticated;
create index saas_license_audit_v95_license_idx on iq_private.saas_license_audit_v95(license_id,occurred_at);
create function iq_private.require_license_admin_v95() returns void
language plpgsql stable security invoker set search_path='' as $f$
begin
 if auth.uid() is null or public.iq_v3_is_global_superadmin() is not true then
  raise exception 'LICENSE_ADMIN_DENIED' using errcode='42501';
 end if;
end;$f$;
revoke all on function iq_private.require_license_admin_v95() from public,anon,authenticated;
create function iq_private.license_subjects_v95(p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare v_result jsonb;
begin
 perform iq_private.require_license_admin_v95();
 if p_offset is null or p_offset<0 then raise exception 'INVALID_OFFSET'; end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.display_name,q.id),'[]'::jsonb) into v_result
 from (select bs.id,a.display_name,bs.subject_type,coalesce(bs.player_id,bs.team_id,bs.club_id) as subject_id
 from public.saas_billing_subjects bs join public.saas_billing_accounts a on a.id=bs.billing_account_id
 where a.status='ACTIVE' and bs.status='ACTIVE' and bs.valid_from<=now() and (bs.valid_until is null or bs.valid_until>now())
 order by a.display_name,bs.id limit 21 offset p_offset) q;
 return v_result;
end;$f$;
create function iq_private.license_rows_v95(p_subject uuid,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare v_result jsonb;
begin
 perform iq_private.require_license_admin_v95();
 if p_offset is null or p_offset<0 or p_subject is null then raise exception 'INVALID_SCOPE'; end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id),'[]'::jsonb) into v_result
 from (select l.id,l.product_id,l.source_type,l.beneficiary_scope,l.status,l.valid_from,l.valid_until,l.created_at,l.updated_at,
 case when l.status='REVOKED' then 'REVOKED' when l.status='SUSPENDED' then 'SUSPENDED'
 when l.valid_from>now() then 'SCHEDULED' when l.valid_until<=now() then 'EXPIRED'
 when a.status<>'ACTIVE' or bs.status<>'ACTIVE' or bs.valid_from>now() or bs.valid_until<=now() then 'SUSPENDED'
 when l.source_subscription_id is not null and iq_private.saas_subscription_effective(l.source_subscription_id) is not true then 'SUSPENDED'
 else 'ACTIVE' end as effective_status,
 (select e.reason from iq_private.saas_license_audit_v95 e where e.license_id=l.id order by e.occurred_at desc,e.id limit 1) as last_reason
 from iq_private.saas_product_licenses_v95 l join public.saas_billing_subjects bs on bs.id=l.billing_subject_id
 join public.saas_billing_accounts a on a.id=bs.billing_account_id
 where l.billing_subject_id=p_subject order by l.created_at desc,l.id limit 21 offset p_offset) q;
 return v_result;
end;$f$;
create function iq_private.license_grant_v95(p_subject uuid,p_product text,p_until timestamptz,p_reason text)
returns uuid language plpgsql volatile security definer set search_path='' as $f$
declare v_subject public.saas_billing_subjects%rowtype; v_id uuid; v_scope text;
begin
 perform iq_private.require_license_admin_v95();
 if p_reason is null or length(trim(p_reason)) not between 3 and 500 or p_until is null or not isfinite(p_until) or p_until<=now() then raise exception 'INVALID_LICENSE_INPUT'; end if;
 select * into v_subject from public.saas_billing_subjects bs where bs.id=p_subject for update;
 if not found or v_subject.status<>'ACTIVE' or v_subject.valid_from>now() or (v_subject.valid_until is not null and v_subject.valid_until<p_until)
 or not exists(select 1 from public.saas_billing_accounts a where a.id=v_subject.billing_account_id and a.status='ACTIVE') then raise exception 'INVALID_BILLING_SUBJECT'; end if;
 if v_subject.subject_type in ('TEAM','CLUB') and p_product in ('TEAMS','COACHES') then v_scope:='AUTHORIZED_STAFF';
 elsif v_subject.subject_type='PLAYER' and p_product in ('PLAYERS','FAMILIES') then v_scope:='ACCOUNT_MEMBERS';
 else raise exception 'INVALID_PRODUCT_SCOPE'; end if;
 if exists(select 1 from iq_private.saas_product_licenses_v95 l where l.billing_subject_id=p_subject and l.product_id=p_product and l.status='ACTIVE' and (l.valid_until is null or l.valid_until>now()) and l.valid_from<p_until) then raise exception 'LICENSE_OVERLAP'; end if;
 insert into iq_private.saas_product_licenses_v95(billing_subject_id,product_id,beneficiary_scope,source_type,valid_until,created_by)
 values(p_subject,p_product,v_scope,'MANUAL',p_until,auth.uid()) returning id into v_id;
 insert into iq_private.saas_license_audit_v95(license_id,actor_id,action,reason,next_status,next_until) values(v_id,auth.uid(),'GRANT',trim(p_reason),'ACTIVE',p_until);
 return v_id;
end;$f$;
-- Manual lifecycle. Lock the billing subject before its license, consistently
-- with grant. Paid and migration records must be changed by their own workflows.
create function iq_private.license_transition_v95(p_license uuid,p_action text,p_reason text,p_expected_updated_at timestamptz,p_until timestamptz default null)
returns uuid language plpgsql volatile security definer set search_path='' as $f$
declare v_subject public.saas_billing_subjects%rowtype; v_old iq_private.saas_product_licenses_v95%rowtype;
 v_next text; v_until timestamptz; v_subject_id uuid;
begin
 perform iq_private.require_license_admin_v95();
 if p_reason is null or length(trim(p_reason)) not between 3 and 500 or p_action is null or p_action not in ('RENEW','SUSPEND','RESUME','REVOKE') then raise exception 'INVALID_LICENSE_INPUT'; end if;
 select billing_subject_id into v_subject_id from iq_private.saas_product_licenses_v95 where id=p_license;
 if not found then raise exception 'LICENSE_NOT_MANUAL_OR_ACTIVE'; end if;
 select * into v_subject from public.saas_billing_subjects where id=v_subject_id for update;
 if not found then raise exception 'INVALID_BILLING_SUBJECT'; end if;
 select * into v_old from iq_private.saas_product_licenses_v95 where id=p_license for update;
 if not found or v_old.source_type<>'MANUAL' or v_old.status='REVOKED' then raise exception 'LICENSE_NOT_MANUAL_OR_ACTIVE'; end if;
 if p_expected_updated_at is not null and v_old.updated_at is distinct from p_expected_updated_at then raise exception 'LICENSE_CHANGED'; end if;
 if p_action<>'REVOKE' and p_expected_updated_at is null then raise exception 'LICENSE_REVISION_REQUIRED'; end if;
 v_until:=v_old.valid_until;
 v_next:=v_old.status;
 if p_action='REVOKE' then v_next:='REVOKED';
 elsif p_action='SUSPEND' then
  if v_old.status<>'ACTIVE' or v_old.valid_until<=now() then raise exception 'INVALID_LICENSE_TRANSITION'; end if;
  v_next:='SUSPENDED';
 elsif p_action='RESUME' then
  if v_old.status<>'SUSPENDED' or v_old.valid_until<=now() then raise exception 'INVALID_LICENSE_TRANSITION'; end if;
  v_next:='ACTIVE';
 elsif p_action='RENEW' then
  if v_old.status<>'ACTIVE' or v_old.valid_until is null or v_old.valid_until<=now() or p_until is null or not isfinite(p_until) or p_until<=v_old.valid_until then raise exception 'INVALID_LICENSE_RENEWAL'; end if;
  v_until:=p_until;
 end if;
 if p_action<>'RENEW' and p_until is not null then raise exception 'INVALID_LICENSE_INPUT'; end if;
 if p_action in ('RENEW','RESUME') then
  if v_subject.status<>'ACTIVE' or v_subject.valid_from>now() or (v_subject.valid_until is not null and (v_until is null or v_subject.valid_until<v_until))
   or not exists(select 1 from public.saas_billing_accounts a where a.id=v_subject.billing_account_id and a.status='ACTIVE') then raise exception 'INVALID_BILLING_SUBJECT'; end if;
  if exists(select 1 from iq_private.saas_product_licenses_v95 l where l.id<>v_old.id and l.billing_subject_id=v_subject.id and l.product_id=v_old.product_id and l.status='ACTIVE'
   and (l.valid_until is null or l.valid_until>now()) and (v_until is null or l.valid_from<v_until)) then raise exception 'LICENSE_OVERLAP'; end if;
 end if;
 update iq_private.saas_product_licenses_v95 set status=v_next,valid_until=v_until,revoked_at=case when v_next='REVOKED' then clock_timestamp() else null end,updated_at=clock_timestamp() where id=v_old.id;
 insert into iq_private.saas_license_audit_v95(license_id,actor_id,action,reason,previous_status,next_status,previous_until,next_until)
 values(v_old.id,auth.uid(),p_action,trim(p_reason),v_old.status,v_next,v_old.valid_until,v_until);
 return v_old.id;
end;$f$;
create function iq_private.license_revoke_v95(p_license uuid,p_reason text)
returns uuid language sql volatile security definer set search_path='' as $f$
 select iq_private.license_transition_v95(p_license,'REVOKE',p_reason,null,null);
$f$;
-- History is bounded and returned only to an authenticated global superadmin.
create function iq_private.license_history_v95(p_license uuid,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare v_result jsonb;
begin
 perform iq_private.require_license_admin_v95();
 if p_license is null or p_offset is null or p_offset<0 then raise exception 'INVALID_SCOPE'; end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.occurred_at desc,q.id desc),'[]'::jsonb) into v_result
 from (select id,actor_id,action,reason,occurred_at,previous_status,next_status,previous_until,next_until
 from iq_private.saas_license_audit_v95 where license_id=p_license order by occurred_at desc,id desc limit 21 offset p_offset) q;
 return v_result;
end;$f$;
revoke all on function iq_private.license_subjects_v95(integer) from public,anon,authenticated;
grant execute on function iq_private.license_subjects_v95(integer) to authenticated;
create function public.iq_license_subjects_v95(p_offset integer default 0) returns jsonb language sql stable security invoker set search_path='' as $f$ select iq_private.license_subjects_v95(p_offset); $f$;
revoke all on function public.iq_license_subjects_v95(integer) from public,anon,authenticated;
grant execute on function public.iq_license_subjects_v95(integer) to authenticated;
revoke all on function iq_private.license_rows_v95(uuid,integer) from public,anon,authenticated;
grant execute on function iq_private.license_rows_v95(uuid,integer) to authenticated;
create function public.iq_license_rows_v95(p_subject uuid,p_offset integer default 0) returns jsonb language sql stable security invoker set search_path='' as $f$ select iq_private.license_rows_v95(p_subject,p_offset); $f$;
revoke all on function public.iq_license_rows_v95(uuid,integer) from public,anon,authenticated;
grant execute on function public.iq_license_rows_v95(uuid,integer) to authenticated;
revoke all on function iq_private.license_grant_v95(uuid,text,timestamptz,text) from public,anon,authenticated;
grant execute on function iq_private.license_grant_v95(uuid,text,timestamptz,text) to authenticated;
create function public.iq_license_grant_v95(p_subject uuid,p_product text,p_until timestamptz,p_reason text) returns uuid language sql volatile security invoker set search_path='' as $f$ select iq_private.license_grant_v95(p_subject,p_product,p_until,p_reason); $f$;
revoke all on function public.iq_license_grant_v95(uuid,text,timestamptz,text) from public,anon,authenticated;
grant execute on function public.iq_license_grant_v95(uuid,text,timestamptz,text) to authenticated;
revoke all on function iq_private.license_revoke_v95(uuid,text) from public,anon,authenticated;
grant execute on function iq_private.license_revoke_v95(uuid,text) to authenticated;
create function public.iq_license_revoke_v95(p_license uuid,p_reason text) returns uuid language sql volatile security invoker set search_path='' as $f$ select iq_private.license_revoke_v95(p_license,p_reason); $f$;
revoke all on function public.iq_license_revoke_v95(uuid,text) from public,anon,authenticated;
grant execute on function public.iq_license_revoke_v95(uuid,text) to authenticated;
revoke all on function iq_private.license_transition_v95(uuid,text,text,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function iq_private.license_transition_v95(uuid,text,text,timestamptz,timestamptz) to authenticated;
create function public.iq_license_transition_v95(p_license uuid,p_action text,p_reason text,p_expected_updated_at timestamptz,p_until timestamptz default null) returns uuid language sql volatile security invoker set search_path='' as $f$ select iq_private.license_transition_v95(p_license,p_action,p_reason,p_expected_updated_at,p_until); $f$;
revoke all on function public.iq_license_transition_v95(uuid,text,text,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.iq_license_transition_v95(uuid,text,text,timestamptz,timestamptz) to authenticated;
revoke all on function iq_private.license_history_v95(uuid,integer) from public,anon,authenticated;
grant execute on function iq_private.license_history_v95(uuid,integer) to authenticated;
create function public.iq_license_history_v95(p_license uuid,p_offset integer default 0) returns jsonb language sql stable security invoker set search_path='' as $f$ select iq_private.license_history_v95(p_license,p_offset); $f$;
revoke all on function public.iq_license_history_v95(uuid,integer) from public,anon,authenticated;
grant execute on function public.iq_license_history_v95(uuid,integer) to authenticated;
commit;
