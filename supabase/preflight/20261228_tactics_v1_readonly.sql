-- Read-only preflight; all three prerequisite checks must be true.
select to_regprocedure('iq_private.saas_product_ids_v95(text,uuid,uuid)') is not null as v95_identity,
 to_regprocedure('iq_private.saas_eligible_products_v95(text,uuid,uuid)') is not null as v95_products,
 to_regprocedure('iq_private.saas_boolean_for_account_v95(uuid,text,uuid,uuid,text)') is not null as v95_capability,
 to_regclass('iq_private.tactics_workspace_v1') is null as fresh_install;
select code,is_active,default_boolean from public.saas_entitlement_catalog where code in ('TACTICS_BOARD','TACTICS_PLAYBOOK','TACTICS_INTELLIGENCE');
