-- EMERGENCY DISABLE draft only. After controlled backup/review.
-- No deletion of documents, revisions, historical records, or existing licenses.
begin;
update public.saas_entitlement_catalog set is_active=false where code in ('TACTICS_BOARD','TACTICS_PLAYBOOK','TACTICS_INTELLIGENCE');
revoke execute on function public.iq_tactics_access_v1(uuid,uuid),public.iq_tactics_load_v1(uuid,uuid),public.iq_tactics_save_v1(uuid,uuid,jsonb,bigint,boolean) from authenticated;
commit;
-- For full rollback also set VITE_IQ_TACTICS_V1=false and revert code.
-- Keep private tables until explicit retention and restoration decision.
