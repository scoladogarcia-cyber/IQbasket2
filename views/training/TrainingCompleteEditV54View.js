/**
 * Training V54. Extends the stable training view rather than rewriting its
 * creation, attendance or external-development flows. Full editing saves once
 * through the V54 transactional RPC; existing records are never recreated.
 */
import { TrainingView } from '../TrainingView.js';
import { confirmedTrainingModality } from '../../domain/player360/TrainingModality.js';
import { DataStore } from '../../services/DataStore.js';
import { Permission } from '../../security/PermissionService.js';
import { TrainingCompleteEditV54Service } from '../../services/player360/TrainingCompleteEditV54Service.js';
import { TrainingIntelligencePanelV58 } from './TrainingIntelligencePanelV58.js';
import { BLOCK_PARTICIPATION_OPTIONS, BLOCK_EXCEPTION_OPTIONS } from '../../config/trainingEditV54.config.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const num = value => value === '' || value === null || value === undefined ? null : Number(value);
const selected = (options, value) => options.map(([code,label]) => `<option value="${esc(code)}" ${String(code)===String(value)?'selected':''}>${esc(label)}</option>`).join('');
const sameId = (a,b) => String(a)===String(b);
const personName = p => p?.name || [p?.first_name || p?.firstName,p?.last_name || p?.lastName].filter(Boolean).join(' ') || 'Jugador';
function duration(start,end) {
  if(!/^\d\d:\d\d$/.test(start||'')||!/^\d\d:\d\d$/.test(end||''))return null;
  const parse = text => Number(text.slice(0,2))*60+Number(text.slice(3));
  const diff=parse(end)-parse(start);
  return diff>=1 && diff<=600 ? diff : null;
}

export class TrainingCompleteEditV54View extends TrainingView {
  constructor(client=null,auth=null) {
    super(client,auth);
    this.completeService=new TrainingCompleteEditV54Service(this.supabase);
    this.blockAssignments=[];
    this.completeEditReady=false;
    this.editRevisions=new Map();
    this.nextDraftBlock=0;
    this.trainingPlayerIdentities=new Map();
    this.editPlayerDirectoryRows=new Map();
    this.editPlayerQuery='';
    this.editPlayerPage=1;
    this.editPlayerRequestSeq=0;
    this.editPlayerSearchTimer=null;
    this.intelligencePanel=new TrainingIntelligencePanelV58({
      client:this.supabase,
      can:permission=>this._can(permission),
      canEditSession:session=>this._canEditTrainingSession(session),
      getSessions:()=>this.sessions||[],
      getTeamSeasonId:()=>this.teamSeasonId,
      onRefresh:()=>this.render(this.containerId,this.teamId)
    });
  }

  async _load() {
    await super._load();
    this.completeEditReady=false;
    this.blockAssignments=[];
    if(!this.capabilities?.training_core || !(this.sessions||[]).some(session=>this._canEditTrainingSession(session)))return;
    try {
      this.blockAssignments=await this.completeService.listBlockParticipation((this.sessions || []).filter(session => this._canEditTrainingSession(session)));
      this.completeEditReady=true;

      // Resolve identities in the authorized original season, not just the
      // currently selected one. Never use another season's access as a fallback.
      const playersBySeason=new Map();
      for(const session of this.sessions||[]){
        if(!this._canEditTrainingSession(session))continue;
        const seasonId=String(session.team_season_id);
        if(!playersBySeason.has(seasonId))playersBySeason.set(seasonId,new Set());
        for(const participant of session.participants||[]){
          if(participant.player_id)playersBySeason.get(seasonId).add(String(participant.player_id));
        }
      }
      this.trainingPlayerIdentities.clear();
      for(const [seasonId,ids] of playersBySeason){
        if(!ids.size)continue;
        try {
          const identities=await this.playerDirectoryService.resolve({
            teamSeasonId:seasonId,
            playerIds:[...ids]
          });
          (identities||[]).forEach(player=>{
            const id=String(player.player_id||player.id||'');
            if(id)this.trainingPlayerIdentities.set(id,{...player,id,_trainingDirectoryAuthorized:true});
          });
        } catch(identityError) {
          console.warn('[Training V57] Identidades no disponibles para temporada:',identityError?.message||identityError);
        }
      }
    } catch(error) {
      this.lastError=error;
      console.warn('[Training V54] Sin edición completa; lectura de bloques denegada o no disponible:',error);
    }
  }

  _renderAttendanceEditor(session,directory) {
    return sameId(this.editingTrainingId,session.id) ? '' : super._renderAttendanceEditor(session,directory);
  }

  _assignmentRow(assignment={},block={}) {
    const key=block.key || block.id;
    const current=assignment.participation_status || 'NONE';
    return `<div class="v54-assignment" data-block-key="${esc(key)}">
      <span class="v54-assignment-title">${esc(block.title || 'Bloque nuevo')}</span>
      <label>Participación<select class="v54-part-status">${selected(BLOCK_PARTICIPATION_OPTIONS,current)}</select></label>
      <label>Minutos de este bloque<input class="v54-part-block-minutes" type="number" min="0" max="300" step="1" value="${esc(assignment.participated_minutes ?? '')}" placeholder="Sin registrar" /></label>
      <label>Excepcionalidad<select class="v54-part-reason">${selected(BLOCK_EXCEPTION_OPTIONS,assignment.exception_reason || '')}</select></label>
    </div>`;
  }

