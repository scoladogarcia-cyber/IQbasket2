-- READ ONLY. No user names, emails, UUIDs or sports records in output.
-- Profile status is not the current account gate.
select coalesce(nullif(global_role,''),role,'UNKNOWN') as role,
 public.iq_account_is_active_for_user(id) as effective_active,
 count(*)::int as users
from public.user_profiles group by 1,2 order by 1,2;
select 'active_billing_accounts' as metric,count(*)::int as n from public.saas_billing_accounts where status='ACTIVE'
union all select 'active_billing_subjects',count(*)::int from public.saas_billing_subjects where status='ACTIVE' and valid_from<=now() and (valid_until is null or valid_until>now())
union all select 'active_billing_members',count(distinct user_id)::int from public.saas_billing_account_members where status='ACTIVE'
union all select 'active_player_relationships',count(*)::int from public.player360_subject_relationships where status='ACTIVE' and valid_from<=now() and (valid_until is null or valid_until>now())
union all select 'effective_subscriptions',count(*)::int from public.saas_subscriptions where iq_private.saas_subscription_effective(id);
select 'team_memberships' as kind,function_role as role,status,count(*)::int as records,count(distinct user_id)::int as users from public.team_season_memberships where (valid_from is null or valid_from<=now()) and (valid_until is null or valid_until>now()) group by 1,2,3
union all select 'club_memberships',function_role,status,count(*)::int,count(distinct user_id)::int from public.club_season_memberships where (valid_from is null or valid_from<=now()) and (valid_until is null or valid_until>now()) group by 1,2,3
union all select 'player_links',relation_type,status,count(*)::int,count(distinct user_id)::int from public.user_player_links where (valid_from is null or valid_from<=now()) and (valid_until is null or valid_until>now()) group by 1,2,3 order by 1,2,3;
