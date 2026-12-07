-- DRAFT ONLY. Do not execute after paid licenses exist without export and review.
-- This is for empty rehearsal environments before activation, not cancellation.
begin;
do $guard$
begin
 if exists(select 1 from iq_private.saas_product_licenses_v95) then
  raise exception 'V95_ROLLBACK_REFUSED_LICENSE_HISTORY_EXISTS';
 end if;
end;
$guard$;
drop function public.iq_saas_product_ids_v95(text,uuid,uuid);
drop function iq_private.saas_product_ids_v95(text,uuid,uuid);
drop function iq_private.saas_eligible_products_v95(text,uuid,uuid);
drop function iq_private.saas_context_membership_v95(text,uuid,uuid,boolean);
drop table iq_private.saas_product_licenses_v95;
commit;