  _blockRow(block={},index=1) {
    const key=block.key || block.id || `draft-${++this.nextDraftBlock}`;
    return `<div class="v54-block" data-block-key="${esc(key)}" data-block-id="${esc(block.id || '')}">
      <label>Bloque<input class="v54-block-title" maxlength="140" required value="${esc(block.title || '')}" placeholder="Ej. Finalizaciones" /></label>
      <label>Tipo / código<input class="v54-block-code" maxlength="80" value="${esc(block.activity_code || '')}" /></label>
      <label>Minutos<input class="v54-block-minutes" type="number" min="1" max="300" required value="${esc(block.duration_minutes ?? '')}" /></label>
      <label>Intensidad (0–10)<input class="v54-block-intensity" type="number" min="0" max="10" step="0.5" value="${esc(block.intensity ?? '')}" /></label>
      <label>Objetivo<input class="v54-block-objective" maxlength="500" value="${esc(block.objective || '')}" /></label>
      <button class="p360-danger-link v54-remove-block" type="button">Eliminar bloque</button>
    </div>`;
  }

  _participantRow(player,participant,blocks) {
    const pid=String(player.id||player.player_id||'');
    const included=Boolean(participant);
    const existing=Boolean(participant&&!participant._draft);
    const directoryAuthorized=Boolean(player?._trainingDirectoryAuthorized);
    const assignments=this.blockAssignments.filter(row=>sameId(row.participant_id,participant?.id));
    const assigned=new Map(assignments.map(row=>[String(row.block_id),row]));
    const status=included?(participant.attendance_status||'PLANNED'):'PLANNED';
    const guest=String(participant?.participant_origin||'').toUpperCase()==='GUEST' || Boolean(player?._trainingGuest);
    const recordedMinutes=['ABSENT','EXCUSED'].includes(String(status).toUpperCase()) ? 0 : (participant?.participated_minutes ?? this._editSessionTotalMinutes ?? '');
    return `<div class="v54-person" data-player-id="${esc(pid)}" data-existing-participant="${existing?'true':'false'}" data-directory-authorized="${directoryAuthorized?'true':'false'}">
      <label class="v54-person-heading"><input class="v54-person-included" type="checkbox" ${included?'checked':''} />
        <strong>#${esc(player.jersey ?? player.number ?? '—')} · ${esc(personName(player))}</strong>
        ${guest?'<span class="v57-guest-badge">Invitado</span>':''}
      </label>
      <div class="v54-person-details" ${included?'':'hidden'}>
        <div class="v54-person-fields">
          <label>Asistencia<select class="v54-person-status">${selected([
            ['PLANNED','Pendiente'],['PRESENT','Presente'],['PARTIAL','Parcial'],
            ['ABSENT','Ausente'],['EXCUSED','Justificada']
          ],status)}</select></label>
          <label>Minutos reales<input class="v54-person-minutes" type="number" min="0" max="600" step="1" value="${esc(recordedMinutes)}" placeholder="Duración de la sesión" /></label>
          <label>RPE individual<input class="v54-person-rpe" type="number" min="0" max="10" step="0.5" value="${esc(participant?.rpe ?? '')}" placeholder="Sin registrar" /></label>
          <label>Observación breve<input class="v54-person-note" maxlength="240" value="${esc(participant?.notes || '')}" placeholder="Ej. Llegó tarde; sin datos médicos" /></label>
          ${this._can(Permission.CREATE_PLAYER_EVALUATION) && this._can(Permission.VIEW_PLAYER_PASSPORT)
            ? `<button type="button" class="p360-secondary-btn v54-passport-evaluate" data-player-id="${esc(pid)}">🪪 Valorar pasaporte desde esta sesión</button>`
            : ''}
        </div>
        <details class="v54-exceptions"><summary>Participación por bloque y excepcionalidades (opcional)</summary>
          <p>Sin detalle no equivale a asistencia completa. Registra únicamente lo que sepas. Evita anotar diagnósticos médicos.</p>
          <div class="v54-assignment-list">${blocks.map(block=>this._assignmentRow(assigned.get(String(block.id)) || {},{...block,key:block.key||block.id})).join('')}</div>
          <button class="p360-secondary-btn v54-calculate-minutes" type="button">Sumar minutos registrados de los bloques</button>
        </details>
      </div>
    </div>`;
  }

  _editPlayerIdentity(playerId) {
    const id=String(playerId||'');
    return this.editPlayerDirectoryRows.get(id)
      || this.trainingPlayerIdentities.get(id)
      || this._playerDirectory().get(id)
      || DataStore.getPlayerById?.(id)
      || null;
  }

  _renderEditDirectoryRows(rows=[],includedIds=new Set()) {
    this.editPlayerDirectoryRows.clear();
    if(!rows.length)return '<p class="p360-empty-inline">No hay jugadores que coincidan con la búsqueda.</p>';

    return rows.map(raw=>{
      const id=String(raw.player_id||raw.id||'');
      const player={
        ...raw,
        id,
        name:[raw.first_name||raw.firstName,raw.last_name||raw.lastName].filter(Boolean).join(' '),
        jersey:raw.jersey ?? raw.number ?? null,
        primary_position:raw.primary_position||raw.primaryPosition||raw.position||null,
        _trainingDirectoryAuthorized:true,
        _trainingGuest:!raw.is_current_roster
      };
      this.editPlayerDirectoryRows.set(id,player);
      const already=includedIds.has(id);
      const context=raw.is_current_roster?'Plantilla actual':(raw.team_name || (raw.is_current_team?'Histórico del equipo':'Otro jugador'));
      return `<div class="v57-edit-player-result" data-player-id="${esc(id)}">
        <div class="v57-edit-player-copy">
          <strong>#${esc(player.jersey ?? '—')} · ${esc(personName(player))}</strong>
          <small>${esc(player.primary_position||'—')} · ${esc(context||'Jugador disponible')}</small>
        </div>
        <button type="button" class="p360-secondary-btn v57-add-edit-player" data-player-id="${esc(id)}" ${already?'disabled':''}>
          ${already?'Ya incluido':'＋ Añadir'}
        </button>
      </div>`;
    }).join('');
  }

