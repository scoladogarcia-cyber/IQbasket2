begin;
do $t$ begin
 if exists(select 1 from iq_private.saas_product_provider_prices_v95) or exists(select 1 from iq_private.report_schedules_v95) or exists(select 1 from iq_private.report_delivery_jobs_v95) then raise exception 'FUTURE_ACTIVATED';end if;
 if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='iq_private' and c.relname in ('saas_product_provider_prices_v95','saas_checkout_attempts_v95','saas_provider_subscription_bindings_v95','saas_provider_event_receipts_v95','report_schedules_v95','report_delivery_jobs_v95') and (not c.relrowsecurity or has_table_privilege('authenticated',c.oid,'INSERT') or has_table_privilege('anon',c.oid,'SELECT'))) then raise exception 'FUTURE_LEDGER_PRIVILEGE_LEAK';end if;
end;$t$;
insert into public.user_profiles(id,active,global_role) values('00000000-0000-4000-8000-000000000901',true,null);
do $t$ declare s uuid;begin
 begin insert into iq_private.report_schedules_v95(recipient_user_id,product_id,subject_type,subject_id,cadence,timezone,local_hour,channel,status) values('00000000-0000-4000-8000-000000000901','FAMILIES','PLAYER','00000000-0000-4000-8000-000000000902','MONTHLY','Europe/Madrid',9,'EMAIL','ACTIVE');raise exception 'NO_CONSENT_SCHEDULE_ALLOWED';exception when check_violation then null;end;
 insert into iq_private.report_schedules_v95(recipient_user_id,product_id,subject_type,subject_id,cadence,timezone,local_hour,channel) values('00000000-0000-4000-8000-000000000901','FAMILIES','PLAYER','00000000-0000-4000-8000-000000000902','MONTHLY','Europe/Madrid',9,'EMAIL') returning id into s;
 insert into iq_private.report_delivery_jobs_v95(schedule_id,period_from,period_to) values(s,'2026-11-01','2026-11-30');
 begin insert into iq_private.report_delivery_jobs_v95(schedule_id,period_from,period_to) values(s,'2026-11-01','2026-11-30');raise exception 'DUPLICATE_REPORT_ALLOWED';exception when unique_violation then null;end;
 insert into iq_private.saas_provider_event_receipts_v95(provider,environment,event_id,payload_sha256) values('synthetic','TEST','event-1',repeat('a',64));
 begin insert into iq_private.saas_provider_event_receipts_v95(provider,environment,event_id,payload_sha256) values('synthetic','TEST','event-1',repeat('a',64));raise exception 'DUPLICATE_PROVIDER_EVENT_ALLOWED';exception when unique_violation then null;end;
end;$t$;
rollback;
select 'V95_FUTURE_LEDGER_CONTRACT_OK' as result;
