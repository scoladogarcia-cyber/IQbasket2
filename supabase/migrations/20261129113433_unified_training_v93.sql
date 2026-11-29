-- V93 unified training: additive feedback tables; no backfill or historical rewrites.
begin;
create table iq_private.training_coach_feedback_v93(
 participant_id uuid primary key references public.training_participants(id) on delete restrict,
 scores jsonb not null default '{}'::jsonb,
 requested boolean not null default false,
 updated_at timestamptz not null default now()
);
create table iq_private.training_self_feedback_v93(
 participant_id uuid primary key references public.training_participants(id) on delete restrict,
 author_id uuid not null references public.user_profiles(id),
 scores jsonb not null,
 notes text,
 submitted_at timestamptz not null default now()
);
alter table iq_private.training_coach_feedback_v93 enable row level security;
alter table iq_private.training_self_feedback_v93 enable row level security;
revoke all on iq_private.training_coach_feedback_v93,iq_private.training_self_feedback_v93 from public,anon,authenticated;
create function iq_private.training_scores_valid_v93(p jsonb,keys text[]) returns boolean
language sql immutable set search_path='' as $$
 select case when jsonb_typeof(p)='object' then not exists(
 select 1 from jsonb_each(p) e where not(e.key=any(keys)) or
 (e.value<>'null'::jsonb and (jsonb_typeof(e.value)<>'number' or e.value::text not in ('1','2','3','4','5')))) else false end
$$;
create function iq_private.training_coach_save_v93(pid uuid, scores jsonb, request_new boolean)
returns void language plpgsql security definer set search_path='' as $$
declare sid uuid;
begin
 if auth.uid() is null or not public.iq_account_is_active() then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
 select p.team_season_id into sid from public.training_participants p join public.training_sessions s on s.id=p.training_session_id where p.id=pid and s.status not in ('ARCHIVED','CANCELLED');
 if sid is null or not public.iq_v4_can_manage_training(sid) then raise exception 'TRAINING_DENIED' using errcode='42501'; end if;
 if not iq_private.training_scores_valid_v93(scores,array['PHYSICAL','STRATEGIC','COGNITIVE','SKILLS']) then raise exception 'TRAINING_SCORE_INVALID'; end if;
 if scores='{}'::jsonb and not request_new and not exists(select 1 from iq_private.training_coach_feedback_v93 f where f.participant_id=pid) then return; end if;
 insert into iq_private.training_coach_feedback_v93 as f(participant_id,scores,requested) values(pid,scores,request_new)
 on conflict(participant_id) do update set scores=excluded.scores,requested=f.requested or excluded.requested,updated_at=now();
end $$;
create function iq_private.training_staff_feedback_v93(sid uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not public.iq_account_is_active() or not public.iq_v4_can_manage_training(sid) then raise exception 'TRAINING_DENIED' using errcode='42501'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('participant_id',p.id,'scores',c.scores,'requested',c.requested,'self_scores',f.scores,'self_notes',f.notes,'submitted_at',f.submitted_at)),'[]'::jsonb) into result
 from public.training_participants p join iq_private.training_coach_feedback_v93 c on c.participant_id=p.id
 left join iq_private.training_self_feedback_v93 f on f.participant_id=p.id where p.team_season_id=sid;
 return result;
end $$;
create function iq_private.training_self_owner_v93(pid uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and public.iq_account_is_active() and exists(
 select 1 from public.training_participants p where p.id=pid and (iq_private.player_journey_is_self(p.player_id) or iq_private.iq_v14_player_submission_is_self(p.player_id,p.team_season_id) or exists(select 1 from public.player360_subject_relationships r where r.player_id=p.player_id and r.user_id=auth.uid() and r.relationship_type='SELF' and r.status='ACTIVE' and r.valid_from<=now() and (r.valid_until is null or r.valid_until>now()))))
$$;
create function iq_private.training_self_list_v93() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('participant_id',p.id,'session_id',s.id,'title',s.title,'date',s.session_date,
 'kind',case when s.metadata->>'session_kind_review'='REVIEWED' then s.metadata->>'session_kind' else null end,
 'scores',f.scores,'notes',f.notes,'submitted_at',f.submitted_at) order by s.session_date desc,s.id),'[]'::jsonb)
 from public.training_sessions s join public.training_participants p on p.training_session_id=s.id
 join iq_private.training_coach_feedback_v93 c on c.participant_id=p.id and c.requested
 left join iq_private.training_self_feedback_v93 f on f.participant_id=p.id
 where s.status not in ('ARCHIVED','CANCELLED') and iq_private.training_self_owner_v93(p.id)