  _renderEditDirectoryShell(session,participants) {
    const fallback={rows:[],total:0,page:1,pages:0};
    const included=new Set([...participants.keys()]);
    const pages=fallback.pages||0;
    return `<div class="v57-edit-directory">
      <div class="v57-edit-search-row">
        <label>Buscar otro jugador<input class="v57-edit-player-search" type="search" placeholder="Nombre, dorsal o equipo…" autocomplete="off" /></label>
        <span class="v57-edit-directory-status" aria-live="polite">${fallback.total||0} disponibles</span>
      </div>
      <p class="p360-card-text">La plantilla actual aparece primero. Puedes buscar otros jugadores a los que tengas acceso; añadirlos al entrenamiento no los incorpora a la plantilla del equipo.</p>
      <div class="v57-edit-player-results">${this._renderEditDirectoryRows(fallback.rows||[],included)}</div>
      <div class="p360-player-pagination v57-edit-pagination">
        <button type="button" class="p360-secondary-btn v57-edit-prev" ${(fallback.page||1)<=1?'disabled':''}>← Anterior</button>
        <span class="v57-edit-page-label">Página ${pages?fallback.page:0} de ${pages} · máximo 10</span>
        <button type="button" class="p360-secondary-btn v57-edit-next" ${!pages||(fallback.page||1)>=pages?'disabled':''}>Siguiente →</button>
      </div>
    </div>`;
  }

  async _refreshEditPlayerDirectory(form,session,{query=this.editPlayerQuery,page=this.editPlayerPage}={}) {
    const results=form.querySelector('.v57-edit-player-results');
    if(!results||!form.querySelector('.v57-edit-add-player')?.open)return;

    this.editPlayerQuery=String(query||'').trim();
    this.editPlayerPage=Math.max(1,Number(page)||1);
    const seq=++this.editPlayerRequestSeq;
    let directory=null;
    try {
      directory=await this.playerDirectoryService.search({
        teamSeasonId:session.team_season_id,
        query:this.editPlayerQuery,
        page:this.editPlayerPage,
        pageSize:10
      });
    } catch(error) {
      console.warn('[Training V57] Directorio de edición no disponible; usando memoria autorizada:',error?.message||error);
    }
    if(seq!==this.editPlayerRequestSeq)return;
    if(!directory)directory={rows:[],total:0,page:1,pages:0,unavailable:true};
    if(directory.pages>0&&this.editPlayerPage>directory.pages){
      this.editPlayerPage=directory.pages;
      return this._refreshEditPlayerDirectory(form,session,{query:this.editPlayerQuery,page:this.editPlayerPage});
    }

    const included=new Set([...form.querySelectorAll('.v54-person')].map(row=>String(row.dataset.playerId)));
    results.innerHTML=this._renderEditDirectoryRows(directory.rows||[],included);
    const status=form.querySelector('.v57-edit-directory-status');
    if(status)status.textContent=directory.unavailable?this.t('training.history.directoryUnavailable','Directorio no disponible. Inténtalo de nuevo.'):`${directory.total||0} disponible${Number(directory.total)===1?'':'s'}`;
    const label=form.querySelector('.v57-edit-page-label');
    if(label)label.textContent=`Página ${directory.pages?directory.page:0} de ${directory.pages||0} · máximo 10`;
    const prev=form.querySelector('.v57-edit-prev');
    const next=form.querySelector('.v57-edit-next');
    if(prev)prev.disabled=(directory.page||1)<=1;
    if(next)next.disabled=!directory.pages||(directory.page||1)>=directory.pages;
  }

  _addPlayerToEditForm(form,session,player) {
    if(!player?.id)return;
    let row=form.querySelector(`.v54-person[data-player-id="${CSS.escape(String(player.id))}"]`);
    if(row){
      const box=row.querySelector('.v54-person-included');
      box.checked=true;
      box.disabled=false;
      row.querySelector('.v54-person-details').hidden=false;
      row.dataset.directoryAuthorized='true';
      this._eligibility(form);
      return;
    }

    const blocks=[...form.querySelectorAll('.v54-block')].map(block=>({
      id:block.dataset.blockId||null,
      key:block.dataset.blockKey,
      title:block.querySelector('.v54-block-title')?.value||'Bloque'
    }));
    const draft={
      _draft:true,
      attendance_status:String(session.session_date||'')<=new Date().toISOString().slice(0,10)?'PRESENT':'PLANNED',
      participated_minutes:null,
      rpe:null,
      notes:''
    };
    const holder=document.createElement('div');
    holder.innerHTML=this._participantRow({...player,_trainingDirectoryAuthorized:true},draft,blocks);
    row=holder.firstElementChild;
    row.dataset.directoryAuthorized='true';
    form.querySelector('.v54-roster').append(row);
    this._eligibility(form);
    const count=form.querySelector('.v57-session-participant-count');
    if(count)count.textContent=String(form.querySelectorAll('.v54-person').length);
  }


