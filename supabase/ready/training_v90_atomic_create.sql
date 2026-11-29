-- Additive RPC: legacy entrypoints and all existing rows are unchanged.
-- Invoker composes already-authorized V65 operations in one transaction.
create or replace function public.iq_v90_create_training_record(
 p_team_season_id uuid,p_session_date date,p_title text,p_objective text,
 p_notes text,p_duration_minutes integer,p_intensity numeric,
 p_start_time time,p_end_time time,p_blocks jsonb,p_participants jsonb,
 p_focus_codes text[],p_clone_source_id uuid,p_entry_mode text,p_kind text,p_complete boolean
) returns uuid language plpgsql security invoker set search_path='' as $fn$
declare v_id uuid;
begin
 if auth.uid() is null or not public.iq_account_is_active() then raise exception 'AUTH_REQUIRED'; end if;
 if not public.iq_v4_can_manage_training(p_team_season_id) then raise exception 'TRAINING_MANAGE_DENIED'; end if;
 if p_kind is null or p_kind not in ('TEAM','TECHNIFICATION') then raise exception 'TRAINING_KIND_INVALID'; end if;
 if p_complete is null then raise exception 'TRAINING_COMPLETION_REQUIRED'; end if;
 if p_complete and (p_session_date is null or p_session_date > current_date) then raise exception 'TRAINING_CANNOT_VALIDATE_FUTURE'; end if;
 v_id:=public.iq_v65_create_training_session(p_team_season_id,p_session_date,p_title,p_objective,p_notes,
 p_duration_minutes,p_intensity,p_start_time,p_end_time,p_blocks,p_participants,p_focus_codes,p_clone_source_id,p_entry_mode,p_kind);
 if p_complete then
   perform public.iq_v65_set_training_validation(v_id,p_team_season_id,true);
 end if;
 return v_id;
end
$fn$;
revoke all on function public.iq_v90_create_training_record(uuid,date,text,text,text,integer,numeric,time,time,jsonb,jsonb,text[],uuid,text,text,boolean) from public,anon;
grant execute on function public.iq_v90_create_training_record(uuid,date,text,text,text,integer,numeric,time,time,jsonb,jsonb,text[],uuid,text,text,boolean) to authenticated;