$$;
create function iq_private.training_self_submit_v93(pid uuid,scores jsonb,notes text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not iq_private.training_self_owner_v93(pid) or not exists(
 select 1 from iq_private.training_coach_feedback_v93 c join public.training_participants p on p.id=c.participant_id join public.training_sessions s on s.id=p.training_session_id
 where c.participant_id=pid and c.requested and s.session_date<=current_date and s.status not in ('ARCHIVED','CANCELLED')) then raise exception 'TRAINING_SELF_DENIED' using errcode='42501'; end if;
 if not iq_private.training_scores_valid_v93(scores,array['QUALITY','STRENGTH','MENTAL_READINESS','SPEED','MOTOR_COORDINATION','GENERAL_PHYSICAL','CONFIDENCE','ENERGY','MOTIVATION']) or not exists(select 1 from jsonb_each(scores) e where e.value<>'null'::jsonb) or length(coalesce(notes,''))>4000 then raise exception 'TRAINING_SELF_INVALID'; end if;
 insert into iq_private.training_self_feedback_v93 as f(participant_id,author_id,scores,notes) values(pid,auth.uid(),scores,notes)
 on conflict(participant_id) do update set scores=excluded.scores,notes=excluded.notes,submitted_at=now() where f.author_id=auth.uid();
 if not found then raise exception 'TRAINING_SELF_DENIED' using errcode='42501'; end if;
 return true;
end $$;
revoke all on function iq_private.training_scores_valid_v93(jsonb,text[]),iq_private.training_self_owner_v93(uuid),iq_private.training_coach_save_v93(uuid,jsonb,boolean),iq_private.training_staff_feedback_v93(uuid),iq_private.training_self_list_v93(),iq_private.training_self_submit_v93(uuid,jsonb,text) from public,anon,authenticated;
grant execute on function iq_private.training_coach_save_v93(uuid,jsonb,boolean),iq_private.training_staff_feedback_v93(uuid),iq_private.training_self_list_v93(),iq_private.training_self_submit_v93(uuid,jsonb,text) to authenticated;
create function public.iq_v93_training_staff_feedback(p_team_season_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$ select iq_private.training_staff_feedback_v93(p_team_season_id) $$;
create function public.iq_v93_training_self_list() returns jsonb language sql stable security invoker set search_path='' as $$ select iq_private.training_self_list_v93() $$;
create function public.iq_v93_training_self_submit(p_participant_id uuid,p_scores jsonb,p_notes text) returns boolean language sql security invoker set search_path='' as $$ select iq_private.training_self_submit_v93(p_participant_id,p_scores,p_notes) $$;
-- Atomic editor. Existing notes, blocks, objectives, RPE, timestamps and IDs are not replaced wholesale.
create function public.iq_v93_training_save(p_session_id uuid,p_team_season_id uuid,p_revision timestamptz,p_date date,p_title text,p_kind text,p_duration integer,p_notes text,p_areas text[],p_people jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare s public.training_sessions%rowtype; oldp public.training_participants%rowtype; item jsonb; sid uuid; pid uuid; mins integer; att text; newid uuid; isnew boolean; meta jsonb; changed boolean;
begin
 if auth.uid() is null or not public.iq_account_is_active() or not public.iq_v4_can_manage_training(p_team_season_id) then raise exception 'TRAINING_DENIED' using errcode='42501'; end if;
 if not exists(select 1 from public.team_seasons where id=p_team_season_id and data_status='ACTIVE') then raise exception 'TRAINING_SEASON_READONLY'; end if;
 if p_date is null or length(trim(coalesce(p_title,''))) not between 1 and 250 or (p_duration is not null and p_duration not between 1 and 600) or length(coalesce(p_notes,''))>12000 or p_kind not in ('TEAM','TECHNIFICATION') or (p_session_id is null and p_kind is null) or p_areas is null or not (p_areas <@ array['PHYSICAL','STRATEGIC','COGNITIVE','SKILLS']::text[]) or jsonb_typeof(p_people) is distinct from 'array' or jsonb_array_length(p_people)>200 then raise exception 'TRAINING_INVALID'; end if;
 if (select count(*) from jsonb_array_elements(p_people))<>(select count(distinct e->>'player_id') from jsonb_array_elements(p_people) e) then raise exception 'TRAINING_DUPLICATE_PARTICIPANT'; end if;
 if p_session_id is null then
  meta:=jsonb_build_object('v93_areas',p_areas,'session_kind',p_kind,'session_kind_review','REVIEWED');
  insert into public.training_sessions(team_season_id,session_date,title,duration_minutes,notes,metadata,status,created_by,updated_by)
  values(p_team_season_id,p_date,trim(p_title),p_duration,p_notes,meta,case when p_date<=current_date then 'COMPLETED' else 'PLANNED' end,auth.uid(),auth.uid()) returning id into sid;
 else
  select * into s from public.training_sessions where id=p_session_id and team_season_id=p_team_season_id for update;
  if not found or s.status in ('ARCHIVED','CANCELLED') or s.updated_at is distinct from p_revision then raise exception 'TRAINING_STALE_OR_DENIED'; end if;
  sid:=s.id;
  -- Do not silently remove historical attendance or block evidence.
  if exists(select 1 from public.training_participants p where p.training_session_id=sid and not exists(select 1 from jsonb_array_elements(p_people) e where e->>'player_id'=p.player_id::text)) then raise exception 'TRAINING_EXISTING_PARTICIPANT_REMOVAL_REQUIRES_CORRECTION'; end if;
  if exists(select 1 from public.training_participants p join jsonb_array_elements(p_people) e on e->>'player_id'=p.player_id::text where p.training_session_id=sid and p.updated_at is distinct from (e->>'revision')::timestamptz) then raise exception 'TRAINING_PARTICIPANT_STALE'; end if;
  perform 1 from public.training_participants where training_session_id=sid for update;
  meta:=s.metadata||jsonb_build_object('v93_areas',p_areas);
  if p_kind is not null then meta:=meta||jsonb_build_object('session_kind',p_kind,'session_kind_review','REVIEWED'); end if;
  if p_duration is distinct from s.duration_minutes and (s.start_time is not null or s.end_time is not null) then
   meta:=meta||jsonb_build_object('v93_previous_clock',jsonb_build_object('start',s.start_time,'end',s.end_time,'duration',s.duration_minutes));
  end if;
  update public.training_sessions set session_date=p_date,title=trim(p_title),duration_minutes=p_duration,notes=p_notes,metadata=meta,
   start_time=case when p_duration is distinct from s.duration_minutes then null else s.start_time end,
   end_time=case when p_duration is distinct from s.duration_minutes then null else s.end_time end,
   status=case when s.status='PLANNED' and p_date<=current_date then 'COMPLETED' else s.status end,
   updated_by=auth.uid() where id=sid;
 end if;
 for item in select value from jsonb_array_elements(p_people) loop
  pid:=(item->>'player_id')::uuid; mins:=(item->>'minutes')::integer;
  if mins is not null and (mins<0 or mins>600 or (p_duration is not null and mins>p_duration)) or length(coalesce(item->>'notes',''))>4000 then raise exception 'TRAINING_PARTICIPANT_INVALID'; end if;
  select * into oldp from public.training_participants where training_session_id=sid and player_id=pid for update;
  isnew:=not found;
  att:=case when mins is null then 'PLANNED' when mins=0 then 'ABSENT' when p_duration is not null and mins<p_duration then 'PARTIAL' else 'PRESENT' end;
  if isnew then
   insert into public.training_participants(training_session_id,team_season_id,player_id,attendance_status,participated_minutes,notes,captured_by)
   values(sid,p_team_season_id,pid,att,mins,item->>'notes',auth.uid()) returning id into newid;
  else
   newid:=oldp.id;
   if mins is distinct from oldp.participated_minutes or (item->>'notes') is distinct from oldp.notes then
    update public.training_participants set participated_minutes=mins,attendance_status=case when mins is distinct from oldp.participated_minutes then att else oldp.attendance_status end,notes=item->>'notes' where id=newid;
   end if;
  end if;
  perform iq_private.training_coach_save_v93(newid,coalesce(item->'scores','{}'::jsonb),isnew);
 end loop;
 return sid;
end $$;
revoke all on function public.iq_v93_training_save(uuid,uuid,timestamptz,date,text,text,integer,text,text[],jsonb),public.iq_v93_training_staff_feedback(uuid),public.iq_v93_training_self_list(),public.iq_v93_training_self_submit(uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.iq_v93_training_save(uuid,uuid,timestamptz,date,text,text,integer,text,text[],jsonb),public.iq_v93_training_staff_feedback(uuid),public.iq_v93_training_self_list(),public.iq_v93_training_self_submit(uuid,jsonb,text) to authenticated;
commit;