  /** One complete editable form, replacing the fragmented metadata-only editor. */
  _renderTrainingEditForm(session={}) {
    if(!this._canEditTrainingSession(session))return '';
    if(!this.completeEditReady)return `<div class="p360-error">No se ha podido verificar el detalle de participantes y bloques. Recarga la pantalla antes de editar; no se guardará parcialmente.</div>`;
    // Historical sessions must not inherit the date limits of the selected season.
    const bounds=sameId(session.team_season_id,this.teamSeasonId) ? this._dateInputBounds() : {min:'',max:''};
    this._editSessionTotalMinutes = this._sessionDuration(session);
    const directory=this._playerDirectory();
    const participants=new Map((session.participants||[]).map(p=>[String(p.player_id),p]));
    const participantPlayers=[...participants.entries()].map(([pid,participant])=>{
      const player=this.trainingPlayerIdentities.get(pid)
        || directory.get(pid)
        || DataStore.getPlayerById?.(pid)
        || {id:pid,name:'Jugador · '+pid.slice(0,8)};
      return {
        ...player,
        id:String(player.id||player.player_id||pid),
        _trainingDirectoryAuthorized:true,
        _trainingGuest:String(participant?.participant_origin||'').toUpperCase()==='GUEST'
      };
    });
    const blocks=[...(session.blocks||[])].sort((a,b)=>Number(a.block_order)-Number(b.block_order));
    this.editRevisions.set(String(session.id),this.completeService.revision(session,this.blockAssignments));
    return `<form class="p360-form p360-inline-editor v54-complete-form v55-simplified-edit p360-v67-unified-edit" data-session-id="${esc(session.id)}">
      <section class="p360-v66-section v55-edit-core" aria-label="Datos generales">
        <div class="p360-v66-section-title"><h3>Datos generales</h3></div>
        <div class="p360-form-grid">
          <label class="p360-span-2">Nombre del entrenamiento<input class="v54-title" required maxlength="140" value="${esc(session.title)}" /></label>
          <label>Fecha<input class="v54-date" type="date" required value="${esc(session.session_date)}" ${bounds.min?`min="${esc(bounds.min)}"`:''} ${bounds.max?`max="${esc(bounds.max)}"`:''}/></label>
          <label>Inicio<input class="v54-start" type="time" required value="${esc(String(session.start_time||'').slice(0,5))}" /></label>
          <label>Fin<input class="v54-end" type="time" required value="${esc(String(session.end_time||'').slice(0,5))}" /></label>
          <label>Duración automática (min)<input class="v54-duration" type="number" readonly aria-readonly="true" value="${esc(this._sessionDuration(session) ?? '')}" /></label>
          <label>Intensidad general 0–10<input class="v54-intensity" type="number" min="0" max="10" step="0.5" value="${esc(session.intensity ?? '')}" /></label>
        </div>
        <div class="p360-v67-kind-note">
          <strong>${esc(this.t("training.history.modality","Modalidad"))}: ${esc(({TEAM:this.t("training.history.formal","Entrenamiento"),TECHNIFICATION:this.t("training.history.tech","Tecnificación")})[confirmedTrainingModality(session)]||this.t("training.history.modalityPending","Pendiente de indicar"))}</strong>
          <small>El selector de tipo permanece en la ficha; guarda esta edición antes de modificar la clasificación.</small>
        </div>
      </section>

      <p class="v54-eligibility-warning p360-error" role="alert" hidden></p>

      <details class="p360-advanced-details v55-edit-roster p360-v67-edit-section" open>
        <summary>Jugadores y tiempo individual · ${participants.size} registrados</summary>
        <section class="p360-subsection" aria-label="Jugadores y tiempo individual">
          <p class="p360-card-text">Modifica asistencia y minutos de cada jugador. Busca y añade otros jugadores sin obligarlos a pertenecer al equipo activo.</p>
          <div class="v54-roster-tools">
            <label class="v54-roster-search-label">Filtrar asignados<input class="v54-roster-search" type="search" placeholder="Nombre o dorsal…" autocomplete="off" /></label>
            <span class="v54-selected-count" role="status" aria-live="polite">${participants.size} seleccionados</span>
            ${sameId(session.team_season_id,this.teamSeasonId) ? '<button type="button" class="p360-secondary-btn v54-all-players">＋ Añadir plantilla actual</button>' : '<span class="p360-card-text">Sesión histórica: añade jugadores desde el buscador de su temporada.</span>'}
            <button type="button" class="p360-secondary-btn v54-check-visible">Marcar visibles</button>
            <button type="button" class="p360-secondary-btn v54-uncheck-visible">Desmarcar visibles</button>
            <button type="button" class="p360-secondary-btn v54-no-players">Desmarcar todos</button>
          </div>
          <div class="v54-roster">${participantPlayers.sort((a,b)=>personName(a).localeCompare(personName(b))).map(player=>this._participantRow(player,participants.get(String(player.id)),blocks)).join('')}</div>
          <details class="v57-edit-add-player"><summary>${esc(this.t("training.history.addGuests","Añadir otros jugadores"))}</summary>
            ${this._renderEditDirectoryShell(session,participants)}
          </details>
          <span class="v57-session-participant-count" hidden>${participants.size}</span>
        </section>
      </details>

      <details class="p360-advanced-details v55-edit-advanced p360-v67-edit-section" open>
        <summary>Contenido trabajado y observaciones</summary>
        <section class="p360-subsection" aria-label="Contenido trabajado">
          <label class="p360-span-2">Objetivo<textarea class="v54-objective" maxlength="500" rows="2">${esc(session.objective||'')}</textarea></label>
          <div class="v55-edit-focuses">
            <div class="v55-edit-section-copy"><strong>Focos de trabajo</strong><small>Selecciona los contenidos registrados en esta sesión.</small></div>
            ${this._renderTrainingFocusChecks(this._trainingFocusCodes(session),'v55-edit-focus')}
          </div>
          <div class="p360-subsection-head"><div><strong>Bloques de trabajo</strong><small>Distribución de actividades y minutos de la sesión.</small></div><button type="button" class="p360-secondary-btn v54-add-block">＋ Añadir bloque</button></div>
          <div class="v54-block-list">${blocks.map((block,i)=>this._blockRow(block,i+1)).join('')}</div>
          <label class="p360-free-note"><span>Observaciones</span><textarea class="v54-notes" maxlength="1000" rows="2" placeholder="${esc(this.t("training.history.guestNote","Observaciones o asistencia de un jugador aún no registrado. Podrás añadirlo al editar la sesión."))}">${esc(session.notes||'')}</textarea></label>
        </section>
      </details>

      <div class="p360-form-actions"><button type="button" class="p360-secondary-btn p360-cancel-training-edit">Cancelar</button><button type="submit" class="p360-primary-btn">Guardar cambios</button></div>
      <p class="v54-save-status" role="status" aria-live="polite"></p>
    </form>`;
  }

