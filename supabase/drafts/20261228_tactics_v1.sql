-- DRAFT ONLY. Do not apply to production until V95 commercial prerequisites,
-- controlled rehearsal, backup and permission/entitlement acceptance are approved.
-- One current workspace per existing team-season, immutable revisions for audit.
begin;
do $$
begin
 if to_regprocedure('iq_private.saas_product_ids_v95(text,uuid,uuid)') is null
 or to_regprocedure('iq_private.saas_eligible_products_v95(text,uuid,uuid)') is null
 or to_regprocedure('iq_private.saas_boolean_for_account_v95(uuid,text,uuid,uuid,text)') is null
 then raise exception 'TACTICS_V95_PREREQUISITE_MISSING'; end if;
end $$;

create table iq_private.tactics_workspace_v1(
 team_season_id uuid primary key references public.team_seasons(id),
 revision bigint not null check(revision>=1 and revision<=9007199254740991),
 workspace jsonb not null, updated_by uuid not null, updated_at timestamptz not null default now()
);
create table iq_private.tactics_revision_v1(
 team_season_id uuid not null references public.team_seasons(id),
 revision bigint not null check(revision>=1),workspace jsonb not null,
 actor uuid not null, created_at timestamptz not null default now(),
 primary key(team_season_id,revision)
);
alter table iq_private.tactics_workspace_v1 enable row level security;
alter table iq_private.tactics_revision_v1 enable row level security;
revoke all on iq_private.tactics_workspace_v1,iq_private.tactics_revision_v1 from public,anon,authenticated;

-- Independent explicit capabilities, no plan/product grants or activation here.
-- Catalog remains inactive until owner approves pricing and attaches capabilities
-- to existing verified COACHES licenses. No commercial data is duplicated.
insert into public.saas_entitlement_catalog(code,name,description,category,value_type,default_boolean,is_active) values
 ('TACTICS_BOARD','Tactics board','Scoped tactical diagrams','FEATURE','BOOLEAN',false,false),
 ('TACTICS_PLAYBOOK','Tactics playbook','Ordered references to shared tactical diagrams','FEATURE','BOOLEAN',false,false),
 ('TACTICS_INTELLIGENCE','Tactics intelligence','Reserved for reviewed advanced intelligence','FEATURE','BOOLEAN',false,false);

