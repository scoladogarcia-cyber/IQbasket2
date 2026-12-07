-- DRAFT ONLY. NOT part of the V95 core release bundle.
-- Private, empty provider mapping / event and scheduled-report ledgers.
-- No price, subscription, external request, recipient email or cron job is inserted.
begin;
create table iq_private.saas_product_provider_prices_v95(
 id uuid primary key default gen_random_uuid(),
 provider text not null check(length(provider) between 1 and 40),
 environment text not null check(environment in ('TEST','LIVE')),
 provider_price_id text not null check(length(provider_price_id) between 1 and 250),
 plan_id uuid not null references public.saas_plans(id) on delete restrict,
 product_id text not null check(product_id in ('TEAMS','COACHES','PLAYERS','FAMILIES')),
 currency text not null check(currency~'^[A-Z]{3}$'),
 amount_minor bigint not null check(amount_minor>0),
 billing_interval text not null check(billing_interval in ('MONTH','YEAR')),
 status text not null default 'DRAFT' check(status in ('DRAFT','ACTIVE','ARCHIVED')),
 unique(provider,environment,provider_price_id)
);
create table iq_private.saas_checkout_attempts_v95(
 id uuid primary key default gen_random_uuid(),
 requester_user_id uuid not null references public.user_profiles(id) on delete restrict,
 billing_subject_id uuid not null references public.saas_billing_subjects(id) on delete restrict,
 price_id uuid not null references iq_private.saas_product_provider_prices_v95(id) on delete restrict,
 idempotency_key uuid not null,
 status text not null default 'RESERVED' check(status in ('RESERVED','CREATED','EXPIRED','FAILED')),
 provider_session_id text,
 created_at timestamptz not null default now(),
 unique(requester_user_id,idempotency_key)
);
create table iq_private.saas_provider_subscription_bindings_v95(
 id uuid primary key default gen_random_uuid(),
 provider text not null,
 environment text not null check(environment in ('TEST','LIVE')),
 provider_subscription_id text not null,
 subscription_id uuid not null unique references public.saas_subscriptions(id) on delete restrict,
 billing_subject_id uuid not null references public.saas_billing_subjects(id) on delete restrict,
 price_id uuid not null references iq_private.saas_product_provider_prices_v95(id) on delete restrict,
 latest_observed_at timestamptz,
 unique(provider,environment,provider_subscription_id)
);
create table iq_private.saas_provider_event_receipts_v95(
 provider text not null,environment text not null check(environment in ('TEST','LIVE')),
 event_id text not null, payload_sha256 text not null check(payload_sha256~'^[0-9a-f]{64}$'),
 received_at timestamptz not null default now(),
 status text not null default 'RECEIVED' check(status in ('RECEIVED','PROCESSING','APPLIED','IGNORED','RECONCILE','FAILED')),
 binding_id uuid references iq_private.saas_provider_subscription_bindings_v95(id) on delete restrict,
 processed_at timestamptz, error_code text,
 primary key(provider,environment,event_id)
);
create table iq_private.report_schedules_v95(
 id uuid primary key default gen_random_uuid(),
 recipient_user_id uuid not null references public.user_profiles(id) on delete restrict,
 product_id text not null check(product_id in ('TEAMS','COACHES','PLAYERS','FAMILIES')),
 subject_type text not null check(subject_type in ('TEAM','PLAYER')),
 subject_id uuid not null,
 team_season_id uuid references public.team_seasons(id) on delete restrict,
 cadence text not null check(cadence in ('WEEKLY','MONTHLY')),
 timezone text not null check(length(timezone) between 1 and 80),
 local_hour smallint not null check(local_hour between 0 and 23),
 channel text not null check(channel in ('IN_APP','EMAIL')),
 status text not null default 'DRAFT' check(status in ('DRAFT','ACTIVE','PAUSED','REVOKED')),
 consent_version text,consent_at timestamptz,next_run_at timestamptz,
 created_at timestamptz not null default now(),
 check((subject_type='TEAM' and product_id in ('TEAMS','COACHES') and team_season_id is not null) or (subject_type='PLAYER' and product_id in ('PLAYERS','FAMILIES'))),
 check(status<>'ACTIVE' or (consent_version is not null and consent_at is not null and next_run_at is not null))
);
create table iq_private.report_delivery_jobs_v95(
 id uuid primary key default gen_random_uuid(),
 schedule_id uuid not null references iq_private.report_schedules_v95(id) on delete restrict,
 period_from date not null,period_to date not null check(period_to>=period_from),
 status text not null default 'QUEUED' check(status in ('QUEUED','PROCESSING','SENT','SKIPPED','FAILED')),
 attempt_count integer not null default 0 check(attempt_count>=0),
 next_attempt_at timestamptz not null default now(),
 lease_until timestamptz, provider_message_id text,
 created_at timestamptz not null default now(),
 unique(schedule_id,period_from,period_to)
);
create index report_schedules_v95_due_idx on iq_private.report_schedules_v95(next_run_at) where status='ACTIVE';
create index report_delivery_jobs_v95_due_idx on iq_private.report_delivery_jobs_v95(next_attempt_at) where status in ('QUEUED','FAILED');
alter table iq_private.saas_product_provider_prices_v95 enable row level security;
revoke all on table iq_private.saas_product_provider_prices_v95 from public,anon,authenticated;
alter table iq_private.saas_checkout_attempts_v95 enable row level security;
revoke all on table iq_private.saas_checkout_attempts_v95 from public,anon,authenticated;
alter table iq_private.saas_provider_subscription_bindings_v95 enable row level security;
revoke all on table iq_private.saas_provider_subscription_bindings_v95 from public,anon,authenticated;
alter table iq_private.saas_provider_event_receipts_v95 enable row level security;
revoke all on table iq_private.saas_provider_event_receipts_v95 from public,anon,authenticated;
alter table iq_private.report_schedules_v95 enable row level security;
revoke all on table iq_private.report_schedules_v95 from public,anon,authenticated;
alter table iq_private.report_delivery_jobs_v95 enable row level security;
revoke all on table iq_private.report_delivery_jobs_v95 from public,anon,authenticated;
commit;