  _eligibility(form) {
    const session=this.sessions.find(item=>sameId(item.id,form.dataset.sessionId));
    const eligible=new Set((sameId(session?.team_season_id,this.teamSeasonId)
      ? this._eligiblePlayers(form.querySelector('.v54-date')?.value) : []).map(p=>String(p.id)));
    const invalid=[];
    form.querySelectorAll('.v54-person').forEach(row=>{
      const box=row.querySelector('.v54-person-included');
      const rosterEligible=eligible.has(row.dataset.playerId);
      const directoryAuthorized=row.dataset.directoryAuthorized==='true';
      const existingParticipant=row.dataset.existingParticipant==='true';
      const allowed=rosterEligible||directoryAuthorized||existingParticipant;
      box.disabled=!allowed&&!box.checked;
      row.classList.toggle('v54-ineligible',!allowed);
      row.classList.toggle('v57-training-guest',allowed&&!rosterEligible);
      if(box.checked&&!allowed)invalid.push(row.querySelector('strong')?.textContent||row.dataset.playerId);
    });
    const warning=form.querySelector('.v54-eligibility-warning');
    warning.hidden=!invalid.length;
    warning.textContent=invalid.length?`No tienes alcance para incluir en esta sesión a: ${invalid.join(', ')}.`:'';
    const count=form.querySelector('.v54-selected-count');
    if(count){const value=form.querySelectorAll('.v54-person-included:checked').length;count.textContent=`${value} seleccionado${value===1?'':'s'}`;}
    return !invalid.length;
  }

  _collectComplete(form,session) {
    const date=form.querySelector('.v54-date').value,title=form.querySelector('.v54-title').value.trim();
    const start=form.querySelector('.v54-start').value,end=form.querySelector('.v54-end').value;
    const total=duration(start,end);
    if(!date||!title||total===null||!form.reportValidity()||!this._eligibility(form))throw new Error('Revisa fecha, participantes, título y horario (fin posterior al inicio).');
    const blocks=[...form.querySelectorAll('.v54-block')].map((row,i)=>{
      const minutes=num(row.querySelector('.v54-block-minutes').value);
      const intensity=num(row.querySelector('.v54-block-intensity').value);
      const block={key:row.dataset.blockKey,id:row.dataset.blockId||null,order:i+1,
        title:row.querySelector('.v54-block-title').value.trim(),
        activity_code:row.querySelector('.v54-block-code').value.trim(),
        duration_minutes:minutes,intensity,objective:row.querySelector('.v54-block-objective').value.trim()};
      if(!block.title||!Number.isInteger(minutes)||minutes<1||minutes>300||
        (intensity!==null&&(!Number.isFinite(intensity)||intensity<0||intensity>10)))throw new Error(`Comprueba el bloque ${i+1} y sus minutos.`);
      return block;
    });
    const byKey=new Map(blocks.map(block=>[block.key,block]));
    const participants=[...form.querySelectorAll('.v54-person')].filter(row=>row.querySelector('.v54-person-included').checked).map(row=>{
      const status=row.querySelector('.v54-person-status').value;
      const minutes=num(row.querySelector('.v54-person-minutes').value);
      const rpe=num(row.querySelector('.v54-person-rpe').value);
      if(minutes!==null&&(!Number.isInteger(minutes)||minutes<0||minutes>total))throw new Error('Minutos individuales fuera de la duración del entrenamiento.');
      if(rpe!==null&&(!Number.isFinite(rpe)||rpe<0||rpe>10))throw new Error('RPE individual inválido.');
      if(['ABSENT','EXCUSED'].includes(status)&&minutes!==null&&minutes>0)throw new Error('Una ausencia no puede sumar minutos. Usa asistencia parcial.');
      if(status==='PARTIAL'&&minutes===null)throw new Error('Indica los minutos del jugador con asistencia parcial.');
      const assignments=[...row.querySelectorAll('.v54-assignment')].map(item=>{
        const kind=item.querySelector('.v54-part-status').value;
        if(kind==='NONE')return null;
        const block=byKey.get(item.dataset.blockKey);
        if(!block)throw new Error('Un bloque ha cambiado. Revisa sus excepcionalidades.');
        const value=num(item.querySelector('.v54-part-block-minutes').value);
        if(kind==='PARTIAL'&&(!Number.isInteger(value)||value<1||value>=block.duration_minutes))throw new Error('En un bloque parcial indica minutos mayores que cero y menores que su duración.');
        if(kind==='FULL'&&value!==null&&value!==block.duration_minutes)throw new Error('En un bloque completo los minutos deben coincidir con su duración.');
        if(kind==='NOT_ATTENDED'&&value!==null&&value!==0)throw new Error('Un bloque no realizado tiene cero minutos.');
        if(['ABSENT','EXCUSED'].includes(status)&&kind!=='NOT_ATTENDED')throw new Error('Una ausencia no puede tener bloques realizados.');
        return {key:block.key,status:kind,minutes:kind==='NOT_ATTENDED'?0:kind==='FULL'?block.duration_minutes:value,reason:item.querySelector('.v54-part-reason').value||null};
      }).filter(Boolean);
      return {player_id:row.dataset.playerId,status,minutes,rpe,notes:row.querySelector('.v54-person-note').value.trim(),blocks:assignments};
    });
    const existing=new Set((session.participants||[]).map(p=>String(p.player_id)));
    const kept=new Set(participants.map(p=>p.player_id));
    const removed=[...existing].filter(pid=>!kept.has(pid));
    const intensity=num(form.querySelector('.v54-intensity').value);
    if(intensity!==null&&(!Number.isFinite(intensity)||intensity<0||intensity>10))throw new Error('Intensidad fuera de 0–10.');
    const focusCodes=[...form.querySelectorAll('input[name="v55-edit-focus"]:checked')]
      .map(input=>String(input.value||'').toUpperCase()).filter(Boolean);
    if(!focusCodes.length)throw new Error('Marca al menos un tipo de trabajo.');
    return {date,title,focusCodes,
      objective:form.querySelector('.v54-objective').value.trim(),notes:form.querySelector('.v54-notes').value.trim(),
      start,end,intensity,blocks,participants,removed};
  }

