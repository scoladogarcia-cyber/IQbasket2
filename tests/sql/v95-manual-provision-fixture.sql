-- Synthetic additions, after preceding assertions.
alter table public.user_profiles add column first_name text,add column last_name text;
alter table public.teams add column name text;
alter table public.players add column first_name text,add column last_name text;
create table public.user_player_links(user_id uuid,player_id uuid,relation_type text,status text,valid_from timestamptz,valid_until timestamptz);
create table public.player360_subject_relationships(user_id uuid,player_id uuid,relationship_type text,status text,valid_from timestamptz,valid_until timestamptz);
alter table public.saas_plans add column name text,add column account_type text,add column status text default 'ACTIVE',add column is_public boolean default false,add column metadata jsonb default '{}',alter column id set default gen_random_uuid();
alter table public.saas_billing_accounts alter column id set default gen_random_uuid(),alter column status set default 'ACTIVE',add column owner_user_id uuid,add column source text default 'MANUAL',add column metadata jsonb default '{}';
alter table public.saas_billing_subjects alter column id set default gen_random_uuid(),alter column status set default 'ACTIVE',alter column valid_from set default now(),add column source text default 'MANUAL';
alter table public.saas_billing_account_members add column member_role text default 'MEMBER';
alter table public.saas_subscriptions alter column id set default gen_random_uuid(),alter column active set default true,add column status text default 'ACTIVE',add column current_period_start timestamptz,add column current_period_end timestamptz,add column source text default 'MANUAL',add column metadata jsonb default '{}',add column updated_at timestamptz default now();
create function public.iq_account_is_active_for_user(u uuid) returns boolean language sql stable security definer set search_path='' as $f$ select exists(select 1 from public.user_profiles where id=u and active); $f$;
create or replace function iq_private.saas_subscription_effective(s uuid) returns boolean language sql stable security definer set search_path='' as $f$ select exists(select 1 from public.saas_subscriptions x join public.saas_billing_accounts a on a.id=x.billing_account_id join public.saas_plans p on p.id=x.plan_id where x.id=s and x.active and x.status='ACTIVE' and a.status='ACTIVE' and p.status='ACTIVE' and (x.current_period_end is null or x.current_period_end>now())); $f$;
insert into public.saas_entitlement_catalog values ('BASIC_STATS','BOOLEAN',true),('BASIC_TIMELINE','BOOLEAN',true),('GAME_HISTORY','BOOLEAN',true),('LIVE_GAME','BOOLEAN',true),('TRAINING_MANAGEMENT','BOOLEAN',true),('TRAINING_ANALYTICS','BOOLEAN',true),('ADVANCED_ANALYTICS','BOOLEAN',true),('REPORT_EXPORT','BOOLEAN',true),('ROSTER_MANAGEMENT','BOOLEAN',true),('BENCHMARKING','BOOLEAN',true),('PLAYER_PROFILE','BOOLEAN',true),('PLAYER_PASSPORT','BOOLEAN',true),('PLAYER360','BOOLEAN',true),('PLAYER_GOALS','BOOLEAN',true),('DEVELOPMENT_PLAN','BOOLEAN',true),('TECHNIFICATION','BOOLEAN',true),('NUTRITION_RECOVERY','BOOLEAN',true),('FAMILY_INSIGHTS','BOOLEAN',true);

-- Mirror production's owner membership trigger and unique membership key.
alter table public.saas_billing_account_members add constraint synthetic_member_key unique(billing_account_id,user_id);
create function iq_private.saas_sync_billing_owner() returns trigger language plpgsql security definer set search_path='' as $f$ begin
 if new.owner_user_id is not null then
 insert into public.saas_billing_account_members(billing_account_id,user_id,member_role,status) values(new.id,new.owner_user_id,'OWNER','ACTIVE')
 on conflict(billing_account_id,user_id) do update set member_role='OWNER',status='ACTIVE';
 end if;return new;
end;$f$;
create trigger saas_sync_billing_owner after insert or update of owner_user_id on public.saas_billing_accounts for each row execute function iq_private.saas_sync_billing_owner();