create function iq_private.tactics_has_capability_v1(p_team uuid,p_season uuid,p_code text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists (select 1 from iq_private.saas_eligible_products_v95('TEAM',p_team,p_season) e
  where e.product_id='COACHES' and iq_private.saas_boolean_for_account_v95(e.billing_account_id,'TEAM',p_team,p_season,p_code) is true)
$$;
create function public.iq_tactics_access_v1(p_team_id uuid,p_team_season_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 deny jsonb:='{"view":false,"create":false,"edit":false,"archive":false,"import":false,"export":false,"review":false,"playbook":false,"share":false,"generate":false,"manage":false}';
 global_admin boolean; staff_role text; writable boolean; identity_snapshot jsonb; board boolean; books boolean;
begin
 if auth.uid() is null or public.iq_account_is_active() is not true then return deny; end if;
 select upper(ts.data_status)='ACTIVE' and upper(ts.status) not in ('ARCHIVED','CLOSED') into writable
 from public.team_seasons ts where ts.id=p_team_season_id and ts.team_id=p_team_id;
 if not found then return deny; end if;
 global_admin:=public.iq_v3_is_global_superadmin() is true;
 if not global_admin then
   -- Do not use global role fallback or legacy assigned_team_ids. Require current
   -- active assignment to the exact team-season, or club-season admin scope.
   select r into staff_role from (
    select upper(m.function_role) r from public.team_season_memberships m
      where m.team_season_id=p_team_season_id and m.user_id=auth.uid() and upper(m.status)='ACTIVE'
    union all
    select upper(c.function_role) from public.club_season_memberships c
      join public.team_seasons ts on ts.id=p_team_season_id
      join public.teams t on t.id=ts.team_id and t.club_id=c.club_id
      where c.season_id=ts.season_id and c.user_id=auth.uid() and upper(c.status)='ACTIVE'
        and upper(c.function_role) in ('ADMIN','COORDINADOR','DIRECTOR_DEPORTIVO')
   ) r where r in ('ADMIN','COORDINADOR','DIRECTOR_DEPORTIVO','ENTRENADOR','ANALISTA')
   order by case when r='ANALISTA' then 2 else 1 end limit 1;
   if staff_role is null then return deny; end if;
 end if;
 identity_snapshot:=iq_private.saas_product_ids_v95('TEAM',p_team_id,p_team_season_id);
 if identity_snapshot->>'status' is distinct from 'VERIFIED' then return deny; end if;
 -- Off by default even for global admin: capability catalog must be active.
 -- Global admin bypass requires verified server-confirmed identity, never client role.
 board:= exists(select 1 from public.saas_entitlement_catalog where code='TACTICS_BOARD' and is_active)
 and ((global_admin and identity_snapshot->>'globalSuperadmin'='true') or
   (identity_snapshot->'productIds' ? 'COACHES' and iq_private.tactics_has_capability_v1(p_team_id,p_team_season_id,'TACTICS_BOARD')));
 if board is not true then return deny; end if;
 books:= exists(select 1 from public.saas_entitlement_catalog where code='TACTICS_PLAYBOOK' and is_active)
 and ((global_admin and identity_snapshot->>'globalSuperadmin'='true') or
   iq_private.tactics_has_capability_v1(p_team_id,p_team_season_id,'TACTICS_PLAYBOOK'));
 writable:=coalesce(writable,false);
 return deny||jsonb_build_object('view',true,'create',writable,'edit',writable,
   'archive',writable and (global_admin or staff_role<>'ANALISTA'),'import',writable,'export',true,
   'review',writable,'playbook',coalesce(books,false));
end $$;

-- Server-side strict schema, not a browser trust boundary. Reject unknown keys
-- so private/raw input cannot silently enter the document.
create function iq_private.tactics_keys_v1(j jsonb, required text[], optional text[] default '{}')
returns boolean language sql immutable set search_path='' as $$
 select coalesce(jsonb_typeof(j)='object' and j ?& required and not exists(
 select 1 from jsonb_object_keys(case when jsonb_typeof(j)='object' then j else '{}'::jsonb end) k
 where not (k=any(required||optional))),false)
$$;
create function iq_private.tactics_text_v1(j jsonb,m integer,empty_ok boolean default false)
returns boolean language sql immutable set search_path='' as $$
 select coalesce(jsonb_typeof(j)='string' and length(j#>>'{}')<=m and (empty_ok or length(btrim(j#>>'{}'))>0),false)
$$;
create function iq_private.tactics_id_v1(j jsonb)
returns boolean language sql immutable set search_path='' as $$
 select coalesce(jsonb_typeof(j)='string' and (j#>>'{}')~'^[A-Za-z0-9_-]{1,80}$',false)
$$;
create function iq_private.tactics_num_v1(j jsonb,lo numeric,hi numeric)
returns boolean language sql immutable set search_path='' as $$
 select case when jsonb_typeof(j)='number' then (j#>>'{}')::numeric between lo and hi else false end
$$;
create function iq_private.tactics_array_v1(j jsonb,m integer,minimum integer default 0)
returns boolean language sql immutable set search_path='' as $$
 select case when jsonb_typeof(j)='array' then jsonb_array_length(j) between minimum and m else false end
$$;
create function iq_private.tactics_point_v1(j jsonb,lim numeric)
returns boolean language sql immutable set search_path='' as $$
 select iq_private.tactics_keys_v1(j,array['x','y']) and iq_private.tactics_num_v1(j->'x',0,15) and iq_private.tactics_num_v1(j->'y',0,lim)
$$;
create function iq_private.tactics_validate_v1(w jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
declare p jsonb; f jsonb; m jsonb; e jsonb; b jsonb; src jsonb; x jsonb; lim numeric;
 play_ids text[]:='{}'; book_ids text[]:='{}'; frame_ids text[]; entity_ids text[]; mark_ids text[]; edge_ids text[]; conditions text[]; entries text[]; source_keys text[]:='{}'; source_key text; balls integer;
begin
 if w is null or octet_length(w::text)>4000000 or not iq_private.tactics_keys_v1(w,array['schema','version','plays','playbooks'])
 or w->>'schema' is distinct from 'iqbasket.tactics.workspace' or w->'version' is distinct from '1'::jsonb
 or not iq_private.tactics_array_v1(w->'plays',100) or not iq_private.tactics_array_v1(w->'playbooks',50) then return false; end if;
 for p in select value from jsonb_array_elements(w->'plays') loop
  if not iq_private.tactics_keys_v1(p,array['id','title','type','court','notes','frames','edges'],array['source'])
  or not iq_private.tactics_id_v1(p->'id') or p->>'id'=any(play_ids) or not iq_private.tactics_text_v1(p->'title',100)
  or not iq_private.tactics_text_v1(p->'notes',1200,true) or p->>'type' not in ('attack','defense','drill','special','scouting')
  or p->>'court' not in ('half','full') or not iq_private.tactics_array_v1(p->'frames',80,1) or not iq_private.tactics_array_v1(p->'edges',240) then return false; end if;
  if jsonb_typeof(p->'court')<>'string' or jsonb_typeof(p->'type')<>'string' then return false; end if;
  play_ids:=array_append(play_ids,p->>'id');lim:=case when p->>'court'='half' then 14 else 28 end;frame_ids:='{}';
  if p ? 'source' then
   src:=p->'source';
   if not iq_private.tactics_keys_v1(src,array['kind','clipId','startMs','endMs']) or src->>'kind' is distinct from 'vision'
   or not iq_private.tactics_id_v1(src->'clipId') or not iq_private.tactics_num_v1(src->'startMs',0,86400000)
   or not iq_private.tactics_num_v1(src->'endMs',0,86400000) then return false; end if;
   if (src->>'endMs')::numeric <= (src->>'startMs')::numeric then return false;end if;
   source_key:=jsonb_build_array(src->'clipId',src->'startMs',src->'endMs')::text;
   if source_key=any(source_keys) then return false;end if;source_keys:=array_append(source_keys,source_key);
  end if;
  for f in select value from jsonb_array_elements(p->'frames') loop
   if not iq_private.tactics_keys_v1(f,array['id','title','durationMs','entities','marks']) or not iq_private.tactics_id_v1(f->'id') or f->>'id'=any(frame_ids)
   or not iq_private.tactics_text_v1(f->'title',100) or not iq_private.tactics_num_v1(f->'durationMs',100,15000)
   or not iq_private.tactics_array_v1(f->'entities',24) or not iq_private.tactics_array_v1(f->'marks',80) then return false;end if;
   frame_ids:=array_append(frame_ids,f->>'id');entity_ids:='{}';mark_ids:='{}';balls:=0;
   for e in select value from jsonb_array_elements(f->'entities') loop
    if not iq_private.tactics_keys_v1(e,array['id','type','label','x','y']) or not iq_private.tactics_id_v1(e->'id') or e->>'id'=any(entity_ids)
    or jsonb_typeof(e->'type')<>'string' or e->>'type' not in ('attacker','defender','ball','cone') or not iq_private.tactics_text_v1(e->'label',12,true)
    or not iq_private.tactics_num_v1(e->'x',0,15) or not iq_private.tactics_num_v1(e->'y',0,lim) then return false;end if;
    entity_ids:=array_append(entity_ids,e->>'id');if e->>'type'='ball' then balls:=balls+1;end if;if balls>1 then return false;end if;
   end loop;
   for m in select value from jsonb_array_elements(f->'marks') loop
    if not iq_private.tactics_keys_v1(m,array['id','type','from','to']) or not iq_private.tactics_id_v1(m->'id') or m->>'id'=any(mark_ids)
    or jsonb_typeof(m->'type')<>'string' or m->>'type' not in ('move','pass','screen','dribble')
    or not iq_private.tactics_point_v1(m->'from',lim) or not iq_private.tactics_point_v1(m->'to',lim) then return false;end if;
    mark_ids:=array_append(mark_ids,m->>'id');
   end loop;
  end loop;
  edge_ids:='{}';conditions:='{}';
  for e in select value from jsonb_array_elements(p->'edges') loop
   if not iq_private.tactics_keys_v1(e,array['id','from','to','condition']) or not iq_private.tactics_id_v1(e->'id') or e->>'id'=any(edge_ids)
   or not iq_private.tactics_id_v1(e->'from') or not iq_private.tactics_id_v1(e->'to') or not e->>'from'=any(frame_ids) or not e->>'to'=any(frame_ids)
   or array_position(frame_ids,e->>'from')>=array_position(frame_ids,e->>'to') or not iq_private.tactics_text_v1(e->'condition',160)
   or (e->>'from'||'|'||lower(btrim(e->>'condition')))=any(conditions) then return false;end if;
   edge_ids:=array_append(edge_ids,e->>'id');conditions:=array_append(conditions,e->>'from'||'|'||lower(btrim(e->>'condition')));
  end loop;
 end loop;
 for b in select value from jsonb_array_elements(w->'playbooks') loop
  if not iq_private.tactics_keys_v1(b,array['id','title','playIds']) or not iq_private.tactics_id_v1(b->'id') or b->>'id'=any(book_ids)
  or not iq_private.tactics_text_v1(b->'title',100) or not iq_private.tactics_array_v1(b->'playIds',100) then return false;end if;
  book_ids:=array_append(book_ids,b->>'id');entries:='{}';
  for x in select value from jsonb_array_elements(b->'playIds') loop
   if not iq_private.tactics_id_v1(x) or not (x#>>'{}')=any(play_ids) or (x#>>'{}')=any(entries) then return false;end if;entries:=array_append(entries,x#>>'{}');
  end loop;
 end loop;
 return true;
end $$;

create function iq_private.tactics_empty_v1() returns jsonb language sql immutable set search_path='' as $$
 select '{"schema":"iqbasket.tactics.workspace","version":1,"plays":[],"playbooks":[]}'::jsonb
$$;
create function public.iq_tactics_load_v1(p_team_id uuid,p_team_season_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare caps jsonb; doc jsonb; rev bigint;
begin
 caps:=public.iq_tactics_access_v1(p_team_id,p_team_season_id);if caps->>'view' is distinct from 'true' then raise exception 'TACTICS_DENIED' using errcode='42501';end if;
 select workspace,revision into doc,rev from iq_private.tactics_workspace_v1 where team_season_id=p_team_season_id;
 doc:=coalesce(doc,iq_private.tactics_empty_v1());
 if caps->>'playbook' is distinct from 'true' then doc:=jsonb_set(doc,'{playbooks}','[]'::jsonb);end if;
 return jsonb_build_object('workspace',doc,'revision',coalesce(rev,0));
end $$;

create function public.iq_tactics_save_v1(p_team_id uuid,p_team_season_id uuid,p_workspace jsonb,p_expected_revision bigint,p_imported boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare caps jsonb; olddoc jsonb; nextdoc jsonb:=p_workspace; rev bigint; item jsonb; prior jsonb; action text; part text;
begin
 if p_expected_revision is null or p_expected_revision<0 or p_imported is null then raise exception 'TACTICS_INVALID' using errcode='22023';end if;
 -- Exact scope guard before taking a lock or inspecting any private rows.
 caps:=public.iq_tactics_access_v1(p_team_id,p_team_season_id);
 if caps->>'view' is distinct from 'true' or (p_imported and caps->>'import' is distinct from 'true') then raise exception 'TACTICS_DENIED' using errcode='42501';end if;
 if not iq_private.tactics_validate_v1(nextdoc) then raise exception 'TACTICS_INVALID' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_team_season_id::text,0));
 -- Re-evaluate authorization after acquiring lock; current membership/licence.
 caps:=public.iq_tactics_access_v1(p_team_id,p_team_season_id);
 if caps->>'view' is distinct from 'true' or (p_imported and caps->>'import' is distinct from 'true') then raise exception 'TACTICS_DENIED' using errcode='42501';end if;
 select workspace,revision into olddoc,rev from iq_private.tactics_workspace_v1 where team_season_id=p_team_season_id for update;
 olddoc:=coalesce(olddoc,iq_private.tactics_empty_v1());rev:=coalesce(rev,0);
 if rev<>p_expected_revision then raise exception 'TACTICS_REVISION_CONFLICT' using errcode='40001';end if;
 if caps->>'playbook' is distinct from 'true' then
  if nextdoc->'playbooks'<>'[]'::jsonb then raise exception 'TACTICS_DENIED' using errcode='42501';end if;
  nextdoc:=jsonb_set(nextdoc,'{playbooks}',olddoc->'playbooks');
  if not iq_private.tactics_validate_v1(nextdoc) then raise exception 'TACTICS_DENIED' using errcode='42501';end if;
 end if;
 foreach part in array array['plays','playbooks'] loop
  for item in select value from jsonb_array_elements(nextdoc->part) loop
   select value into prior from jsonb_array_elements(olddoc->part) where value->>'id'=item->>'id';
   action:=case when prior is null then 'create' when prior<>item then 'edit' else null end;
   if action is not null and caps->>action is distinct from 'true' then raise exception 'TACTICS_DENIED' using errcode='42501';end if;
   if part='plays' and action is not null and (item ? 'source' or prior ? 'source') and (prior is null or prior->'source' is distinct from item->'source') and caps->>'review' is distinct from 'true' then raise exception 'TACTICS_DENIED' using errcode='42501';end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(olddoc->part) a where not exists(select 1 from jsonb_array_elements(nextdoc->part) b where b.value->>'id'=a.value->>'id')) and caps->>'archive' is distinct from 'true' then raise exception 'TACTICS_DENIED' using errcode='42501';end if;
 end loop;
 -- No-op save is idempotent and preserves the immutable revision.
 if nextdoc<>olddoc then
  rev:=rev+1;
  insert into iq_private.tactics_workspace_v1(team_season_id,revision,workspace,updated_by) values(p_team_season_id,rev,nextdoc,auth.uid())
  on conflict(team_season_id) do update set revision=excluded.revision,workspace=excluded.workspace,updated_by=excluded.updated_by,updated_at=now();
  insert into iq_private.tactics_revision_v1(team_season_id,revision,workspace,actor) values(p_team_season_id,rev,nextdoc,auth.uid());
 end if;
 if caps->>'playbook' is distinct from 'true' then nextdoc:=jsonb_set(nextdoc,'{playbooks}','[]'::jsonb);end if;
 return jsonb_build_object('workspace',nextdoc,'revision',rev);
end $$;
-- RPC only; private helper functions never directly executable by clients.
revoke all on function iq_private.tactics_has_capability_v1(uuid,uuid,text),
 iq_private.tactics_keys_v1(jsonb,text[],text[]),iq_private.tactics_text_v1(jsonb,integer,boolean),iq_private.tactics_id_v1(jsonb),
 iq_private.tactics_num_v1(jsonb,numeric,numeric),iq_private.tactics_array_v1(jsonb,integer,integer),
 iq_private.tactics_point_v1(jsonb,numeric),iq_private.tactics_validate_v1(jsonb),iq_private.tactics_empty_v1()
 from public,anon,authenticated;
revoke all on function public.iq_tactics_access_v1(uuid,uuid),public.iq_tactics_load_v1(uuid,uuid),public.iq_tactics_save_v1(uuid,uuid,jsonb,bigint,boolean) from public,anon,authenticated;
grant execute on function public.iq_tactics_access_v1(uuid,uuid),public.iq_tactics_load_v1(uuid,uuid),public.iq_tactics_save_v1(uuid,uuid,jsonb,bigint,boolean) to authenticated;
commit;