  async _bindEvents(container) {
    await super._bindEvents(container);
    const form=container.querySelector('.v54-complete-form');
    if(!form)return;
    const session=this.sessions.find(row=>sameId(row.id,form.dataset.sessionId));
    if(!session)return;
    const sync=()=>{const value=duration(form.querySelector('.v54-start').value,form.querySelector('.v54-end').value);
      form.querySelector('.v54-duration').value=value===null?'':String(value);};
    form.querySelector('.v54-date').addEventListener('change',async()=>{
      this._eligibility(form);
      await this._refreshEditPlayerDirectory(form,session,{query:this.editPlayerQuery,page:1});
    });
    form.querySelector('.v54-start').addEventListener('input',sync);
    form.querySelector('.v54-end').addEventListener('input',sync);
    form.querySelectorAll('input[name="v55-edit-focus"]').forEach(input=>{
      input.addEventListener('change',()=>{
        input.closest('.p360-focus-chip')?.classList.toggle('is-selected',input.checked);
      });
    });
    const visible=row=>{
      const details=row?.querySelector('.v54-person-details');
      const box=row?.querySelector('.v54-person-included');
      if(details&&box)details.hidden=!box.checked;
    };
    form.addEventListener('change',event=>{
      if(event.target.matches('.v54-person-included')){
        const row=event.target.closest('.v54-person');
        visible(row);
        this._eligibility(form);
      }
    });
    form.querySelector('.v54-all-players')?.addEventListener('click',async()=>{
      this._eligiblePlayers(form.querySelector('.v54-date')?.value).forEach(player=>{
        this._addPlayerToEditForm(form,session,{...player,_trainingDirectoryAuthorized:true});
      });
      this._eligibility(form);
      await this._refreshEditPlayerDirectory(form,session,{query:this.editPlayerQuery,page:this.editPlayerPage});
    });
    // Batch actions only change the draft; destructive removals still require
    // an explicit confirmation and the backend's atomic authorization check.
    const bulk=(checked,visibleOnly=false)=>{
      form.querySelectorAll('.v54-person').forEach(row=>{
        if(visibleOnly&&row.hidden)return;
        const box=row.querySelector('.v54-person-included');
        if(box.disabled&&checked)return;
        box.checked=checked;
        visible(row);
      });
      this._eligibility(form);
    };
    form.querySelector('.v54-no-players').addEventListener('click',()=>bulk(false));
    form.querySelector('.v54-check-visible').addEventListener('click',()=>bulk(true,true));
    form.querySelector('.v54-uncheck-visible').addEventListener('click',()=>bulk(false,true));
    form.addEventListener('click',event=>{
      const addPlayer=event.target.closest('.v57-add-edit-player');
      if(addPlayer){
        const player=this.editPlayerDirectoryRows.get(String(addPlayer.dataset.playerId||''));
        if(player){
          this._addPlayerToEditForm(form,session,player);
          this._refreshEditPlayerDirectory(form,session,{query:this.editPlayerQuery,page:this.editPlayerPage});
        }
        return;
      }
      if(event.target.closest('.v57-edit-prev')){
        this._refreshEditPlayerDirectory(form,session,{query:this.editPlayerQuery,page:Math.max(1,this.editPlayerPage-1)});
        return;
      }
      if(event.target.closest('.v57-edit-next')){
        this._refreshEditPlayerDirectory(form,session,{query:this.editPlayerQuery,page:this.editPlayerPage+1});
        return;
      }
      const passportButton=event.target.closest('.v54-passport-evaluate');
      if(passportButton){
        const playerId=passportButton.dataset.playerId;
        const player=this._editPlayerIdentity(playerId);
        sessionStorage.setItem('iq_passport_training_context',JSON.stringify({
          trainingSessionId:session.id,
          sessionDate:session.session_date,
          sessionTitle:session.title || 'Entrenamiento',
          teamSeasonId:this.teamSeasonId,
          playerId,
          playerName:personName(player),
          context:'T'
        }));
        window.location.hash=`#/passport/${encodeURIComponent(String(playerId))}`;
        return;
      }
      if(event.target.closest('.v54-add-block')) {
        const index=form.querySelectorAll('.v54-block').length+1;
        const placeholder=document.createElement('div');placeholder.innerHTML=this._blockRow({},index);
        const row=placeholder.firstElementChild;
        form.querySelector('.v54-block-list').append(row);
        form.querySelectorAll('.v54-assignment-list').forEach(list=>list.insertAdjacentHTML('beforeend',this._assignmentRow({},{key:row.dataset.blockKey,title:'Bloque nuevo'})));
      }
      const remove=event.target.closest('.v54-remove-block');
      if(remove) {
        const row=remove.closest('.v54-block'),key=row?.dataset.blockKey;
        if(row&&key){row.remove();form.querySelectorAll('.v54-assignment').forEach(item=>{if(item.dataset.blockKey===key)item.remove();});}
      }
      const calculate=event.target.closest('.v54-calculate-minutes');
      if(calculate){
        const parent=calculate.closest('.v54-person');let sum=0,count=0;
        parent.querySelectorAll('.v54-assignment').forEach(item=>{
          const state=item.querySelector('.v54-part-status').value;
          if(state==='NONE')return;
          const block=[...form.querySelectorAll('.v54-block')].find(b=>b.dataset.blockKey===item.dataset.blockKey);
          const value=state==='NOT_ATTENDED'?0:state==='FULL'?num(block?.querySelector('.v54-block-minutes').value):num(item.querySelector('.v54-part-block-minutes').value);
          if(value!==null&&Number.isFinite(value)){sum+=value;count++;}
        });
        if(!count){alert('Registra primero la participación en algún bloque.');return;}
        parent.querySelector('.v54-person-minutes').value=String(sum);
        if(sum>0&&sum<duration(form.querySelector('.v54-start').value,form.querySelector('.v54-end').value))parent.querySelector('.v54-person-status').value='PARTIAL';
      }
    });
    form.addEventListener('input',event=>{
      if(event.target.matches('.v54-block-title')){
        const block=event.target.closest('.v54-block');
        form.querySelectorAll('.v54-assignment').forEach(item=>{
          if(item.dataset.blockKey===block.dataset.blockKey)item.querySelector('.v54-assignment-title').textContent=event.target.value||'Bloque nuevo';
        });
      }
      if(event.target.matches('.v54-roster-search')){
        const query=String(event.target.value||'').trim().toLocaleLowerCase();
        form.querySelectorAll('.v54-person').forEach(row=>{
          const label=row.querySelector('.v54-person-heading strong')?.textContent||'';
          row.hidden=!!query&&!label.toLocaleLowerCase().includes(query);
        });
      }
      if(event.target.matches('.v57-edit-player-search')){
        clearTimeout(this.editPlayerSearchTimer);
        const query=event.target.value;
        this.editPlayerSearchTimer=setTimeout(()=>{
          this._refreshEditPlayerDirectory(form,session,{query,page:1});
        },220);
      }
    });
    this._eligibility(form);
    form.querySelector('.v57-edit-add-player')?.addEventListener('toggle',event=>{if(event.target.open)this._refreshEditPlayerDirectory(form,session,{query:'',page:1});});
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      const status=form.querySelector('.v54-save-status'),save=form.querySelector('button[type="submit"]');
      if(save.disabled)return;
      try {
        const input=this._collectComplete(form,session);
        const names=new Map([
          ...[...this._playerDirectory().values()].map(player=>[String(player.id),personName(player)]),
          ...[...this.trainingPlayerIdentities.values()].map(player=>[String(player.id||player.player_id),personName(player)]),
          ...[...this.editPlayerDirectoryRows.values()].map(player=>[String(player.id||player.player_id),personName(player)])
        ]);
        if(input.removed.length&&!confirm(`Vas a quitar del entrenamiento a ${input.removed.map(pid=>names.get(pid)||pid).join(', ')}. Se eliminarán sus registros de asistencia y participación por bloque de ESTA sesión. ¿Confirmas expresamente la corrección?`))return;
        save.disabled=true;status.textContent='Guardando entrenamiento completo…';
        if(!this._canEditTrainingSession(session))throw new Error('Permiso o temporada cambiados.');
        await this.completeService.saveComplete({session,teamSeasonId:session.team_season_id,
          revision:this.editRevisions.get(String(session.id)),...input,confirmedRemovals:input.removed.length>0});
        this.editingTrainingId=null;
        await this.render(this.containerId,this.teamId);
      }catch(error){console.error('[Training V54] Guardado cancelado:',error);status.textContent=`No se ha guardado nada: ${error.message||error}`;save.disabled=false;}
    });
  }

  async render(containerId='dashboard-content-area',teamId=null) {
    await super.render(containerId,teamId);
    const container=document.getElementById(containerId);
    if(!container)return;
    const root=container.querySelector('.p360-training-view')||container;
    this.intelligencePanel.mount(root);
  }

  _renderStyles() {
    return super._renderStyles().replace('</style>',`
      .v54-complete-form{border:2px solid #1d4ed8;border-radius:14px;margin:12px 0;padding:16px;min-width:0;background:#fff}
      .p360-v67-unified-edit.v54-complete-form{display:grid;gap:0;padding:0;margin:0;border:0;border-radius:0;background:transparent}
      .p360-v67-unified-edit .p360-v66-section{border:0;border-bottom:1px solid #e2e8f0;border-radius:0;background:transparent;padding:18px 20px}
      .p360-v67-unified-edit .p360-v66-section h3{margin:0;font-size:16px}
      .p360-v67-edit-section{margin:0;padding:12px 20px;border:0;border-bottom:1px solid #e2e8f0;border-radius:0}
      .p360-v67-edit-section>summary{font-weight:750;font-size:16px;color:#14243b;cursor:pointer;padding:8px 0}
      .p360-v67-edit-section[open]>summary{margin-bottom:8px}
      .p360-v67-unified-edit .p360-form-actions,.p360-v67-unified-edit .v54-save-status{margin:12px 20px}
      .p360-v67-kind-note{display:grid;gap:4px;color:#334155}
      .p360-v67-kind-note small{font-size:12px;color:#64748b}

      .v55-simplified-edit{display:grid;gap:14px}
      .v55-edit-core{display:grid;gap:12px;border:1px solid #dbeafe;background:#f8fbff;border-radius:12px;padding:12px}
      .v55-edit-focuses{display:grid;gap:9px}
      .v55-edit-section-copy{display:grid;gap:3px}
      .v55-edit-section-copy small{font-size:11px;color:#64748b;line-height:1.45}
      .v55-edit-advanced,.v55-edit-roster{margin:0}
      .v55-edit-advanced>.p360-subsection,.v55-edit-roster>.p360-subsection{margin:12px}
      .v54-block-list,.v54-roster,.v54-assignment-list{display:grid;gap:10px;min-width:0}
      .v54-block,.v54-person{border:1px solid #cbd5e1;border-radius:11px;padding:12px;background:#f8fafc;min-width:0}
      .v54-block,.v54-person-fields,.v54-assignment{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:10px;align-items:end}
      .v54-block label,.v54-person-fields label,.v54-assignment label{display:grid;gap:5px;font-size:12px;min-width:0}
      .v54-block input,.v54-person-fields input,.v54-person-fields select,.v54-assignment input,.v54-assignment select{width:100%;min-width:0;min-height:44px;background:#fff;color:#0f172a;border:1px solid #94a3b8;border-radius:8px;padding:8px}
      .v54-person-heading{display:flex!important;align-items:center;gap:10px;font-size:13px;min-height:44px}
      .v54-person-heading input{width:20px;height:20px;flex:none}
      .v54-person-details{display:grid;gap:12px;margin-top:12px}
      .v54-person-details[hidden],.v54-eligibility-warning[hidden]{display:none!important}
      .v54-exceptions{border-top:1px solid #cbd5e1;padding-top:8px}
      .v54-exceptions summary{font-size:12px;font-weight:800;cursor:pointer;min-height:44px;padding:8px}
      .v54-exceptions p{font-size:11px;color:#475569}
      .v54-assignment{background:#fff;border:1px solid #e2e8f0;border-radius:9px;padding:9px;align-items:center}
      .v54-assignment-title{font-weight:800;font-size:12px;overflow-wrap:anywhere}
      .v54-ineligible{border-color:#f59e0b}.v54-roster-tools{display:flex;gap:8px;flex-wrap:wrap;align-items:end}
      .v54-roster-search-label{display:grid;gap:5px;font-size:12px;font-weight:700;min-width:170px;flex:1}
      .v54-roster-search{width:100%;min-height:44px;padding:8px;border:1px solid #94a3b8;border-radius:8px;background:#fff;color:#0f172a}
      .v54-selected-count{font-size:12px;font-weight:750;color:#334155;padding:10px}
      .v54-person[hidden]{display:none!important}
      .v54-save-status{font-size:12px;font-weight:700;color:#9a3412}
      .v54-passport-evaluate{align-self:end;min-height:44px;border-color:#c4b5fd!important;color:#5b21b6!important;background:#faf5ff!important}
      .v57-edit-add-player{display:grid;gap:10px;border-top:1px solid #e2e8f0;padding-top:12px;margin-top:12px}
      .v57-edit-directory{display:grid;gap:10px}
      .v57-edit-search-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:end}
      .v57-edit-search-row label{display:grid;gap:5px;font-size:11px;font-weight:850}
      .v57-edit-search-row input{width:100%;min-height:44px;border:1px solid #94a3b8;border-radius:9px;padding:9px;background:#fff;color:#0f172a}
      .v57-edit-directory-status{min-height:44px;display:inline-flex;align-items:center;padding:8px 10px;border-radius:9px;background:#ede9fe;color:#5b21b6;font-size:11px;font-weight:900}
      .v57-edit-player-results{display:grid;gap:8px}
      .v57-edit-player-result{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;border:1px solid #e2e8f0;border-radius:10px;background:#fff;padding:9px}
      .v57-edit-player-copy{display:grid;gap:2px;min-width:0}
      .v57-edit-player-copy strong,.v57-edit-player-copy small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .v57-edit-player-copy small{font-size:10px;color:#64748b}
      .v57-guest-badge{display:inline-flex;align-items:center;padding:3px 7px;border-radius:999px;background:#fff7ed;color:#c2410c;font-size:9px;font-weight:900}
      .v57-training-guest{border-color:#fdba74}
      @media(max-width:640px){
        .v54-complete-form{padding:10px}
        .v55-edit-core{padding:10px}
        .v55-edit-core .p360-form-grid{grid-template-columns:1fr 1fr}
        .v55-edit-core .p360-form-grid label:first-child{grid-column:1/-1}
        .v55-edit-core .p360-form-grid label:last-child{grid-column:1/-1}
        .v55-edit-advanced>summary,.v55-edit-roster>summary{line-height:1.35}
        .v54-block,.v54-person-fields,.v54-assignment{grid-template-columns:1fr}
        .v57-edit-search-row,.v57-edit-player-result{grid-template-columns:1fr}
        .v57-edit-player-result button{width:100%}
      }
      @media(max-width:430px){.v55-edit-core .p360-form-grid{grid-template-columns:1fr}.v55-edit-core .p360-form-grid label:first-child,.v55-edit-core .p360-form-grid label:last-child{grid-column:auto}}
    </style>`);
  }
}

export default TrainingCompleteEditV54View;
