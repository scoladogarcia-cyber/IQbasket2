/**
 * Player 360 · Training Core + External Development.
 *
 * UI responsibilities only:
 * - responsive presentation;
 * - local form validation;
 * - permission-aware controls;
 * - delegating persistence to TrainingService.
 *
 * Backend RLS/RPC remains authoritative.
 */

import { DataStore } from "../services/DataStore.js";
import { TranslationStore } from "../services/TranslationStore.js";
import { I18n } from "../services/I18nService.js";
import { Permission } from "../security/PermissionService.js";
import { TrainingService } from "../services/player360/TrainingService.js";
import { TRAINING_HISTORY_PAGE_SIZE } from "../config/training-development.config.js";
import { confirmedTrainingModality, TRAINING_MODALITIES } from "../domain/player360/TrainingModality.js";
import { summarizeTrainingParticipation } from "../domain/player360/TrainingDevelopmentEvidence.js";
import { trainingValidationIssuesV83, trainingValidationErrorCodeV83 } from "../services/player360/TrainingValidationPreflightV83.js";
import { buildTrainingOverviewV83 } from "../services/player360/TrainingOverviewAnalyticsV83.js";
import {exportTrainingEvidenceCsvV75,previewTrainingEvidenceCsvV75} from "../services/exchange/TrainingEvidenceExchangeV75.js";
import {buildTrainingImportPreflightV76} from "../services/exchange/TrainingImportPreflightV76.js";
import {TRAINING_IMPORT_V77_CONFIG,TrainingAttendanceImportServiceV77} from "../services/exchange/TrainingAttendanceImportServiceV77.js";
import {
  EXTERNAL_PROVIDER_LABELS,
  EXTERNAL_PROVIDER_TYPE,
  PLAYER360_SOURCE_TYPE,
  TRAINING_ATTENDANCE_LABELS
} from "../config/player360.config.js";
import {
  TRAINING_FOCUS_OPTIONS,
  TRAINING_FOCUS_LABELS
} from "../config/trainingEditV54.config.js";
import {
  exportTrainingSessionDocx,
  exportTrainingSeasonDocx,
  exportTrainingSeasonCsv
} from "../services/player360/TrainingExportService.js";
import {
  TrainingPlayerDirectoryService,
  TRAINING_PLAYER_PAGE_SIZE
} from "../services/player360/TrainingPlayerDirectoryService.js";

function escapeHtml(value = "") {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function localIsoDate() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")
  ].join("-");
}

function numberOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function displayNumber(value, digits = 0) {
  if (value === null || value === undefined || value === "") return "—";
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return number.toLocaleString(undefined, {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0
  });
}

/**
 * Calculates same-day duration from two HH:MM values.
 * Returns null for incomplete/invalid ranges so UI and backend cannot diverge.
 */
function minutesBetweenTimes(startTime = "", endTime = "") {
  const parse = value => {
    const match = String(value || "").match(/^(\d{2}):(\d{2})$/);
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours > 23 || minutes > 59) return null;
    return (hours * 60) + minutes;
  };

  const start = parse(startTime);
  const end = parse(endTime);
  if (start === null || end === null || end <= start) return null;
  return end - start;
}

function playerName(player = null) {
  if (!player) return "Jugador";
  return (
    player.name
    || [player.first_name, player.last_name].filter(Boolean).join(" ")
    || [player.firstName, player.lastName].filter(Boolean).join(" ")
    || "Jugador"
  );
}

export class TrainingView {
  constructor(supabaseClient = null, authController = null) {
    this.supabase = supabaseClient?.supabase || supabaseClient?.default || supabaseClient;
    this.auth = authController;
    this.service = new TrainingService(this.supabase);
    this.playerDirectoryService = new TrainingPlayerDirectoryService(this.supabase);

    this.activeTab = "training";
    this.sessions = [];
    this.trainingSeasonContexts = new Map();
    this.externalSessions = [];
    this.activityTypes = [];
    this.capabilities = null;
    this.lastError = null;
    this.isLoading = false;
    this.teamId = null;
    this.teamSeasonId = null;
    this.containerId = "dashboard-content-area";
    this.editingTrainingId = null;
    this.trainingDetailId = null;
    this.trainingHistoryFilters = {from:"",to:"",kind:"",focus:"",player:"",status:"ALL"};
    this.trainingValidationFeedback = null;
    this.trainingHistoryPage = 1;
    this.trainingMinutesOverrides = new Map();
    this._trainingImportPlanV77 = null;
    this.editingExternalId = null;

    // V56 training player selector state. Selection is independent from the
    // visible page so searching/pagination never drops already selected players.
    this.trainingPlayerSelection = new Set();
    this.trainingGuestDirectoryOpen = false;
    this.trainingRosterPage = 1;
    this.trainingSelectedIdentities = new Map();
    this.trainingPlayerSelectionKey = "";
    this.trainingPlayerQuery = "";
    this.trainingPlayerPage = 1;
    this.trainingPlayerRequestSeq = 0;
    this.trainingPlayerSearchTimer = null;
  }

  t(key, fallback = "", params = {}) {
    const translated = TranslationStore?.t?.(key, params, fallback) || I18n?.t?.(key, params, fallback) || "";
    if (!translated || translated === key || translated.startsWith("[MISSING:")) {
      return fallback || key;
    }
    return translated;
  }

  _context() {
    return {
      teamId: this.teamId,
      teamSeasonId: this.teamSeasonId
    };
  }

  _can(permission) {
    if (!permission) return false;
    if (typeof this.auth?.canPreview === "function") {
      return Boolean(this.auth.canPreview(permission, this._context()));
    }
    if (typeof this.auth?.can === "function") {
      return Boolean(this.auth.can(permission, this._context()));
    }
    return false;
  }

  _seasonContext() {
    return DataStore.getActiveSeasonContext?.(this.teamId) || null;
  }

  /**
   * Load the actual team/season context of each visible training. The visible
   * history is player-centric; edit rights still belong to the session's own
   * team-season, never to whichever season is selected in the UI.
   */
  async _loadTrainingSeasonContexts() {
    this.trainingSeasonContexts.clear();
    const ids = [...new Set(this.sessions.map(s => String(s.team_season_id || "")).filter(Boolean))];
    if (!ids.length || !this.supabase?.from) return;
    const { data, error } = await this.supabase.from("team_seasons")
      .select("id,team_id,data_status").in("id", ids);
    if (error) {
      console.warn("[Training] No se pudieron verificar los permisos de temporadas históricas:", error);
      return; // Fail closed for seasons other than the currently selected one.
    }
    for (const row of data || []) this.trainingSeasonContexts.set(String(row.id), row);
  }

  /** UI gating only; backend RPC checks permission and season status again. */
  _canForTrainingSession(session, permission) {
    if (!session?.id || String(session.status || "").toUpperCase() === "ARCHIVED") return false;
    const isCurrent = String(session.team_season_id) === String(this.teamSeasonId);
    const season = this.trainingSeasonContexts.get(String(session.team_season_id));
    if (!season && !isCurrent) return false;
    const state = season?.data_status || (isCurrent ? this._seasonContext()?.data_status : null);
    if (state && String(state).toUpperCase() !== "ACTIVE") return false;
    const context = {
      teamId: season?.team_id || (isCurrent ? this.teamId : null),
      teamSeasonId: session.team_season_id
    };
    if (!context.teamId) return false;
    if (typeof this.auth?.canPreview === "function") return Boolean(this.auth.canPreview(permission, context));
    return typeof this.auth?.can === "function" && Boolean(this.auth.can(permission, context));
  }

  _canEditTrainingSession(session) {
    return this._canForTrainingSession(session, Permission.EDIT_TRAINING);
  }

  _defaultDate() {
    const context = this._seasonContext();
    const today = localIsoDate();
    const start = String(context?.start_date || context?.startDate || "").slice(0, 10);
    const end = String(context?.end_date || context?.endDate || "").slice(0, 10);

    if (start && today < start) return start;
    if (end && today > end) return end;
    return today;
  }

  _dateInputBounds() {
    const context = this._seasonContext();
    return {
      min: String(context?.start_date || context?.startDate || "").slice(0, 10),
      max: String(context?.end_date || context?.endDate || "").slice(0, 10)
    };
  }

  _playerDirectory() {
    const participants = DataStore.getSeasonParticipantPlayers?.(this.teamId)
      || DataStore.getTeamPlayers?.(this.teamId)
      || [];

    const all = DataStore.getTeamPlayers?.(this.teamId) || [];
    const map = new Map();

    [...participants, ...all].forEach(player => {
      if (player?.id) map.set(String(player.id), player);
    });

    return map;
  }

  _eligiblePlayers(date) {
    return DataStore.getPlayersEligibleOnDate?.(this.teamId, date)
      || DataStore.getPlayersForActiveSeason?.(this.teamId)
      || DataStore.getTeamPlayers?.(this.teamId)
      || [];
  }

  async _load() {
    this.isLoading = true;
    this.lastError = null;
    this.trainingSeasonContexts.clear();

    try {
      this.capabilities = await this.service.getCapabilities({ force: true });

      if (!this.capabilities?.ready || !this.capabilities?.training_core) {
        this.sessions = [];
        this.externalSessions = [];
        return;
      }

      const [sessions, externalSessions, activityTypes] = await Promise.all([
        this._can(Permission.VIEW_TRAINING)
          ? this.service.listSessions({
              teamSeasonId: this.teamSeasonId,
              allAccessible: true,
              limit: 500
            })
          : Promise.resolve([]),
        this._can(Permission.VIEW_EXTERNAL_DEVELOPMENT)
          ? this.service.listExternalDevelopment({
              teamSeasonId: this.teamSeasonId,
              limit: 100
            })
          : Promise.resolve([]),
        this.service.listActivityTypes({
          teamSeasonId: this.teamSeasonId,
          includeInactive: false
        })
      ]);

      this.sessions = sessions;
      await this._loadTrainingSeasonContexts();
      this.externalSessions = externalSessions;
      this.activityTypes = activityTypes;
    } catch (error) {
      console.error("[TrainingView] Error cargando Player 360 Training:", error);
      this.lastError = error;
      this.capabilities = this.capabilities || { ready: false };
    } finally {
      this.isLoading = false;
    }
  }

  _sessionDuration(session = {}) {
    const stored = numberOrNull(session.duration_minutes);
    if (stored !== null && stored > 0) return stored;
    return minutesBetweenTimes(
      String(session.start_time || "").slice(0, 5),
      String(session.end_time || "").slice(0, 5)
    );
  }

  _trainingFocusCodes(session = {}) {
    const raw = session?.metadata?.training_focus_codes;
    if (Array.isArray(raw) && raw.length) {
      return [...new Set(raw.map(code => String(code || "").trim().toUpperCase()).filter(Boolean))];
    }
    const legacy = String(session?.metadata?.training_type || "").toUpperCase();
    const legacyMap = {
      TECHNICAL: "TECHNICAL",
      SHOOTING: "SHOOT_FINISH",
      TACTICAL: "TACTICAL_TEAM",
      SCRIMMAGE: "GAME_5V5",
      PHYSICAL: "PHYSICAL",
      RECOVERY: "RECOVERY_PREMATCH"
    };
    return legacyMap[legacy] ? [legacyMap[legacy]] : [];
  }

  _trainingFocusLabel(code) {
    const normalized = String(code || "").toUpperCase();
    return this.t("training.focus." + normalized, TRAINING_FOCUS_LABELS[normalized] || normalized);
  }

  _renderTrainingFocusChecks(selectedCodes = [], inputName = "p360-training-focus") {
    const selected = new Set((selectedCodes || []).map(code => String(code).toUpperCase()));
    return `
      <div class="p360-focus-grid" role="group" aria-label="Focos de entrenamiento">
        ${TRAINING_FOCUS_OPTIONS.map(item => `
          <label class="p360-focus-chip ${selected.has(item.code) ? "is-selected" : ""}">
            <input
              type="checkbox"
              name="${escapeHtml(inputName)}"
              value="${escapeHtml(item.code)}"
              ${selected.has(item.code) ? "checked" : ""}
            />
            <span class="p360-focus-icon">${escapeHtml(item.icon)}</span>
            <span>${escapeHtml(this._trainingFocusLabel(item.code))}</span>
          </label>
        `).join("")}
      </div>
    `;
  }

  _quickTrainingTitle(codes = []) {
    const labels = (codes || []).map(code => this._trainingFocusLabel(code)).filter(Boolean);
    if (!labels.length) return "Entrenamiento";
    return `Entrenamiento · ${labels.slice(0, 3).join(" + ")}${labels.length > 3 ? " +" : ""}`;
  }

  _latestSessionDefaults() {
    const session = (this.sessions || []).find(row => String(row?.status || "").toUpperCase() !== "ARCHIVED") || null;
    return {
      start: String(session?.start_time || "").slice(0, 5),
      end: String(session?.end_time || "").slice(0, 5),
      intensity: session?.intensity ?? "",
      focuses: this._trainingFocusCodes(session)
    };
  }

  _sessionSummary() {
    const sessions = this.sessions.filter(session => session.status !== "ARCHIVED");
    const totalMinutes = sessions.reduce(
      (sum, session) => sum + (this._sessionDuration(session) || 0),
      0
    );
    const intensityValues = sessions
      .map(session => Number(session.intensity))
      .filter(Number.isFinite);
    const avgIntensity = intensityValues.length
      ? intensityValues.reduce((sum, value) => sum + value, 0) / intensityValues.length
      : null;
    const participantLoad = sessions.reduce(
      (sum, session) => sum + (session.participants || []).reduce(
        (inner, participant) => inner + (Number(participant.internal_load) || 0),
        0
      ),
      0
    );

    return {
      sessions: sessions.length,
      totalMinutes,
      avgIntensity,
      participantLoad
    };
  }

  _externalSummary() {
    const totalMinutes = this.externalSessions.reduce(
      (sum, session) => sum + (Number(session.duration_minutes) || 0),
      0
    );
    const totalLoad = this.externalSessions.reduce(
      (sum, session) => sum + (Number(session.internal_load) || 0),
      0
    );

    return {
      sessions: this.externalSessions.length,
      totalMinutes,
      totalLoad
    };
  }

  _renderKpi(label, value, helper = "") {
    return `
      <div class="p360-kpi">
        <span class="p360-kpi-label">${escapeHtml(label)}</span>
        <strong class="p360-kpi-value">${escapeHtml(value)}</strong>
        ${helper ? `<span class="p360-kpi-helper">${escapeHtml(helper)}</span>` : ""}
      </div>
    `;
  }

  _renderBlockRow(index = 1, block = {}) {
    return `
      <div class="p360-block-row" data-block-index="${index}">
        <label>
          <span>${escapeHtml(this.t("player360.training.block_title", "Bloque"))}</span>
          <input type="text" class="p360-block-title" value="${escapeHtml(block.title || "")}" placeholder="Ej. Tiro tras bote" />
        </label>
        <label>
          <span>${escapeHtml(this.t("player360.training.activity_code", "Código / tipo"))}</span>
          <input type="text" class="p360-block-code" value="${escapeHtml(block.activity_code || "")}" placeholder="Opcional" />
        </label>
        <label>
          <span>${escapeHtml(this.t("player360.training.duration", "Minutos"))}</span>
          <input type="number" class="p360-block-duration" min="1" max="300" inputmode="numeric" value="${escapeHtml(block.duration_minutes ?? "")}" />
        </label>
        <label>
          <span>${escapeHtml(this.t("player360.training.intensity", "Intensidad 0-10"))}</span>
          <input type="number" class="p360-block-intensity" min="0" max="10" step="0.5" inputmode="decimal" value="${escapeHtml(block.intensity ?? "")}" />
        </label>
        <label class="p360-block-objective">
          <span>${escapeHtml(this.t("player360.training.objective", "Objetivo"))}</span>
          <input type="text" class="p360-block-objective-input" value="${escapeHtml(block.objective || "")}" placeholder="Opcional" />
        </label>
        <button type="button" class="p360-remove-block" aria-label="Eliminar bloque">×</button>
      </div>
    `;
  }

  _trainingSelectionKey(date = "") {
    return `${this.teamSeasonId || ""}:${String(date || "")}`;
  }

  _resetTrainingPlayerSelection(date, selectedIds = null) {
    const ids = selectedIds
      ? (selectedIds || []).map(String)
      : this._eligiblePlayers(date).map(player => String(player.id));
    this.trainingPlayerSelection = new Set(ids.filter(Boolean));
    if(!selectedIds){this.trainingGuestDirectoryOpen=false;this.trainingSelectedIdentities.clear();}
    this.trainingPlayerSelectionKey = this._trainingSelectionKey(date);
    this.trainingRosterPage = 1;
    this.trainingPlayerQuery = "";
    this.trainingPlayerPage = 1;
  }

  _ensureTrainingPlayerSelection(date) {
    const key = this._trainingSelectionKey(date);
    if (this.trainingPlayerSelectionKey !== key) {
      this._resetTrainingPlayerSelection(date);
    }
  }

  _trainingDirectoryFallback(date, query = "", page = 1) {
    const current = this._eligiblePlayers(date);
    const currentById = new Map(current.map(player => [String(player.id), player]));
    // Offline fallback is limited to the active roster, not a cross-club cache.
    const all = current;
    const seen = new Set();
    const rows = [];

    [...current, ...all].forEach(player => {
      const id = String(player?.id || "");
      if (!id || seen.has(id)) return;
      seen.add(id);
      const contextual = currentById.get(id) || player;
      const teamId = contextual.team_id || contextual.teamId || player.team_id || player.teamId || null;
      rows.push({
        player_id: id,
        first_name: contextual.first_name || contextual.firstName || player.first_name || player.firstName || "",
        last_name: contextual.last_name || contextual.lastName || player.last_name || player.lastName || "",
        photo_url: contextual.photo_url || contextual.photoUrl || player.photo_url || player.photoUrl || null,
        jersey: contextual.jersey ?? contextual.number ?? player.jersey ?? player.number ?? null,
        primary_position: contextual.primary_position || contextual.primaryPosition || contextual.position || player.primary_position || player.primaryPosition || player.position || null,
        team_id: teamId,
        team_name: DataStore.getTeamById?.(teamId)?.name || "",
        is_current_roster: currentById.has(id),
        is_current_team: currentById.has(id) || String(teamId || "") === String(this.teamId || "")
      });
    });

    const normalizedQuery = String(query || "").trim().toLowerCase();
    const filtered = normalizedQuery
      ? rows.filter(row => {
          const haystack = [
            row.first_name,
            row.last_name,
            `${row.first_name} ${row.last_name}`,
            `${row.last_name} ${row.first_name}`,
            row.jersey,
            row.primary_position,
            row.team_name
          ].join(" ").toLowerCase();
          return haystack.includes(normalizedQuery);
        })
      : rows;

    filtered.sort((a, b) => {
      const priorityA = a.is_current_roster ? 0 : (a.is_current_team ? 1 : 2);
      const priorityB = b.is_current_roster ? 0 : (b.is_current_team ? 1 : 2);
      if (priorityA !== priorityB) return priorityA - priorityB;
      const jerseyA = Number(a.jersey);
      const jerseyB = Number(b.jersey);
      if (Number.isFinite(jerseyA) && Number.isFinite(jerseyB) && jerseyA !== jerseyB) return jerseyA - jerseyB;
      return `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`, undefined, { sensitivity: "base" });
    });

    const safePage = Math.max(1, Number(page) || 1);
    const start = (safePage - 1) * TRAINING_PLAYER_PAGE_SIZE;
    return {
      rows: filtered.slice(start, start + TRAINING_PLAYER_PAGE_SIZE),
      page: safePage,
      pageSize: TRAINING_PLAYER_PAGE_SIZE,
      total: filtered.length,
      pages: filtered.length ? Math.ceil(filtered.length / TRAINING_PLAYER_PAGE_SIZE) : 0,
      fallback: true
    };
  }

  _renderTrainingPlayerRows(rows = [], {directory=false, rosterIds=new Set()}={}) {
    if (!rows.length) {
      return '<p class="p360-empty-inline">No hay jugadores que coincidan con la búsqueda.</p>';
    }

    return rows.map(player => {
      const id = String(player.player_id || player.id || "");
      const name = [player.first_name, player.last_name].filter(Boolean).join(" ") || playerName(player);
      const checked = this.trainingPlayerSelection.has(id);
      if(directory&&rosterIds.has(id))return `<div class="p360-player-check"><span class="p360-player-main"><strong>${escapeHtml(name)}</strong><small>${escapeHtml(this.t("training.history.inRoster","En plantilla"))}</small></span></div>`;
      const contextLabel = player.is_current_roster
        ? "Plantilla actual"
        : (player.team_name || (player.is_current_team ? "Histórico del equipo" : "Otro jugador"));
      return `
        <label class="p360-player-check ${player.is_current_roster ? "is-current-roster" : ""}">
          <input type="checkbox" name="p360-training-player" value="${escapeHtml(id)}" ${checked ? "checked" : ""} />
          <span class="p360-player-number">#${escapeHtml(player.jersey ?? "—")}</span>
          <span class="p360-player-main">
            <strong>${escapeHtml(name)}</strong>
            <small>${escapeHtml(player.primary_position || "—")} · ${escapeHtml(contextLabel)}</small>
          </span>
          ${checked ? `<span class="p360-player-minutes-field">Minutos individuales <input class="p360-player-minute-input" type="number" min="0" max="600" step="1" data-player-id="${escapeHtml(id)}" value="${escapeHtml(this.trainingMinutesOverrides.get(id) ?? (minutesBetweenTimes(this._formStartValue || '',this._formEndValue || '') ?? ''))}" aria-label="Minutos de ${escapeHtml(name)}"/></span>` : ''}
        </label>
      `;
    }).join("");
  }

  _renderParticipantChecklist(date, selectedIds = null, state = null) {
    if (selectedIds) this._resetTrainingPlayerSelection(date, selectedIds);
    else this._ensureTrainingPlayerSelection(date);

    const roster=this._eligiblePlayers(date).map(p=>({...p,player_id:p.id,is_current_roster:true}));
    const rosterIds=new Set(roster.map(p=>String(p.player_id)));
    const rosterPages=Math.max(1,Math.ceil(roster.length/TRAINING_PLAYER_PAGE_SIZE));
    this.trainingRosterPage=Math.min(rosterPages,Math.max(1,this.trainingRosterPage));
    const rosterStart=(this.trainingRosterPage-1)*TRAINING_PLAYER_PAGE_SIZE;
    const rosterPageRows=roster.slice(rosterStart,rosterStart+TRAINING_PLAYER_PAGE_SIZE);
    for(const row of roster)this.trainingSelectedIdentities.set(String(row.player_id),row);
    const directory=state||{rows:[],page:1,pages:0,total:0};
    for(const row of directory.rows||[])this.trainingSelectedIdentities.set(String(row.player_id||row.id),row);
    const selectedGuests=[...this.trainingPlayerSelection].filter(id=>!rosterIds.has(id)).map(id=>({...this.trainingSelectedIdentities.get(id),player_id:id,is_current_roster:false,is_current_team:false}));
    const visibleGuestIds=new Set(selectedGuests.map(p=>String(p.player_id||p.id)));
    const page = directory.page || 1;
    const pages = directory.pages || 0;
    const total = directory.total || 0;

    return `
      <div class="p360-player-directory" data-date="${escapeHtml(date)}">
        <div class="p360-player-search-row">
          <strong>${escapeHtml(this.t("training.history.roster","Plantilla actual"))}</strong>
          <span class="p360-selected-count" aria-live="polite">${this.trainingPlayerSelection.size} seleccionado${this.trainingPlayerSelection.size === 1 ? "" : "s"}</span>
        </div>
        <div class="p360-participant-tools">
          <button type="button" class="p360-link-btn" id="p360-select-all-players">${escapeHtml(this.t("training.history.selectRoster","Seleccionar plantilla"))}</button>
          <button type="button" class="p360-link-btn" id="p360-select-visible-players">${escapeHtml(this.t("training.history.selectVisible","Seleccionar visibles"))}</button>
          <button type="button" class="p360-link-btn" id="p360-clear-visible-players">${escapeHtml(this.t("training.history.clearVisible","Desmarcar visibles"))}</button>
          <button type="button" class="p360-link-btn" id="p360-clear-all-players">${escapeHtml(this.t("player360.training.clear_all","Ninguno"))}</button>
        </div>
        <div class="p360-player-check-grid p360-roster-grid">${this._renderTrainingPlayerRows(rosterPageRows)}</div>
        ${rosterPages>1?`<div class="p360-player-pagination p360-roster-pagination">
          <button type="button" class="p360-secondary-btn p360-roster-prev" ${this.trainingRosterPage<=1?"disabled":""}>← ${escapeHtml(this.t("training.history.previous","Anteriores"))}</button>
          <span aria-live="polite">${escapeHtml(this.t("training.history.page","Página {page} de {pages}",{page:this.trainingRosterPage,pages:rosterPages}))} · ${roster.length}</span>
          <button type="button" class="p360-secondary-btn p360-roster-next" ${this.trainingRosterPage>=rosterPages?"disabled":""}>${escapeHtml(this.t("training.history.next","Siguientes"))} →</button>
        </div>`:""}
        ${selectedGuests.length?`<strong>${escapeHtml(this.t("training.history.guestsAdded","Otros jugadores seleccionados"))}</strong><div class="p360-player-check-grid p360-selected-guests">${this._renderTrainingPlayerRows(selectedGuests)}</div>`:""}
        <button type="button" class="p360-secondary-btn" id="p360-toggle-guest-directory" aria-expanded="${this.trainingGuestDirectoryOpen}">${escapeHtml(this.t(this.trainingGuestDirectoryOpen?"training.history.closeGuests":"training.history.addGuests",this.trainingGuestDirectoryOpen?"Cerrar directorio":"Añadir otros jugadores"))}</button>
        ${this.trainingGuestDirectoryOpen?`<section class="p360-guest-directory">
          <label>${escapeHtml(this.t("training.history.searchGuests","Buscar jugadores disponibles"))}<input type="search" id="p360-player-search" value="${escapeHtml(this.trainingPlayerQuery)}" autocomplete="off"/></label>
          <p class="p360-card-text">${escapeHtml(this.t("training.history.guestScope","Solo jugadores registrados a los que tienes acceso. No se modifica la plantilla."))}</p>
          ${directory.unavailable?`<p role="status">${escapeHtml(this.t("training.history.directoryUnavailable","Directorio no disponible. Inténtalo de nuevo."))}</p>`:""}
          <div class="p360-player-check-grid p360-guest-results">${(directory.rows||[]).map(row=>visibleGuestIds.has(String(row.player_id||row.id))?`<div class="p360-player-check"><span class="p360-player-main"><strong>${escapeHtml(playerName(row))}</strong><small>${escapeHtml(this.t("training.history.alreadyAdded","Ya incluido"))}</small></span></div>`:this._renderTrainingPlayerRows([row],{directory:true,rosterIds})).join("")||`<p>${escapeHtml(this.t("training.history.noGuests","No hay jugadores disponibles."))}</p>`}</div>
          <div class="p360-player-pagination">
            <button type="button" class="p360-secondary-btn p360-player-prev" ${page<=1?"disabled":""}>← ${escapeHtml(this.t("training.history.previous","Anterior"))}</button>
            <span>${escapeHtml(this.t("training.history.page","Página {page} de {pages}",{page:pages?page:0,pages}))} · ${total} · ${escapeHtml(this.t("training.history.maxTen","máximo 10"))}</span>
            <button type="button" class="p360-secondary-btn p360-player-next" ${!pages||page>=pages?"disabled":""}>${escapeHtml(this.t("training.history.next","Siguiente"))} →</button>
          </div>
        </section>`:""}
      </div>
    `;
  }

  async _refreshTrainingPlayerOptions(container, date, {
    query = this.trainingPlayerQuery,
    page = this.trainingPlayerPage,
    resetSelection = false,
    selectedIds = null
  } = {}) {
    const target = container.querySelector("#p360-training-player-options");
    if (!target) return;

    if (resetSelection || selectedIds) {
      this._resetTrainingPlayerSelection(date, selectedIds);
    } else {
      this._ensureTrainingPlayerSelection(date);
    }

    this.trainingPlayerQuery = String(query || "").trim();
    this.trainingPlayerPage = Math.max(1, Number(page) || 1);
    const requestSeq = ++this.trainingPlayerRequestSeq;

    let directory = null;
    if(this.trainingGuestDirectoryOpen)try {
      directory = await this.playerDirectoryService.search({
        teamSeasonId: this.teamSeasonId,
        query: this.trainingPlayerQuery,
        page: this.trainingPlayerPage,
        pageSize: TRAINING_PLAYER_PAGE_SIZE
      });
    } catch (error) {
      console.warn("[Training V56] Directorio remoto no disponible:",error?.code||"DIRECTORY_UNAVAILABLE");
    }

    if (requestSeq !== this.trainingPlayerRequestSeq) return;

    if (!directory) directory={rows:[],page:1,pages:0,total:0,unavailable:this.trainingGuestDirectoryOpen};
    if(requestSeq!==this.trainingPlayerRequestSeq||!target.isConnected)return;

    if (directory.pages > 0 && this.trainingPlayerPage > directory.pages) {
      this.trainingPlayerPage = directory.pages;
      return this._refreshTrainingPlayerOptions(container, date, {
        query: this.trainingPlayerQuery,
        page: this.trainingPlayerPage
      });
    }

    target.innerHTML = this._renderParticipantChecklist(date, null, directory);
    this._bindParticipantSelectionTools(container);
  }

  /** History controls are independent of the participant search and bind once per render. */
  _bindTrainingHistory(container) {
    // V79: client-side searching/pagination never changes the authorized source.
    const history=container.querySelector(".p360-v79-history");
    if(history&&!history.dataset.bound){
      history.dataset.bound="true";
      const filters=history.querySelectorAll(".p360-v79-filter");
      const rows=[...history.querySelectorAll(".p360-v79-history-row")];
      const selected=()=>[...history.querySelectorAll(".p360-v79-select:checked")].filter(input=>!input.closest(".p360-v79-history-row").hidden);
      const canArchive=session=>this._canForTrainingSession(session,Permission.DELETE_TRAINING);
      const pageSize=TRAINING_HISTORY_PAGE_SIZE;
      const refresh=()=>{
        const f=this.trainingHistoryFilters;
        const matched=rows.filter(row=>{
          const date=row.dataset.date||"";
          return (!f.from||date>=f.from)&&(!f.to||date<=f.to)
            &&(!f.kind||row.dataset.kind===f.kind)
            &&(!f.focus||row.dataset.focus.split(",").includes(f.focus))
            &&(!f.player||row.dataset.players.split(",").includes(f.player))
            &&(f.status==="ALL"||(f.status==="PENDING"?row.dataset.status==="PLANNED":f.status==="OTHER"?!["PLANNED","COMPLETED"].includes(row.dataset.status):row.dataset.status===f.status));
        });
        const pages=Math.max(1,Math.ceil(matched.length/pageSize));
        this.trainingHistoryPage=Math.min(Math.max(1,this.trainingHistoryPage),pages);
        rows.forEach(row=>{row.hidden=true;row.querySelector(".p360-v79-select").checked=false;});
        matched.slice((this.trainingHistoryPage-1)*pageSize,this.trainingHistoryPage*pageSize).forEach(row=>{row.hidden=false;});
        history.querySelector(".p360-v79-result-count").textContent=this.t("training.history.found","{count} entrenamiento(s) encontrados · {total} en el historial.",{count:matched.length,total:rows.length});
        history.querySelector(".p360-v79-page-label").textContent=this.t("training.history.page","Página {page} de {pages}",{page:this.trainingHistoryPage,pages});
        history.querySelector(".p360-v79-prev").disabled=this.trainingHistoryPage<=1;
        history.querySelector(".p360-v79-next").disabled=this.trainingHistoryPage>=pages;
        history.querySelector(".p360-v79-select-page").checked=false;
        updateSelection();
      };
      const updateSelection=()=>{
        const chosen=selected().map(input=>input.closest(".p360-v79-history-row"));
        const count=chosen.filter(row=>row.dataset.validatable==="true").length;
        const archiveCount=chosen.filter(row=>row.dataset.archivable==="true").length;
        const button=history.querySelector(".p360-v79-validate");
        button.disabled=history.dataset.busy==="true"||count===0;
        button.textContent=this.t("training.history.validate","Validar seleccionados ({count})",{count});
        const archiveButton=history.querySelector(".p360-v89-archive");
        if(archiveButton){archiveButton.disabled=history.dataset.busy==="true"||archiveCount===0;archiveButton.textContent=this.t("training.history.archiveSelected","Archivar seleccionados ({count})",{count:archiveCount});}
      };
      filters.forEach(input=>input.addEventListener("change",()=>{
        this.trainingHistoryFilters[input.dataset.filter]=input.value;
        this.trainingHistoryPage=1;refresh();
      }));
      history.querySelector(".p360-v79-prev").addEventListener("click",()=>{this.trainingHistoryPage--;refresh();});
      history.querySelector(".p360-v79-next").addEventListener("click",()=>{this.trainingHistoryPage++;refresh();});
      history.querySelector(".p360-v79-select-page").addEventListener("change",event=>{
        rows.filter(row=>!row.hidden).forEach(row=>{
          const input=row.querySelector(".p360-v79-select");
          if(!input.disabled)input.checked=event.target.checked;
        });updateSelection();
      });
      history.querySelectorAll(".p360-v79-select").forEach(input=>input.addEventListener("change",updateSelection));
      history.querySelector(".p360-v79-validate").addEventListener("click",async event=>{
        if(history.dataset.busy==="true")return;
        const ids=selected().map(input=>input.closest(".p360-v79-history-row").dataset.sessionId);
        const candidates=ids.map(id=>this.sessions.find(s=>String(s.id)===id)).filter(s=>
          this._canEditTrainingSession(s)&&String(s.status).toUpperCase()==="PLANNED"&&s.session_date<=localIsoDate()
          && this._validationIssues(s).length===0);
        if(!candidates.length)return;
        if(!confirm(this.t("training.validation.confirm","¿Validar {count} entrenamientos con asistencia y minutos comprobados?",{count:candidates.length})))return;
        const button=event.currentTarget,status=history.querySelector(".p360-v79-batch-status");
        history.dataset.busy="true";
        history.querySelectorAll(".p360-v79-validate,.p360-v89-archive").forEach(el=>el.disabled=true);
        const failures=[];let succeeded=0;
        for(const session of candidates){
          try{
            const {error}=await this.supabase.rpc("iq_v65_set_training_validation",{
              p_session_id:session.id,p_team_season_id:session.team_season_id,p_validate:true
            });
            if(error)throw error;
            succeeded++;
          }catch(error){
            failures.push({date:session.session_date,title:session.title,code:trainingValidationErrorCodeV83(error)});
          }
        }
        this.trainingValidationFeedback={passed:succeeded,details:failures};
        status.textContent=this._validationFeedbackCopy();
        // These RPC calls are not an atomic batch: preserve partial-success evidence.
        await this.render(this.containerId,this.teamId);
        if(failures.length)alert(this._validationFeedbackCopy());
      });
      history.querySelector(".p360-v89-archive")?.addEventListener("click",async event=>{
        if(history.dataset.busy==="true")return;
        const ids=selected().map(input=>input.closest(".p360-v79-history-row").dataset.sessionId);
        const candidates=ids.map(id=>this.sessions.find(s=>String(s.id)===id)).filter(canArchive);
        if(!candidates.length||!confirm(this.t("training.history.archiveConfirm","¿Archivar {count} entrenamientos? Se conservará su histórico.",{count:candidates.length})))return;
        history.dataset.busy="true";
        history.querySelectorAll(".p360-v79-validate,.p360-v89-archive").forEach(el=>el.disabled=true);
        let passed=0,failed=0;
        for(const session of candidates){
          try{if(!await this.service.archiveSession(session.id))throw new Error("TRAINING_ARCHIVE_FAILED");passed++;}
          catch(error){failed++;console.warn("[Training] Archive failed",error?.code||"TRAINING_ARCHIVE_FAILED");}
        }
        await this.render(this.containerId,this.teamId);
        alert(this.t("training.history.archiveResult","{passed} archivados; {failed} no archivados.",{passed,failed}));
      });
      refresh();
    }


  }

  _renderTrainingForm() {
    if (!this._can(Permission.CREATE_TRAINING)) return "";

    const date = this._defaultDate();
    const bounds = this._dateInputBounds();
    const defaults = this._latestSessionDefaults();
    this._formStartValue = defaults.start;
    this._formEndValue = defaults.end;
    const recent = (this.sessions || [])
      .filter(session => String(session?.status || "").toUpperCase() !== "ARCHIVED")
      .slice(0, 8);

    return `
      <details class="p360-create-panel p360-quick-create" id="p360-create-training-panel">
        <summary>
          <span>⚡</span>
          ${escapeHtml(this.t("player360.training.create", "Entreno rápido"))}
          <small>Nombre, duración y asistentes; los detalles adicionales son opcionales.</small>
        </summary>

        <form id="p360-training-form" class="p360-form">
          ${recent.length ? `
            <div class="p360-clone-bar">
              <div>
                <strong>📋 ¿Se parece a uno anterior?</strong>
                <span>Copia estructura, horario y focos. Nunca copia asistencia real, RPE ni evidencias.</span>
              </div>
              <select id="p360-clone-source" aria-label="Entrenamiento a copiar">
                <option value="">Selecciona uno anterior…</option>
                ${recent.map(session => `
                  <option value="${escapeHtml(session.id)}">
                    ${escapeHtml(session.session_date)} · ${escapeHtml(session.title || "Entrenamiento")}
                  </option>
                `).join("")}
              </select>
              <button type="button" class="p360-secondary-btn" id="p360-clone-training">Usar como base</button>
            </div>
          ` : ""}

          <input type="hidden" id="p360-training-clone-source-id" value="" />

          <label class="p360-free-note"><span>Nombre del entrenamiento</span><input type="text" id="p360-training-title" maxlength="140" value="Entrenamiento" required /></label>
          <label class="p360-free-note"><span>${escapeHtml(this.t("training.history.modality","Modalidad"))}</span>
            <select id="p360-training-kind" required>
              <option value="TEAM">${escapeHtml(this.t("training.history.formal","Entrenamiento"))}</option>
              <option value="TECHNIFICATION">${escapeHtml(this.t("training.history.tech","Tecnificación"))}</option>
            </select>
          </label>
          <div class="p360-quick-grid">
            <label>
              <span>Fecha</span>
              <input
                type="date"
                id="p360-training-date"
                value="${escapeHtml(date)}"
                ${bounds.min ? `min="${escapeHtml(bounds.min)}"` : ""}
                ${bounds.max ? `max="${escapeHtml(bounds.max)}"` : ""}
                required
              />
            </label>
            <label>
              <span>Inicio</span>
              <input type="time" id="p360-training-start-time" value="${escapeHtml(defaults.start)}" required />
            </label>
            <label>
              <span>Fin</span>
              <input type="time" id="p360-training-end-time" value="${escapeHtml(defaults.end)}" required />
            </label>
            <label class="p360-duration-readonly">
              <span>Duración</span>
              <input
                type="number"
                id="p360-training-duration"
                readonly
                aria-readonly="true"
                value="${escapeHtml(minutesBetweenTimes(defaults.start, defaults.end) ?? "")}"
                placeholder="—"
              />
            </label>
          </div>

          <section class="p360-focus-section">
            <div>
              <strong>¿Qué se trabajó?</strong>
              <small>Marca uno o varios. Son categorías amplias para registrar la sesión sin pensar demasiado.</small>
            </div>
            ${this._renderTrainingFocusChecks([])}
          </section>

          <label class="p360-free-note">
            <span>Algo más que quieras dejar escrito <small>(opcional)</small></span>
            <textarea id="p360-training-notes" rows="2" maxlength="1000" placeholder="${escapeHtml(this.t("training.history.guestNote","Observaciones o asistencia de un jugador aún no registrado. Podrás añadirlo al editar la sesión."))}"></textarea>
          </label>

          <section class="p360-subsection p360-quick-players">
            <div class="p360-subsection-head">
              <div>
                <strong>Jugadores del entrenamiento</strong>
                <small>${escapeHtml(this.t("training.history.rosterHint","Selecciona la plantilla habitual y añade otros jugadores registrados si hace falta."))}</small>
              </div>
            </div>
            <div id="p360-training-player-options">
              ${this._renderParticipantChecklist(date)}
            </div>
          </section>

          <details class="p360-advanced-details" id="p360-training-advanced">
            <summary>Más detalles · opcional</summary>
            <div class="p360-form-grid">
              <label>
                <span>Intensidad general 0–10</span>
                <input type="number" id="p360-training-intensity" min="0" max="10" step="0.5" inputmode="decimal" />
              </label>
              <label class="p360-span-2">
                <span>Objetivo principal</span>
                <textarea id="p360-training-objective" rows="2" maxlength="500" placeholder="Solo si quieres concretarlo"></textarea>
              </label>
            </div>

            <section class="p360-subsection">
              <div class="p360-subsection-head">
                <div>
                  <strong>Bloques de trabajo</strong>
                  <small>Opcional. Úsalos solo cuando te interese repartir contenidos/minutos con más precisión.</small>
                </div>
                <button type="button" class="p360-secondary-btn" id="p360-add-block">＋ Añadir bloque</button>
              </div>
              <div id="p360-blocks-container"></div>
            </section>

          </details>

          <div class="p360-form-actions">
            <button type="button" class="p360-secondary-btn p360-cancel-create" id="p360-cancel-training">Cancelar</button>
            <button type="submit" class="p360-primary-btn">Guardar entrenamiento</button>
          </div>
        </form>
      </details>
    `;
  }

  _attendanceStatusOptions(selected = "PLANNED") {
    return Object.entries(TRAINING_ATTENDANCE_LABELS)
      .map(([value, label]) => `
        <option value="${value}" ${String(selected).toUpperCase() === value ? "selected" : ""}>
          ${escapeHtml(label)}
        </option>
      `)
      .join("");
  }

  _renderAttendanceEditor(session, directory) {
    if (!this._can(Permission.EDIT_TRAINING)) return "";

    const existing = new Set(
      (session.participants || []).map(row => String(row.player_id))
    );
    const eligible = this._eligiblePlayers(session.session_date)
      .filter(player => !existing.has(String(player.id)));
    const plannedParticipants = (session.participants || []).filter(
      participant => String(participant.attendance_status || "").toUpperCase() === "PLANNED"
    );
    const canConfirmPlanned = String(session.session_date || "") <= localIsoDate()
      && plannedParticipants.length > 0;

    return `
      <details class="p360-attendance-panel">
        <summary>
          ${escapeHtml(this.t("player360.training.attendance_rpe", "Asistencia · minutos · RPE"))}
        </summary>

        <div class="p360-attendance-list">
          ${canConfirmPlanned ? `
            <div class="p360-attendance-bulk">
              <span>
                ${plannedParticipants.length} participante${plannedParticipants.length === 1 ? "" : "s"} pendiente${plannedParticipants.length === 1 ? "" : "s"} de confirmar.
              </span>
              <button
                type="button"
                class="p360-secondary-btn p360-confirm-planned"
                data-session-id="${escapeHtml(session.id)}"
              >
                ✓ Marcar planificadas como presentes
              </button>
            </div>
          ` : ""}

          ${(session.participants || []).map(participant => {
            const player = directory.get(String(participant.player_id));
            return `
              <div class="p360-attendance-row">
                <div class="p360-attendance-player">
                  <strong>${escapeHtml(playerName(player))}</strong>
                  <span>#${escapeHtml(player?.jersey ?? player?.number ?? "—")}</span>
                </div>
                <select class="p360-att-status" aria-label="Estado">
                  ${this._attendanceStatusOptions(participant.attendance_status)}
                </select>
                <input
                  class="p360-att-minutes"
                  type="number"
                  min="0"
                  max="600"
                  inputmode="numeric"
                  value="${participant.participated_minutes ?? ""}"
                  placeholder="Min"
                  aria-label="Minutos"
                />
                <input
                  class="p360-att-rpe"
                  type="number"
                  min="0"
                  max="10"
                  step="0.5"
                  inputmode="decimal"
                  value="${participant.rpe ?? ""}"
                  placeholder="RPE"
                  aria-label="RPE"
                />
                <input
                  class="p360-att-notes"
                  type="text"
                  maxlength="240"
                  value="${escapeHtml(participant.notes || "")}"
                  placeholder="Nota opcional"
                  aria-label="Nota"
                />
                <button
                  type="button"
                  class="p360-secondary-btn p360-save-attendance"
                  data-session-id="${escapeHtml(session.id)}"
                  data-player-id="${escapeHtml(participant.player_id)}"
                >
                  Guardar
                </button>
                <button
                  type="button"
                  class="p360-danger-link p360-remove-participant"
                  data-session-id="${escapeHtml(session.id)}"
                  data-player-id="${escapeHtml(participant.player_id)}"
                  aria-label="Quitar jugador de esta sesión"
                >
                  Quitar
                </button>
                <div class="p360-load-value">
                  Carga: <strong>${displayNumber(participant.internal_load, 1)}</strong>
                </div>
              </div>
            `;
          }).join("")}

          ${eligible.length ? `
            <div class="p360-add-participant-row">
              <select class="p360-new-participant-player" aria-label="Añadir jugador">
                <option value="">Añadir jugador…</option>
                ${eligible.map(player => `
                  <option value="${escapeHtml(player.id)}">
                    #${escapeHtml(player.jersey ?? player.number ?? "—")} · ${escapeHtml(playerName(player))}
                  </option>
                `).join("")}
              </select>
              <button
                type="button"
                class="p360-secondary-btn p360-add-participant"
                data-session-id="${escapeHtml(session.id)}"
              >
                Añadir
              </button>
            </div>
          ` : ""}
        </div>
      </details>
    `;
  }

  _renderEditableBlockRow(block = {}, index = 1) {
    return `
      <div
        class="p360-edit-block-row"
        data-block-id="${escapeHtml(block.id || "")}"
        data-block-order="${escapeHtml(block.block_order || index)}"
      >
        <label>
          <span>Bloque</span>
          <input type="text" class="p360-edit-block-title" maxlength="140" value="${escapeHtml(block.title || "")}" placeholder="Nombre del bloque" />
        </label>
        <label>
          <span>Código / tipo</span>
          <input type="text" class="p360-edit-block-code" maxlength="80" value="${escapeHtml(block.activity_code || "")}" placeholder="Ej. SHOOTING" />
        </label>
        <label>
          <span>Minutos</span>
          <input type="number" class="p360-edit-block-duration" min="1" max="300" inputmode="numeric" value="${escapeHtml(block.duration_minutes ?? "")}" />
        </label>
        <label>
          <span>Intensidad</span>
          <input type="number" class="p360-edit-block-intensity" min="0" max="10" step="0.5" inputmode="decimal" value="${escapeHtml(block.intensity ?? "")}" />
        </label>
        <label class="p360-edit-block-objective">
          <span>Objetivo</span>
          <input type="text" class="p360-edit-block-objective-input" maxlength="500" value="${escapeHtml(block.objective || "")}" />
        </label>
        <div class="p360-edit-block-actions">
          <button type="button" class="p360-secondary-btn p360-save-edit-block">Guardar bloque</button>
          <button type="button" class="p360-danger-link p360-delete-edit-block">
            ${block.id ? "Eliminar" : "Descartar"}
          </button>
        </div>
      </div>
    `;
  }

  /**
   * Inline correction form for an existing club training session.
   * Blocks and attendance keep their own dedicated controls to avoid accidental
   * destructive rewrites while correcting session metadata.
   */
  _renderTrainingEditForm(session = {}) {
    if (!this._can(Permission.EDIT_TRAINING)) return "";

    const bounds = this._dateInputBounds();
    const startTime = String(session.start_time || "").slice(0, 5);
    const endTime = String(session.end_time || "").slice(0, 5);

    return `
      <form class="p360-form p360-inline-editor p360-training-edit-form" data-session-id="${escapeHtml(session.id)}">
        <div class="p360-info-note">
          Corrige los datos generales y los bloques sin recrear la sesión. La asistencia se mantiene separada para proteger el histórico individual.
        </div>
        <div class="p360-form-grid">
          <label>
            <span>Fecha</span>
            <input
              type="date"
              class="p360-edit-training-date"
              value="${escapeHtml(session.session_date || "")}"
              ${bounds.min ? `min="${escapeHtml(bounds.min)}"` : ""}
              ${bounds.max ? `max="${escapeHtml(bounds.max)}"` : ""}
              required
            />
          </label>
          <label class="p360-span-2">
            <span>Nombre de la sesión</span>
            <input type="text" class="p360-edit-training-title" maxlength="140" value="${escapeHtml(session.title || "")}" required />
          </label>
          <label>
            <span>Inicio</span>
            <input type="time" class="p360-edit-training-start" value="${escapeHtml(startTime)}" required />
          </label>
          <label>
            <span>Fin</span>
            <input type="time" class="p360-edit-training-end" value="${escapeHtml(endTime)}" required />
          </label>
          <label>
            <span>Duración calculada (min)</span>
            <input type="number" class="p360-edit-training-duration" value="${escapeHtml(this._sessionDuration(session) || "")}" readonly aria-readonly="true" />
          </label>
          <label>
            <span>Intensidad 0-10</span>
            <input type="number" class="p360-edit-training-intensity" min="0" max="10" step="0.5" inputmode="decimal" value="${escapeHtml(session.intensity ?? "")}" />
          </label>
          <label class="p360-span-2">
            <span>Objetivo principal</span>
            <textarea class="p360-edit-training-objective" rows="2" maxlength="500">${escapeHtml(session.objective || "")}</textarea>
          </label>
        </div>

        <div class="p360-subsection">
          <div class="p360-subsection-head">
            <div>
              <strong>Bloques de trabajo</strong>
              <small>Guarda cada bloque de forma independiente para no sobrescribir el resto por error.</small>
            </div>
            <button
              type="button"
              class="p360-secondary-btn p360-add-edit-block"
              data-session-id="${escapeHtml(session.id)}"
            >
              ＋ Añadir bloque
            </button>
          </div>
          <div class="p360-edit-block-list">
            ${(session.blocks || []).length
              ? session.blocks.map((block, index) => this._renderEditableBlockRow(block, index + 1)).join("")
              : this._renderEditableBlockRow({}, 1)}
          </div>
        </div>

        <div class="p360-form-actions">
          <button type="button" class="p360-secondary-btn p360-cancel-training-edit">Cancelar</button>
          <button type="submit" class="p360-primary-btn">Guardar corrección</button>
        </div>
      </form>
    `;
  }

  /**
   * Inline correction form for an external-development / technification record.
   */
  _renderExternalEditForm(session = {}) {
    if (!this._can(Permission.EDIT_EXTERNAL_DEVELOPMENT)) return "";

    const bounds = this._dateInputBounds();
    const date = String(session.activity_date || "").slice(0, 10);

    return `
      <form class="p360-form p360-inline-editor p360-external-edit-form" data-session-id="${escapeHtml(session.id)}">
        <div class="p360-info-note">
          Corrige la tecnificación sin perder su procedencia ni el histórico de la temporada.
        </div>
        <div class="p360-form-grid">
          <label>
            <span>Fecha</span>
            <input
              type="date"
              class="p360-edit-external-date"
              value="${escapeHtml(date)}"
              ${bounds.min ? `min="${escapeHtml(bounds.min)}"` : ""}
              ${bounds.max ? `max="${escapeHtml(bounds.max)}"` : ""}
              required
            />
          </label>
          <label>
            <span>Jugador</span>
            <select class="p360-edit-external-player" required>
              ${this._renderExternalPlayerOptions(date, session.player_id)}
            </select>
          </label>
          <label class="p360-span-2">
            <span>Actividad</span>
            <input type="text" class="p360-edit-external-title" maxlength="140" value="${escapeHtml(session.title || "")}" required />
          </label>
          <label>
            <span>Código / tipo</span>
            <input type="text" class="p360-edit-external-code" maxlength="80" value="${escapeHtml(session.activity_code || "")}" />
          </label>
          <label>
            <span>Proveedor / tecnificador</span>
            <input type="text" class="p360-edit-external-provider" maxlength="140" value="${escapeHtml(session.provider_name || "")}" />
          </label>
          <label>
            <span>Duración (min)</span>
            <input type="number" class="p360-edit-external-duration" min="1" max="600" inputmode="numeric" value="${escapeHtml(session.duration_minutes ?? "")}" />
          </label>
          <label>
            <span>Intensidad 0-10</span>
            <input type="number" class="p360-edit-external-intensity" min="0" max="10" step="0.5" inputmode="decimal" value="${escapeHtml(session.intensity ?? "")}" />
          </label>
          <label>
            <span>RPE 0-10</span>
            <input type="number" class="p360-edit-external-rpe" min="0" max="10" step="0.5" inputmode="decimal" value="${escapeHtml(session.rpe ?? "")}" />
          </label>
          <label>
            <span>Tipo de proveedor</span>
            <select class="p360-edit-external-provider-type">
              ${Object.entries(EXTERNAL_PROVIDER_LABELS).map(([value, label]) => `
                <option value="${escapeHtml(value)}" ${String(session.provider_type || EXTERNAL_PROVIDER_TYPE.EXTERNAL_COACH) === String(value) ? "selected" : ""}>
                  ${escapeHtml(label)}
                </option>
              `).join("")}
            </select>
          </label>
          <label class="p360-span-2">
            <span>Objetivo</span>
            <textarea class="p360-edit-external-objective" rows="2" maxlength="500">${escapeHtml(session.objective || "")}</textarea>
          </label>
          <label class="p360-span-2">
            <span>Notas</span>
            <textarea class="p360-edit-external-notes" rows="2" maxlength="500">${escapeHtml(session.notes || "")}</textarea>
          </label>
        </div>
        <div class="p360-form-actions">
          <button type="button" class="p360-secondary-btn p360-cancel-external-edit">Cancelar</button>
          <button type="submit" class="p360-primary-btn">Guardar corrección</button>
        </div>
      </form>
    `;
  }

  /**
   * Player-centric read view for historical and current training sessions.
   * The team-season is used for authorization, never presented as ownership.
   * Keep the edit/attendance/validation controls shared with existing V54 flows.
   */
  _renderSessionCard(session, directory) {
    const participants=session.participants || [];
    const kind=confirmedTrainingModality(session)||'';
    const labels={TEAM:this.t("training.history.formal","Entrenamiento"),TECHNIFICATION:this.t("training.history.tech","Tecnificación"),PERSONAL:this.t("training.history.personal","Personal"),COGNITIVE:this.t("training.history.cognitive","Cognitivo")};
    const statusLabel={PLANNED:this.t("training.detail.pending","Pendiente de validación"),COMPLETED:this.t("training.detail.valid","Validado"),CANCELLED:this.t("training.detail.cancel","Cancelado"),ARCHIVED:this.t("training.detail.archived","Archivado")};
    const state=String(session.status||'PLANNED').toUpperCase();
    const validationIssues=state==='PLANNED'?this._validationIssues(session):[];
    const duration=this._sessionDuration(session);
    const focuses=this._trainingFocusCodes(session);
    const isCurrent=String(session.team_season_id)===String(this.teamSeasonId);
    const canEdit=this._canEditTrainingSession(session);
    const editing=canEdit && String(this.editingTrainingId)===String(session.id);
    const present=participants.filter(row=>['PRESENT','PARTIAL'].includes(String(row.attendance_status||'').toUpperCase())).length;
    const minutes=participants.reduce((total,row)=>total+
      (['PRESENT','PARTIAL'].includes(String(row.attendance_status||'').toUpperCase())
        ? Number(row.participated_minutes||0):0),0);
    const participantRows=participants.map(row=>{
      const id=String(row.player_id||'');
      const person=this.trainingPlayerIdentities?.get(id)||directory.get(id)||DataStore.getPlayerById?.(id)||{};
      const name=playerName(person)||('Jugador '+id.slice(0,8));
      const code=String(row.attendance_status||'PLANNED').toUpperCase();
      const participation=code==='PRESENT'?this.t("training.detail.present","Presente"):code==='PARTIAL'?this.t("training.detail.partial","Parcial"):code==='ABSENT'?this.t("training.detail.absent","Ausente"):code==='EXCUSED'?this.t("training.detail.excused","Justificada"):this.t("training.detail.unconfirmed","Por confirmar");
      const individual=row.participated_minutes ?? row.duration_override_minutes ?? duration;
      return `<div class="p360-v66-player">
        <span class="p360-v66-player-name"><strong>${escapeHtml(name)}</strong><small>${escapeHtml(participation)}</small></span>
        <strong class="p360-v66-minutes">${escapeHtml(individual == null ? '—' : String(individual))} min</strong>
        </div>`;
    }).join('');
    return `<article class="p360-session-card p360-v66-detail" data-session-id="${escapeHtml(session.id)}">
      <header class="p360-v66-header">
        <div><span class="p360-v66-eyebrow">${escapeHtml(this.t("training.detail.caption","Ficha del entrenamiento").toUpperCase())} · ${escapeHtml(session.session_date||'')}</span>
          <h2>${escapeHtml(session.title||'Entrenamiento')}</h2>
          <span class="p360-status p360-status-${escapeHtml(state.toLowerCase())}">${escapeHtml(statusLabel[state]||state)}</span></div>
        <div class="p360-v66-header-actions">
          ${canEdit ? `<button type="button" class="p360-primary-btn p360-edit-session" data-session-id="${escapeHtml(session.id)}">${escapeHtml(editing?this.t("training.detail.editing","Editando"):this.t("training.detail.edit","Editar entrenamiento"))}</button>` : ''}
          ${this._can(Permission.CREATE_TRAINING)?`<button type="button" class="p360-secondary-btn p360-repeat-session" data-session-id="${escapeHtml(session.id)}">📋 ${escapeHtml(this.t("training.detail.duplicate","Duplicar"))}</button>`:''}
        </div>
      </header>
      ${editing ? `${this._renderTrainingEditForm(session)}
        <section class="p360-v66-section" aria-label="${escapeHtml(this.t("training.detail.blocks","Bloques registrados"))}">
          <h3>${escapeHtml(this.t("training.detail.savedBlocks","Contenido guardado en esta sesión"))}</h3>
          <div class="p360-v66-blocks">${(session.blocks||[]).map(block=>
            `<div><strong>${escapeHtml(block.title||'Bloque')}</strong><small>${escapeHtml(block.duration_minutes??'—')} min</small></div>`).join('')}</div>
        </section>` : `
      <section class="p360-v66-section" aria-label="${escapeHtml(this.t("training.detail.general","Datos del entrenamiento"))}">
        <div class="p360-v66-section-title"><h3>${escapeHtml(this.t("training.detail.general","Datos generales"))}</h3></div>
        <div class="p360-v66-overview">
          <div><small>${escapeHtml(this.t("training.detail.date","Fecha"))}</small><strong>${escapeHtml(session.session_date||'—')}</strong></div>
          <div><small>${escapeHtml(this.t("training.detail.duration","Duración"))}</small><strong>${escapeHtml(duration??'—')} min</strong></div>
          <div><small>${escapeHtml(this.t("training.detail.schedule","Horario"))}</small><strong>${escapeHtml(String(session.start_time||'—').slice(0,5))} – ${escapeHtml(String(session.end_time||'—').slice(0,5))}</strong></div>
          <div><small>${escapeHtml(this.t("training.detail.intensity","Intensidad"))}</small><strong>${escapeHtml(session.intensity??this.t('training.detail.unrated','Sin valorar'))}</strong></div>
        </div>
        <label class="p360-v66-kind">${escapeHtml(this.t("training.history.modality","Modalidad"))}
          <select class="p360-kind-select" data-session-id="${escapeHtml(session.id)}"
            ${canEdit?'':'disabled'}>
            <option value="" disabled ${!kind?'selected':''}>— ${escapeHtml(this.t("training.history.modalityPending","Pendiente de indicar"))}</option>
            ${TRAINING_MODALITIES.map(code=>`<option value="${code}" ${kind===code?'selected':''}>${escapeHtml(code==="TEAM"?this.t("training.history.formal","Entrenamiento"):labels[code])}</option>`).join('')}
          </select>
        </label>
        ${session.metadata?.session_kind_review==='PENDING'?`<p class="p360-v66-warning">${escapeHtml(this.t("training.detail.provisional","Clasificación provisional del histórico. Puedes revisarla y corregirla."))}</p>`:''}
        ${!canEdit?`<p class="p360-v66-warning">${escapeHtml(this.t("training.detail.readOnly","Solo lectura: esta sesión está archivada, la temporada está cerrada o no tienes permisos para editarla."))}</p>`:''}
      </section>
      <section class="p360-v66-section" aria-label="${escapeHtml(this.t("training.detail.participants","Participantes"))}">
        <div class="p360-v66-section-title"><h3>${escapeHtml(this.t("training.detail.playerMinutes","Jugadores y tiempo individual"))}</h3>
          <span>${escapeHtml(this.t("training.detail.confirmed","{count} confirmados · {total} participantes",{count:present,total:participants.length}))}</span></div>
        <div class="p360-v66-roster">${participantRows||`<p>${escapeHtml(this.t("training.detail.noParticipants","No hay asistentes registrados."))}</p>`}</div>
        <p class="p360-v66-footnote">${escapeHtml(this.t("training.detail.minutesNote","Minutos de la sesión: {duration}. Minutos registrados entre jugadores: {minutes}. Los tiempos previstos no se acreditan hasta validar.",{duration:duration??"—",minutes}))}</p>
        ${canEdit?this._renderAttendanceEditor(session,directory):''}
      </section>
      <section class="p360-v66-section" aria-label="${escapeHtml(this.t("training.detail.content","Contenido trabajado"))}">
        <div class="p360-v66-section-title"><h3>${escapeHtml(this.t("training.detail.content","Contenido trabajado"))}</h3></div>
        ${session.objective?`<p><strong>${escapeHtml(this.t("training.detail.objective","Objetivo"))}:</strong> ${escapeHtml(session.objective)}</p>`:''}
        ${focuses.length?`<div class="p360-focus-summary">${focuses.map(code=>`<span>✓ ${escapeHtml(this._trainingFocusLabel(code))}</span>`).join('')}</div>`:''}
        ${(session.blocks||[]).length?`<div class="p360-v66-blocks">${session.blocks.map(block=>`<div><strong>${escapeHtml(block.title||'Bloque')}</strong><small>${escapeHtml(block.duration_minutes??'—')} min · ${escapeHtml(block.activity_code||'Actividad')}</small></div>`).join('')}</div>`:`<p>${escapeHtml(this.t("training.detail.noBlocks","No hay bloques desglosados en este entrenamiento."))}</p>`}
        ${session.notes?`<p><strong>${escapeHtml(this.t("training.detail.notes","Observaciones"))}:</strong> ${escapeHtml(session.notes)}</p>`:''}
      </section>`}
      ${canEdit&&state==='PLANNED'&&validationIssues.length?`<p class="p360-v83-check">${escapeHtml(this._validationIssueCopy(validationIssues))}</p>`:""}
      <div class="p360-card-actions p360-v66-bottom-actions">
        ${canEdit&&['PLANNED','COMPLETED'].includes(state)?`<button type="button" class="p360-secondary-btn p360-validation-toggle" data-session-id="${escapeHtml(session.id)}" data-validate="${state==='COMPLETED'?'false':'true'}">${state==='COMPLETED'?this.t("training.detail.reopen","Reabrir"):validationIssues.length?this.t("training.validation.openDetails","Abrir ficha para corregirlo"):this.t("training.detail.validate","Validar entrenamiento")}</button>`:''}
        ${this._can(Permission.EXPORT_REPORT)?`<button type="button" class="p360-secondary-btn p360-export-session-word" data-session-id="${escapeHtml(session.id)}">📄 ${escapeHtml(this.t("training.detail.export","Exportar Word"))}</button>`:''}
        ${canEdit&&this._canForTrainingSession(session,Permission.DELETE_TRAINING)?`<button type="button" class="p360-danger-link p360-archive-session" data-session-id="${escapeHtml(session.id)}">${escapeHtml(this.t("training.detail.archive","Archivar"))}</button>`:''}
      </div>
    </article>`;
  }


  /**
   * Diagnostics mirror the server contract but never replace its permission
   * and data validation. No unattended records are auto-confirmed.
   */
  _validationIssues(session) {
    return trainingValidationIssuesV83(session, localIsoDate());
  }

  _validationIssueCopy(issues = []) {
    return issues.map(issue => this.t(
      "training.validation.reason." + issue.code,
      issue.code, { count: issue.count || 1 }
    )).join(" · ");
  }

  _validationFeedbackCopy() {
    if (!this.trainingValidationFeedback) return this.t("training.history.validationHint", "Solo se validarán sesiones con asistencia y minutos correctos.");
    const { passed = 0, details = [] } = this.trainingValidationFeedback;
    const result = this.t("training.validation.result", "Validados: {passed}. Con errores: {failed}.", { passed, failed: details.length });
    const reasons = details.slice(0, 4).map(item =>
      (item.date || "—") + " · " + (item.title || "Entrenamiento") + ": " +
      this._validationIssueCopy([{ code: item.code, count: 1 }])
    );
    return result + (reasons.length ? " " + reasons.join(" | ") : "");
  }

  /** Trusted training metrics: pending sessions must not be counted as delivered. */
  _renderTrainingOverview(overview) {
    const label = (key, fallback) => escapeHtml(this.t("training.overview." + key, fallback));
    const metric = (key, fallback, value, kind) =>
      `<article class="p360-kpi" data-kind="${kind}"><span class="p360-kpi-label">${label(key, fallback)}</span><strong class="p360-kpi-value">${escapeHtml(String(value))}</strong></article>`;
    const weekMax = Math.max(1, ...overview.weeks.map(w => w.validated + w.pending));
    const chart = overview.weeks.map(week => {
      const validWidth = Math.round(100 * week.validated / weekMax);
      const pendingWidth = Math.round(100 * week.pending / weekMax);
      return `<div class="p360-overview-week">
        <span class="p360-overview-week-label">${escapeHtml(week.week.slice(5))}</span>
        <div class="p360-overview-week-track" role="img" aria-label="${label("weeklyValidated", "Validadas")}: ${week.validated}; ${label("weeklyPending", "Pendientes")}: ${week.pending}">
          <span class="p360-overview-week-validated" style="width:${validWidth}%"></span>
          <span class="p360-overview-week-pending" style="width:${pendingWidth}%"></span>
        </div><strong>${week.validated + week.pending}</strong>
      </div>`;
    }).join("");
    const actions = [];
    if (overview.needsReview) actions.push(this.t("training.overview.reviewAction", "Revisa la asistencia o los minutos de {count} entrenamiento(s).", { count: overview.needsReview }));
    if (overview.ready) actions.push(this.t("training.overview.readyAction", "Puedes validar {count} entrenamiento(s).", { count: overview.ready }));
    if (!actions.length) actions.push(this.t("training.overview.allClear", "No hay sesiones vencidas pendientes de revisión."));
    if (!overview.validated) actions.push(this.t("training.overview.empty", "Todavía no hay sesiones validadas. Los minutos planificados no se acreditan."));
    if (overview.unclassifiedValidated) actions.push(this.t("training.overview.classificationAction", "Clasifica los focos de {count} entrenamiento(s) para mejorar los análisis.", {count:overview.unclassifiedValidated}));
    if (overview.readonlyPending) actions.push(this.t("training.overview.readonlyNotice", "{count} sesiones pendientes están en temporadas de solo lectura.", {count:overview.readonlyPending}));
    const attendance = overview.attendancePct === null ? "—" : displayNumber(overview.attendancePct, 1) + "%";
    const sessionHours = displayNumber(overview.sessionMinutesValidated / 60, 1);
    const focusCoverage = overview.focusCoveragePct === null ? "—" : displayNumber(overview.focusCoveragePct) + "%";
    const focusRows = overview.focuses.slice(0, 6).map(focus => `<li><span>${escapeHtml(this._trainingFocusLabel(focus.code))}</span><strong>${focus.sessions}</strong></li>`).join("");

    return `<section class="p360-training-overview" aria-label="${label("title", "Seguimiento de entrenamientos")}">
      <header class="p360-training-overview-head"><div>
        <h2>${label("title", "Seguimiento de entrenamientos")}</h2>
        <p>${label("subtitle", "Solo se acreditan sesiones validadas.")}</p>
      </div></header>
      <div class="p360-overview-kpis">
        ${metric("validated", "Sesiones validadas", overview.validated, "done")}
        ${metric("pending", "Pendientes vencidas", overview.pending, "action")}
        ${metric("ready", "Listas para validar", overview.ready, "done")}
        ${metric("review", "Requieren revisión", overview.needsReview, "review")}
        ${metric("playerHours", "Horas de participación confirmadas", displayNumber(overview.playerMinutesValidated / 60, 1), "done")}
        ${metric("attendance", "Asistencia confirmada", attendance, "done")}
      </div>
      <div class="p360-overview-bottom">
        <section class="p360-overview-graph"><h3>${label("weekly", "Últimas seis semanas")}</h3>
          ${chart}
          <div class="p360-overview-legend"><span>${label("weeklyValidated", "Validadas")}</span><span>${label("weeklyPending", "Pendientes")}</span></div>
          <p class="p360-overview-note">${label("weeklyNote", "Sesiones por fecha, no rendimiento.")}</p>
        </section>
        <section class="p360-overview-actions"><h3>${label("priorities", "Acciones recomendadas")}</h3>
          <ul>${actions.map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
          ${overview.pending ? `<button type="button" class="p360-secondary-btn p360-overview-filter-pending">${escapeHtml(this.t("training.ui.status.pending", "Pendientes"))}</button>` : ""}
          <p class="p360-overview-note">${label("upcoming", "Próximas sesiones")}: ${overview.upcoming}. ${label("hours", "Horas de sesión validadas")}: ${sessionHours}. ${label("focusCoverage", "Focos clasificados")}: ${focusCoverage}.</p>
        </section>
      </div>
      <section class="p360-overview-graph"><h3>${label("focusHeading", "Contenidos trabajados en sesiones validadas")}</h3>
        ${focusRows?`<ul class="p360-overview-focus-list">${focusRows}</ul>`:`<p class="p360-overview-note">${label("focusEmpty", "Faltan focos clasificados para mostrar contenidos.")}</p>`}
      </section>
      <p class="p360-overview-note">${label("scope", "Indicadores calculados sobre el histórico visible.")}</p>
    </section>`;
  }

  /** Read-only longitudinal volume over the loaded, RLS-authorized history. */
  _renderTrainingVolume() {
    const volume=summarizeTrainingParticipation(this.sessions,{today:localIsoDate()});
    const label=(key,fallback)=>escapeHtml(this.t("training.history."+key,fallback));
    const hours=minutes=>escapeHtml(displayNumber(minutes/60,1));
    const latestMonths=volume.months.slice(-12);
    const max=Math.max(1,...latestMonths.map(row=>row.minutes));
    return `<section class="p360-training-overview p360-v89-volume">
      <h2>${label("volumeTitle","Horas de participación por fecha")}</h2>
      <p>${label("volumeScope","Suma de horas de jugadores con asistencia confirmada en el histórico visible (hasta 500 sesiones). No equivale a horas de trabajo del entrenador.")}</p>
      <strong>${hours(volume.totalMinutes)} h</strong>
      ${latestMonths.map(row=>`<div class="p360-overview-week"><span class="p360-overview-week-label">${escapeHtml(row.period)}</span><div class="p360-overview-week-track"><span class="p360-overview-week-validated" style="width:${100*row.minutes/max}%"></span></div><strong>${hours(row.minutes)} h</strong></div>`).join("")}
      <details><summary>${label("volumeYears","Acumulado anual")}</summary>${volume.years.map(row=>`<p>${escapeHtml(row.period)} · ${hours(row.minutes)} h</p>`).join("")}</details>
      <details><summary>${label("volumeDays","Detalle diario")}</summary>${volume.days.slice().reverse().map(row=>`<p>${escapeHtml(row.period)} · ${hours(row.minutes)} h</p>`).join("")}</details>
      ${volume.conflictingParticipations? `<p role="status">${label("volumeExcluded","Se han excluido participaciones con tiempos incoherentes.")}</p>`:""}
    </section>`;
  }

  _renderTrainingPanel() {
    const overview = buildTrainingOverviewV83(this.sessions, localIsoDate(), session => this._canEditTrainingSession(session));
    const directory = this._playerDirectory();

    return `
      <section id="p360-panel-training" class="p360-tab-panel">
        ${this._renderTrainingOverview(overview)}
        ${this._renderTrainingVolume()}

        ${this._renderTrainingForm()}

        <div class="p360-section-head" id="p360-training-history">
          <div>
            <h2>${escapeHtml(this.t("training.history.title", "Histórico de entrenamientos"))}</h2>
            <p>${escapeHtml(this.t("training.ui.historySubtitle", "Filtra por fecha, tipo, jugador o estado y valida únicamente datos confirmados."))}</p>
          </div>
          ${this._can(Permission.EXPORT_REPORT) && this.sessions.length ? `
            <div class="p360-report-actions">
              <button type="button" class="p360-secondary-btn p360-export-season-word">📄 ${escapeHtml(this.t("training.ui.reportSeason", "Informe de temporada"))}</button>
              <button type="button" class="p360-secondary-btn p360-export-season-csv">📊 CSV</button>
              <button type="button" class="p360-secondary-btn p360-export-evidence-v75">⬇ Plantilla asistencia CSV</button>
              <button type="button" class="p360-secondary-btn p360-preview-evidence-v75">↥ Revisar CSV</button>
              ${TRAINING_IMPORT_V77_CONFIG.enabled && this._can(Permission.IMPORT_TRAINING_ATTENDANCE) && this._can(Permission.EDIT_TRAINING)
                ? `<button type="button" class="p360-secondary-btn p360-apply-evidence-v77" disabled>Aplicar revisión confirmada</button>` : ""}
              <input type="file" class="p360-evidence-file-v75" accept=".csv,text/csv" hidden aria-label="Seleccionar plantilla de asistencia">
              <span role="status" class="p360-evidence-status-v75" style="font-size:12px;color:#475569">La revisión no modifica registros ni acredita minutos automáticamente.</span>
            </div>
          ` : ""}
        </div>

        <div class="p360-session-list">
          ${this.sessions.length
            ? this.trainingDetailId
              ? `<button type="button" class="p360-secondary-btn p360-training-back">← ${escapeHtml(this.t("training.history.back","Volver a resultados"))}</button>
                 ${this.sessions.filter(session => String(session.id) === String(this.trainingDetailId))
                    .map(session => this._renderSessionCard(session,directory)).join("")}`
              : `<section class="p360-v79-history" aria-label="Buscar entrenamientos">
                   <div class="p360-v79-filters">
                     <label>${escapeHtml(this.t("training.history.from","Desde"))} <input type="date" class="p360-v79-filter" data-filter="from" value="${escapeHtml(this.trainingHistoryFilters.from)}"></label>
                     <label>${escapeHtml(this.t("training.history.to","Hasta"))} <input type="date" class="p360-v79-filter" data-filter="to" value="${escapeHtml(this.trainingHistoryFilters.to)}"></label>
                     <label>${escapeHtml(this.t("training.history.kind","Tipo"))} <select class="p360-v79-filter" data-filter="kind">
                       ${Object.entries({ALL:this.t("training.ui.kinds.all","Todos"),TEAM:this.t("training.history.formal","Entrenamiento"),TECHNIFICATION:this.t("training.history.tech","Tecnificación"),UNCLASSIFIED:this.t("training.history.modalityPending","Pendiente de indicar")}).map(([value,label])=>`<option value="${value==='ALL'?'':value}" ${this.trainingHistoryFilters.kind===(value==='ALL'?'':value)?'selected':''}>${label}</option>`).join("")}
                     </select></label>
                     <label>${escapeHtml(this.t("training.history.focus","Contenido"))} <select class="p360-v79-filter" data-filter="focus">
                       <option value="">${escapeHtml(this.t("training.history.all","Todos"))}</option>
                       ${TRAINING_FOCUS_OPTIONS.map(({code})=>`<option value="${escapeHtml(code)}" ${this.trainingHistoryFilters.focus===code?'selected':''}>${escapeHtml(this._trainingFocusLabel(code))}</option>`).join("")}
                     </select></label>
                     <label>${escapeHtml(this.t("training.history.player","Jugador"))} <select class="p360-v79-filter" data-filter="player">
                       <option value="">${escapeHtml(this.t("training.history.allPlayers","Todos los jugadores"))}</option>
                       ${[...new Set(this.sessions.flatMap(s=>(s.participants||[]).map(p=>String(p.player_id||""))))].filter(Boolean).map(id=>{
                         const person=this.trainingPlayerIdentities?.get(id)||directory.get(id)||DataStore.getPlayerById?.(id)||{};
                         return {id,name:playerName(person)||('Jugador '+id.slice(0,8))};
                       }).sort((a,b)=>a.name.localeCompare(b.name,'es')).map(p=>`<option value="${escapeHtml(p.id)}" ${this.trainingHistoryFilters.player===p.id?'selected':''}>${escapeHtml(p.name)}</option>`).join("")}
                     </select></label>
                     <label>${escapeHtml(this.t("training.history.status","Estado"))} <select class="p360-v79-filter" data-filter="status">
                       ${Object.entries({PENDING:this.t("training.ui.status.pending","Pendientes"),ALL:this.t("training.ui.status.all","Todos"),COMPLETED:this.t("training.ui.status.validated","Validados"),OTHER:this.t("training.ui.status.other","Otros")}).map(([value,label])=>`<option value="${value}" ${this.trainingHistoryFilters.status===value?'selected':''}>${label}</option>`).join("")}
                     </select></label>
                   </div>
                   <p class="p360-v79-result-count" role="status"></p>
                   <div class="p360-v79-batch">
                     <label><input type="checkbox" class="p360-v79-select-page"> ${escapeHtml(this.t("training.history.selectActionsPage","Seleccionar entrenamientos editables de esta página"))}</label>
                     <button type="button" class="p360-secondary-btn p360-v79-validate" disabled>${escapeHtml(this.t("training.history.validate","Validar seleccionados (0)",{count:0}))}</button>
                     ${this.sessions.some(session=>this._canForTrainingSession(session,Permission.DELETE_TRAINING))?`<button type="button" class="p360-secondary-btn p360-v89-archive" disabled>${escapeHtml(this.t("training.history.archiveSelected","Archivar seleccionados ({count})",{count:0}))}</button>`:""}
                     <span class="p360-v79-batch-status" role="status">${escapeHtml(this._validationFeedbackCopy())}</span>
                   </div>
                   <div class="p360-training-table" role="list">
                     ${[...this.sessions].sort((a,b)=>String(b.session_date||"").localeCompare(String(a.session_date||""))).map(session=>{
                       const kind=confirmedTrainingModality(session)||"";
                       const state=String(session.status||"PLANNED").toUpperCase();
                       const pending=state==="PLANNED" && this._canEditTrainingSession(session) && session.session_date<=localIsoDate();
                       const validationIssues=pending?this._validationIssues(session):[];
                       const selectable=pending&&validationIssues.length===0;
                       const archivable=this._canForTrainingSession(session,Permission.DELETE_TRAINING);
                       return `<div class="p360-v79-history-row" data-session-id="${escapeHtml(session.id)}" data-date="${escapeHtml(session.session_date||"")}" data-kind="${escapeHtml(kind||"UNCLASSIFIED")}" data-focus="${escapeHtml(this._trainingFocusCodes(session).join(","))}" data-validatable="${selectable}" data-archivable="${archivable}" data-status="${escapeHtml(state)}" data-players="${escapeHtml((session.participants||[]).map(p=>p.player_id).join(","))}">
                         <input type="checkbox" class="p360-v79-select" aria-label="${escapeHtml(this.t("training.history.selectionLabel","Seleccionar entrenamiento del {date}",{date:session.session_date||""}))}" ${selectable||archivable?'':'disabled'} />
                         <button type="button" role="listitem" class="p360-training-list-item" data-session-id="${escapeHtml(session.id)}">
                           <span><strong>${escapeHtml(session.title||this.t("training.history.training","Entrenamiento"))}</strong>
                             <small>${escapeHtml(session.session_date||"—")} · ${escapeHtml(({TEAM:this.t("training.history.formal","Entrenamiento"),TECHNIFICATION:this.t("training.history.tech","Tecnificación"),PERSONAL:this.t("training.history.personal","Personal"),COGNITIVE:this.t("training.history.cognitive","Cognitivo")})[kind]||this.t("training.ui.kinds.unclassified","Sin clasificar"))} · ${state==="COMPLETED"?escapeHtml(this.t("training.history.validated","Validado")):state==="PLANNED"?escapeHtml(this.t("training.history.pending","Pendiente")):escapeHtml(state)}</small>
                             ${pending?`<small class="p360-v83-check" data-ready="${selectable}">${escapeHtml(selectable?this.t("training.validation.ready","Preparado para validar"):this._validationIssueCopy(validationIssues))}</small>`:""}
                           </span>
                           <span>${escapeHtml(String(this._sessionDuration(session)??"—"))} ${escapeHtml(this.t("training.history.minutes","min"))} · ${(session.participants||[]).length} ${escapeHtml(this.t("training.history.participants","jugadores"))} →</span>
                         </button>
                       </div>`;
                     }).join("")}
                   </div>
                   <div class="p360-v79-pagination"><button type="button" class="p360-secondary-btn p360-v79-prev">← ${escapeHtml(this.t("training.history.previous","Anteriores"))}</button><span class="p360-v79-page-label"></span><button type="button" class="p360-secondary-btn p360-v79-next">${escapeHtml(this.t("training.history.next","Siguientes"))} →</button></div>
                 </section>`
            : `<div class="p360-empty-state">${escapeHtml(this.t("training.history.none","No hay entrenamientos visibles en este contexto."))}</div>`}
        </div>
      </section>
    `;
  }

  _renderExternalPlayerOptions(date, selectedId = "") {
    const players = this._eligiblePlayers(date);
    return `
      <option value="">Selecciona jugador…</option>
      ${players.map(player => `
        <option value="${escapeHtml(player.id)}" ${String(selectedId) === String(player.id) ? "selected" : ""}>
          #${escapeHtml(player.jersey ?? player.number ?? "—")} · ${escapeHtml(playerName(player))}
        </option>
      `).join("")}
    `;
  }

  _renderExternalForm() {
    if (!this._can(Permission.CREATE_EXTERNAL_DEVELOPMENT)) return "";

    const date = this._defaultDate();
    const bounds = this._dateInputBounds();

    return `
      <details class="p360-create-panel" id="p360-create-external-panel">
        <summary>
          <span>＋</span>
          ${escapeHtml(this.t("player360.external.create", "Registrar desarrollo externo"))}
        </summary>

        <form id="p360-external-form" class="p360-form">
          <div class="p360-form-grid">
            <label>
              <span>Fecha</span>
              <input
                type="date"
                id="p360-external-date"
                value="${escapeHtml(date)}"
                ${bounds.min ? `min="${escapeHtml(bounds.min)}"` : ""}
                ${bounds.max ? `max="${escapeHtml(bounds.max)}"` : ""}
                required
              />
            </label>

            <label>
              <span>Jugador</span>
              <select id="p360-external-player" required>
                ${this._renderExternalPlayerOptions(date)}
              </select>
            </label>

            <label class="p360-span-2">
              <span>Actividad</span>
              <input type="text" id="p360-external-title" maxlength="140" placeholder="Ej. Sesión individual de tiro" required />
            </label>

            <label>
              <span>Código / tipo</span>
              <input type="text" id="p360-external-code" maxlength="80" placeholder="Ej. SHOOTING" />
            </label>

            <label>
              <span>Proveedor / tecnificador</span>
              <input type="text" id="p360-external-provider" maxlength="140" placeholder="Nombre opcional" />
            </label>

            <label>
              <span>Duración (min)</span>
              <input type="number" id="p360-external-duration" min="1" max="600" inputmode="numeric" />
            </label>

            <label>
              <span>Intensidad 0-10</span>
              <input type="number" id="p360-external-intensity" min="0" max="10" step="0.5" inputmode="decimal" />
            </label>

            <label>
              <span>RPE 0-10</span>
              <input type="number" id="p360-external-rpe" min="0" max="10" step="0.5" inputmode="decimal" />
            </label>

            <label>
              <span>Tipo de proveedor</span>
              <select id="p360-external-provider-type">
                ${Object.entries(EXTERNAL_PROVIDER_LABELS).map(([value, label]) => `
                  <option value="${escapeHtml(value)}" ${value === EXTERNAL_PROVIDER_TYPE.EXTERNAL_COACH ? "selected" : ""}>
                    ${escapeHtml(label)}
                  </option>
                `).join("")}
              </select>
            </label>

            <label class="p360-span-2">
              <span>Objetivo</span>
              <textarea id="p360-external-objective" rows="2" maxlength="500" placeholder="Qué se trabajó o qué se buscaba mejorar"></textarea>
            </label>

            <label class="p360-span-2">
              <span>Notas</span>
              <textarea id="p360-external-notes" rows="2" maxlength="500" placeholder="Observación deportiva opcional"></textarea>
            </label>
          </div>

          <div class="p360-info-note">
            Este registro identifica trabajo realizado fuera del equipo para no atribuir automáticamente al club una evolución que puede proceder de tecnificación externa.
          </div>

          <div class="p360-form-actions">
            <button
              type="button"
              class="p360-secondary-btn p360-cancel-create"
              id="p360-cancel-external"
            >
              ${escapeHtml(this.t("common.cancel", "Cancelar"))}
            </button>
            <button type="submit" class="p360-primary-btn">Guardar desarrollo externo</button>
          </div>
        </form>
      </details>
    `;
  }

  _renderExternalPanel() {
    const summary = this._externalSummary();
    const directory = this._playerDirectory();

    return `
      <section id="p360-panel-external" class="p360-tab-panel" hidden>
        <div class="p360-kpi-grid">
          ${this._renderKpi("Sesiones externas", String(summary.sessions), "Temporada activa")}
          ${this._renderKpi("Minutos externos", displayNumber(summary.totalMinutes), "Volumen registrado")}
          ${this._renderKpi("Carga externa", displayNumber(summary.totalLoad, 1), "Duración × RPE")}
        </div>

        ${this._renderExternalForm()}

        <div class="p360-section-head">
          <div>
            <h2>Histórico de desarrollo externo</h2>
            <p>Procedencia y autoría permanecen separadas del entrenamiento del club.</p>
          </div>
        </div>

        <div class="p360-external-list">
          ${this.externalSessions.length
            ? this.externalSessions.map(session => {
                const player = directory.get(String(session.player_id));
                return `
                  <article class="p360-external-card">
                    <div class="p360-session-top">
                      <div>
                        <div class="p360-date-badge">${escapeHtml(session.activity_date)}</div>
                        <h3>${escapeHtml(session.title)}</h3>
                        <p>
                          ${escapeHtml(playerName(player))}
                          ${session.provider_name ? ` · ${escapeHtml(session.provider_name)}` : ""}
                        </p>
                      </div>
                      <span class="p360-source-badge">${escapeHtml(session.source_type || "EXTERNAL_COACH")}</span>
                    </div>

                    <div class="p360-session-metrics">
                      <span>⏱ ${displayNumber(session.duration_minutes)} min</span>
                      <span>⚡ I${displayNumber(session.intensity, 1)}</span>
                      <span>RPE ${displayNumber(session.rpe, 1)}</span>
                      <span>📊 Carga ${displayNumber(session.internal_load, 1)}</span>
                    </div>

                    ${session.objective ? `<p class="p360-card-text"><strong>Objetivo:</strong> ${escapeHtml(session.objective)}</p>` : ""}
                    ${session.notes ? `<p class="p360-card-text"><strong>Nota:</strong> ${escapeHtml(session.notes)}</p>` : ""}

                    ${this.editingExternalId && String(this.editingExternalId) === String(session.id)
                      ? this._renderExternalEditForm(session)
                      : ""}

                    ${this._can(Permission.EDIT_EXTERNAL_DEVELOPMENT) ? `
                      <div class="p360-card-actions">
                        <button
                          type="button"
                          class="p360-secondary-link p360-edit-external"
                          data-session-id="${escapeHtml(session.id)}"
                        >
                          ✏️ Editar tecnificación
                        </button>
                      </div>
                    ` : ""}
                  </article>
                `;
              }).join("")
            : `
              <div class="p360-empty-state">
                <strong>Aún no hay desarrollo externo registrado.</strong>
                <span>Cuando un jugador realice tecnificación u otro trabajo complementario podrás registrarlo aquí.</span>
              </div>
            `}
        </div>
      </section>
    `;
  }

  _renderStyles() {
    return `
      <style>
        .p360-training-view {
          display: grid;
          gap: 18px;
          padding: 18px;
          color: #0f172a;
          font-family: var(--font-family-base, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
        }
        .p360-hero {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 16px;
          padding: 18px;
          background: linear-gradient(135deg, #0f172a, #1e3a8a);
          color: white;
          border-radius: 16px;
        }
        .p360-hero h1 {
          margin: 0 0 6px;
          font-size: clamp(22px, 4vw, 30px);
          color: #ffffff !important;
        }
        .p360-hero p { margin: 0; color: #dbeafe; max-width: 760px; line-height: 1.5; }
        .p360-context-pill {
          flex: 0 0 auto;
          color: #ffffff !important;
          padding: 8px 12px;
          border-radius: 999px;
          background: rgba(255,255,255,.12);
          font-size: 12px;
          font-weight: 700;
          white-space: nowrap;
        }
        .p360-tabs {
          display: flex;
          gap: 8px;
          overflow-x: auto;
          padding-bottom: 2px;
        }
        .p360-tab {
          min-height: 44px;
          padding: 10px 14px;
          border: 1px solid #cbd5e1;
          border-radius: 10px;
          background: white;
          color: #334155;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }
        .p360-tab[aria-selected="true"] {
          color: white;
          background: #1e3a8a;
          border-color: #1e3a8a;
        }
        .p360-kpi-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 10px;
        }
        .p360-kpi {
          min-width: 0;
          padding: 14px;
          background: white;
          border: 1px solid #e2e8f0;
          border-radius: 14px;
          display: grid;
          gap: 4px;
        }
        .p360-kpi-label { color: #64748b; font-size: 11px; font-weight: 800; text-transform: uppercase; }
        .p360-kpi-value { font-size: 24px; color: #0f172a; }
        .p360-kpi-helper { color: #94a3b8; font-size: 11px; }
        .p360-create-panel, .p360-attendance-panel {
          background: white;
          border: 1px solid #dbe3ee;
          border-radius: 14px;
          overflow: clip;
        }
        .p360-create-panel > summary,
        .p360-attendance-panel > summary {
          cursor: pointer;
          min-height: 48px;
          padding: 13px 15px;
          font-weight: 800;
          display: flex;
          align-items: center;
          gap: 8px;
          list-style: none;
        }
        .p360-create-panel > summary::-webkit-details-marker,
        .p360-attendance-panel > summary::-webkit-details-marker { display: none; }
        .p360-form { padding: 0 15px 15px; display: grid; gap: 16px; }
        .p360-form-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
        }
        .p360-form label,
        .p360-block-row label {
          display: grid;
          gap: 6px;
          color: #334155;
          font-size: 12px;
          font-weight: 700;
          min-width: 0;
        }
        .p360-form input,
        .p360-form select,
        .p360-form textarea,
        .p360-attendance-row input,
        .p360-attendance-row select,
        .p360-add-participant-row select {
          width: 100%;
          min-height: 44px;
          border: 1px solid #cbd5e1;
          border-radius: 9px;
          padding: 9px 10px;
          background: white;
          color: #0f172a;
          font: inherit;
        }
        .p360-form textarea { resize: vertical; }
        .p360-span-2 { grid-column: 1 / -1; }
        .p360-subsection {
          border-top: 1px solid #edf2f7;
          padding-top: 14px;
          display: grid;
          gap: 12px;
        }
        .p360-subsection-head {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          align-items: flex-start;
        }
        .p360-subsection-head div { display: grid; gap: 3px; }
        .p360-subsection-head small { color: #64748b; font-weight: 400; line-height: 1.45; }
        #p360-blocks-container { display: grid; gap: 10px; }
        .p360-block-row {
          position: relative;
          display: grid;
          grid-template-columns: 1.4fr 1fr .6fr .6fr 1.6fr auto;
          gap: 8px;
          align-items: end;
          padding: 12px;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          background: #f8fafc;
        }
        .p360-remove-block {
          width: 40px;
          height: 40px;
          border: 0;
          border-radius: 9px;
          background: #fee2e2;
          color: #991b1b;
          font-size: 22px;
          cursor: pointer;
        }
        .p360-player-check-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 8px;
          max-height: 280px;
          overflow-y: auto;
          padding-right: 2px;
        }
        .p360-player-check {
          min-height: 44px;
          display: flex !important;
          grid-template-columns: none !important;
          align-items: center;
          gap: 8px !important;
          border: 1px solid #e2e8f0;
          border-radius: 9px;
          padding: 8px;
          background: white;
        }
        .p360-player-check input { width: 18px; min-height: 18px; }
        .p360-player-number {
          min-width: 30px;
          font-weight: 900;
          color: #1e3a8a;
        }
        .p360-participant-tools { display: flex; gap: 8px; margin-bottom: 8px; }
        .p360-link-btn, .p360-danger-link {
          border: 0;
          background: transparent;
          padding: 6px 0;
          cursor: pointer;
          font-weight: 700;
        }
        .p360-link-btn { color: #1d4ed8; }
        .p360-danger-link { color: #b91c1c; }
        .p360-primary-btn, .p360-secondary-btn {
          min-height: 44px;
          border-radius: 9px;
          padding: 9px 13px;
          font-weight: 800;
          cursor: pointer;
        }
        .p360-primary-btn { border: 1px solid #1e3a8a; background: #1e3a8a; color: white; }
        .p360-secondary-btn { border: 1px solid #cbd5e1; background: white; color: #334155; }
        .p360-form-actions {
          display: flex;
          justify-content: flex-end;
          gap: 8px;
          flex-wrap: wrap;
        }
        .p360-section-head { display: flex; justify-content: space-between; gap: 12px; align-items: end; }
        .p360-section-head h2 { margin: 0; font-size: 18px; }
        .p360-section-head p { margin: 4px 0 0; color: #64748b; font-size: 12px; }
.p360-v79-filters { display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:10px;margin-bottom:14px; }
        .p360-v79-filters label {display:grid;gap:5px;font-size:13px;font-weight:600;}
        .p360-v79-filters input,.p360-v79-filters select {width:100%;min-width:0;padding:8px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:#0f172a;}
        .p360-v79-batch {display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:12px 0;font-size:13px;}
        .p360-v79-batch-status {color:#475569;}
        .p360-v79-history-row {display:flex;align-items:center;gap:8px;}
        .p360-v79-history-row[hidden] {display:none!important;}
        .p360-v79-history-row .p360-training-list-item {flex:1;min-width:0;}
        .p360-v79-pagination {display:flex;gap:12px;align-items:center;justify-content:center;margin:14px 0;}
        .p360-session-list, .p360-external-list { display: grid; gap: 12px; }
        .p360-v66-detail{padding:0!important;overflow:hidden;gap:0!important}
        .p360-v66-header{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;background:#f5f8fc;padding:20px;flex-wrap:wrap}
        .p360-v66-eyebrow{color:#475569;letter-spacing:.065em;font-size:11px;font-weight:700}
        .p360-v66-header h2{font-size:23px;line-height:1.3;margin:6px 0 10px;color:#14243b}
        .p360-v66-header-actions{display:flex;gap:8px;flex-wrap:wrap}
        .p360-v66-section{padding:18px 20px;border-top:1px solid #e2e8f0;display:grid;gap:13px}
        .p360-v66-section-title{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
        .p360-v66-section-title h3{font-size:16px;margin:0;color:#14243b}
        .p360-v66-section-title span,.p360-v66-footnote{color:#64748b;font-size:12px}
        .p360-v66-overview{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:10px}
        .p360-v66-overview>div{background:#f8fafc;border-radius:10px;padding:12px;display:grid;gap:6px}
        .p360-v66-overview small{color:#64748b}
        .p360-v66-kind{display:grid;gap:5px;max-width:360px;font-weight:600}
        .p360-v66-kind select{min-height:44px;border:1px solid #cbd5e1;border-radius:9px;padding:8px;background:#fff;color:#14243b}
        .p360-v66-roster{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px}
        .p360-v66-player{display:flex;justify-content:space-between;align-items:center;gap:10px;border:1px solid #e2e8f0;padding:10px 12px;border-radius:10px}
        .p360-v66-player-name{display:grid;gap:3px;min-width:0}
        .p360-v66-player-name small{color:#64748b}
        .p360-v66-minutes{white-space:nowrap;font-variant-numeric:tabular-nums}
        .p360-v66-blocks{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:9px}
        .p360-v66-blocks>div{display:grid;gap:4px;background:#f8fafc;border-radius:10px;padding:12px}
        .p360-v66-blocks small{color:#64748b}
        .p360-v66-warning{color:#805700;background:#fff9e6;padding:10px;border-radius:8px;font-size:12px}
        .p360-v66-bottom-actions{padding:16px 20px;border-top:1px solid #e2e8f0}
        .p360-session-card, .p360-external-card {
          background: white;
          border: 1px solid #e2e8f0;
          border-radius: 14px;
          padding: 14px;
          display: grid;
          gap: 12px;
        }
        .p360-session-top { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
        .p360-session-top h3 { margin: 4px 0; font-size: 17px; }
        .p360-session-top p { margin: 0; color: #64748b; font-size: 12px; line-height: 1.45; }
        .p360-date-badge { font-size: 11px; color: #1d4ed8; font-weight: 900; }
        .p360-status, .p360-source-badge {
          padding: 5px 8px;
          border-radius: 999px;
          background: #e0e7ff;
          color: #3730a3;
          font-size: 10px;
          font-weight: 900;
          white-space: nowrap;
        }
        .p360-status-completed { background: #dcfce7; color: #166534; }
        .p360-status-cancelled { background: #fee2e2; color: #991b1b; }
        .p360-session-metrics {
          display: flex;
          flex-wrap: wrap;
          gap: 8px 14px;
          color: #475569;
          font-size: 12px;
          font-weight: 700;
        }
        .p360-block-list { display: flex; gap: 8px; flex-wrap: wrap; }
        .p360-block-chip {
          display: grid;
          gap: 2px;
          padding: 8px 10px;
          border-radius: 9px;
          background: #f1f5f9;
          font-size: 11px;
        }
        .p360-block-chip span { color: #64748b; }
        .p360-attendance-panel { border-radius: 10px; }
        .p360-attendance-list { display: grid; gap: 8px; padding: 0 10px 10px; }
        .p360-attendance-bulk {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 10px 12px;
          border-radius: 10px;
          background: #f8fafc;
          border: 1px solid #dbe3ee;
          color: #475569;
          font-size: 12px;
          font-weight: 700;
        }
        .p360-attendance-row {
          display: grid;
          grid-template-columns: minmax(150px,1.5fr) 1fr .6fr .6fr 1.3fr auto auto auto;
          gap: 7px;
          align-items: center;
          padding: 8px;
          border-radius: 9px;
          background: #f8fafc;
        }
        .p360-attendance-player { display: grid; font-size: 12px; }
        .p360-attendance-player span { color: #64748b; font-size: 10px; }
        .p360-load-value { font-size: 11px; color: #475569; white-space: nowrap; }
        .p360-add-participant-row { display: flex; gap: 8px; }
        .p360-add-participant-row select { flex: 1; }
        .p360-card-actions {
          border-top: 1px solid #f1f5f9;
          padding-top: 8px;
          display: flex;
          gap: 10px;
          flex-wrap: wrap;
          align-items: center;
        }
        .p360-secondary-link {
          border: 0;
          padding: 6px 0;
          background: transparent;
          color: #1d4ed8;
          font: inherit;
          font-size: 12px;
          font-weight: 800;
          cursor: pointer;
        }
        .p360-inline-editor {
          border: 1px solid #bfdbfe;
          border-radius: 12px;
          padding: 12px;
          background: #f8fbff;
        }
        .p360-edit-block-list { display: grid; gap: 8px; }
        .p360-edit-block-row {
          display: grid;
          grid-template-columns: minmax(150px,1.2fr) minmax(120px,.8fr) 90px 90px minmax(150px,1.2fr) auto;
          gap: 8px;
          align-items: end;
          border: 1px solid #dbeafe;
          border-radius: 10px;
          padding: 10px;
          background: #fff;
        }
        .p360-edit-block-row label { display: grid; gap: 5px; font-size: 11px; font-weight: 800; color: #475569; }
        .p360-edit-block-row input {
          width: 100%;
          min-height: 40px;
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          padding: 8px 9px;
          color: #0f172a;
          background: #fff;
        }
        .p360-edit-block-actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
        .p360-card-text { margin: 0; color: #475569; font-size: 12px; line-height: 1.5; }
        .p360-info-note {
          border-left: 3px solid #0ea5e9;
          background: #f0f9ff;
          padding: 10px 12px;
          border-radius: 8px;
          color: #0c4a6e;
          font-size: 12px;
          line-height: 1.45;
        }
        .p360-empty-state {
          padding: 26px;
          display: grid;
          gap: 5px;
          text-align: center;
          border: 1px dashed #cbd5e1;
          border-radius: 14px;
          color: #64748b;
          background: #f8fafc;
        }
        .p360-empty-state strong { color: #334155; }
        .p360-empty-inline { margin: 0; color: #64748b; font-size: 12px; }
        .p360-error, .p360-readonly {
          padding: 12px 14px;
          border-radius: 10px;
          font-size: 12px;
          line-height: 1.45;
        }
        .p360-error { background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; }
        .p360-readonly { background: #fff7ed; color: #9a3412; border: 1px solid #fed7aa; }
        .p360-quick-create > summary { justify-content: flex-start; }
        .p360-quick-create > summary small { margin-left:auto;color:#64748b;font-weight:600;font-size:11px; }
        .p360-training-table { display:grid;gap:8px; }
        .p360-training-list-item { display:flex;justify-content:space-between;align-items:center;gap:16px;width:100%;border:1px solid #dbe4ef;border-radius:12px;background:#fff;padding:14px;text-align:left;color:#14243b;cursor:pointer; }
        .p360-training-list-item span:first-child { display:grid;gap:4px; }
        .p360-training-list-item small { color:#64748b;font-size:12px; }
        .p360-training-list-item:hover { border-color:#3b82f6;background:#eff6ff; }
        @media(max-width:600px) { .p360-training-list-item { flex-direction:column;align-items:flex-start; } }
        .p360-clone-bar {
          display:grid;grid-template-columns:minmax(220px,1.4fr) minmax(220px,1fr) auto;
          gap:10px;align-items:center;padding:12px;border:1px solid #dbeafe;border-radius:12px;background:#eff6ff;
        }
        .p360-clone-bar > div { display:grid;gap:2px; }
        .p360-clone-bar span { color:#475569;font-size:11px;line-height:1.4; }
        .p360-clone-bar select { min-height:44px;border:1px solid #bfdbfe;border-radius:9px;padding:8px;background:#fff;color:#0f172a; }
        .p360-quick-grid { display:grid;grid-template-columns:1.2fr 1fr 1fr .8fr;gap:10px; }
        .p360-quick-grid label,.p360-free-note { display:grid;gap:6px;font-size:12px;font-weight:800;color:#334155; }
        .p360-quick-grid input,.p360-free-note textarea {
          width:100%;min-height:44px;border:1px solid #cbd5e1;border-radius:9px;padding:9px 10px;background:#fff;color:#0f172a;font:inherit;
        }
        .p360-duration-readonly input { background:#f8fafc; }
        .p360-focus-section { display:grid;gap:9px;padding:14px;border:1px solid #e2e8f0;border-radius:12px;background:#f8fafc; }
        .p360-focus-section > div { display:grid;gap:3px; }
        .p360-focus-section small { color:#64748b;font-weight:500;line-height:1.4; }
        .p360-focus-grid { display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px; }
        .p360-focus-chip {
          position:relative;min-height:48px;display:flex!important;align-items:center;gap:8px!important;
          padding:10px 11px;border:1px solid #cbd5e1;border-radius:11px;background:#fff;color:#334155;
          cursor:pointer;font-size:12px!important;font-weight:800!important;
        }
        .p360-focus-chip input { position:absolute;opacity:0;pointer-events:none;width:1px!important;height:1px!important;min-height:0!important; }
        .p360-focus-chip.is-selected,
        .p360-focus-chip:has(input:checked) { border-color:#2563eb;background:#dbeafe;color:#1e3a8a;box-shadow:0 0 0 1px #2563eb inset; }
        .p360-focus-icon { font-size:18px; }
        .p360-free-note small { color:#94a3b8;font-weight:600; }
        .p360-advanced-details { border:1px solid #e2e8f0;border-radius:11px;background:#fff;overflow:hidden; }
        .p360-advanced-details > summary,.p360-block-details > summary {
          min-height:44px;display:flex;align-items:center;padding:10px 12px;cursor:pointer;color:#475569;font-size:12px;font-weight:800;
        }
        .p360-advanced-details[open] > summary { border-bottom:1px solid #e2e8f0; }
        .p360-advanced-details > .p360-form-grid,.p360-advanced-details > .p360-subsection { margin:12px; }
        .p360-focus-summary { display:flex;gap:7px;flex-wrap:wrap; }
        .p360-focus-summary span { padding:6px 9px;border-radius:999px;background:#dbeafe;color:#1e3a8a;font-size:11px;font-weight:800; }
        .p360-legacy-focus-note { font-size:11px;color:#94a3b8;font-style:italic; }
        .p360-default-hint { color:#64748b;font-size:11px;align-self:center;margin-right:auto; }
        .p360-block-details { border:1px solid #f1f5f9;border-radius:9px;background:#f8fafc; }
        .p360-block-details .p360-block-list { padding:0 10px 10px; }
        .p360-report-actions { display:flex;gap:8px;flex-wrap:wrap; }
        .p360-quick-players { border:1px solid #ddd6fe;background:#faf9ff;border-radius:12px;padding:12px; }
        .p360-player-directory { display:grid;gap:10px;min-width:0; }
        .p360-player-search-row { display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:end; }
        .p360-player-search-row label { display:grid;gap:5px;font-size:11px;font-weight:850; }
        .p360-player-search-row input { min-height:44px;width:100%;border:1px solid #cbd5e1;border-radius:9px;padding:9px 11px;background:#fff;color:#0f172a; }
        .p360-selected-count { min-height:44px;display:inline-flex;align-items:center;padding:8px 11px;border-radius:9px;background:#ede9fe;color:#5b21b6;font-size:11px;font-weight:900;white-space:nowrap; }
        .p360-player-check.is-current-roster { border-color:#c4b5fd;background:#faf9ff; }
        .p360-player-main { min-width:0;display:grid;gap:2px; }
        .p360-player-main strong { overflow:hidden;text-overflow:ellipsis;white-space:nowrap; }
        .p360-player-main small { color:#64748b;font-size:10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap; }
        .p360-player-pagination { display:grid;grid-template-columns:auto 1fr auto;gap:9px;align-items:center; }
        .p360-player-pagination span { text-align:center;color:#64748b;font-size:11px; }
        .p360-player-pagination button { min-height:44px; }
        .p360-player-pagination button:disabled { opacity:.45;cursor:not-allowed; }

        @media (max-width: 980px) {
          .p360-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .p360-clone-bar { grid-template-columns: 1fr; }
          .p360-quick-grid { grid-template-columns: repeat(2,minmax(0,1fr)); }
          .p360-focus-grid { grid-template-columns: repeat(2,minmax(0,1fr)); }
          .p360-block-row {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .p360-block-objective { grid-column: 1 / -1; }
          .p360-remove-block { position: absolute; top: 8px; right: 8px; }
          .p360-attendance-row {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .p360-attendance-player, .p360-att-notes, .p360-save-attendance, .p360-remove-participant, .p360-load-value {
            grid-column: 1 / -1;
          }
        }

        @media (max-width: 640px) {
          .p360-training-view {
            padding: 12px;
            padding-bottom: calc(104px + env(safe-area-inset-bottom, 0px));
            gap: 14px;
          }
          .p360-hero { display: grid; border-radius: 12px; }
          .p360-context-pill { justify-self: start; white-space: normal; }
          .p360-kpi-grid { grid-template-columns: 1fr 1fr; }
          .p360-quick-create > summary { flex-wrap:wrap; }
          .p360-quick-create > summary small { width:100%;margin-left:28px; }
          .p360-clone-bar,.p360-quick-grid { grid-template-columns: 1fr; }
          .p360-focus-grid { grid-template-columns: 1fr 1fr; }
          .p360-section-head { align-items:stretch;flex-direction:column; }
          .p360-report-actions { display:grid;grid-template-columns:1fr 1fr; }
          .p360-report-actions .p360-secondary-btn { width:100%; }
          .p360-form-grid { grid-template-columns: 1fr; }
          .p360-span-2 { grid-column: auto; }
          .p360-block-row { grid-template-columns: 1fr; padding-top: 46px; }
          .p360-block-objective { grid-column: auto; }
          .p360-edit-block-row { grid-template-columns: 1fr; }
          .p360-edit-block-actions { display: grid; grid-template-columns: 1fr; }
          .p360-edit-block-actions .p360-secondary-btn,
          .p360-edit-block-actions .p360-danger-link { width: 100%; }
          .p360-player-check-grid { grid-template-columns: 1fr; max-height:none; }
          .p360-player-search-row { grid-template-columns:1fr; }
          .p360-selected-count { justify-self:start; }
          .p360-player-pagination { grid-template-columns:1fr 1fr; }
          .p360-player-pagination span { grid-column:1/-1;grid-row:1;text-align:left; }
          .p360-subsection-head { display: grid; }
          .p360-subsection-head .p360-secondary-btn { width: 100%; }
          .p360-form-actions {
            display: grid;
            grid-template-columns: 1fr;
          }
          .p360-form-actions .p360-primary-btn,
          .p360-form-actions .p360-secondary-btn { width: 100%; }
          .p360-session-top { display: grid; }
          .p360-status, .p360-source-badge { justify-self: start; }
          .p360-attendance-row { grid-template-columns: 1fr 1fr; }
          .p360-attendance-bulk { align-items: stretch; flex-direction: column; }
          .p360-attendance-bulk .p360-secondary-btn { width: 100%; }
          .p360-add-participant-row { display: grid; }
        }
      </style>
    `;
  }

  _applyTab(container) {
    const trainingPanel = container.querySelector("#p360-panel-training");
    const externalPanel = container.querySelector("#p360-panel-external");
    const trainingTab = container.querySelector('[data-p360-tab="training"]');
    const externalTab = container.querySelector('[data-p360-tab="external"]');

    const external = this.activeTab === "external";
    if (trainingPanel) trainingPanel.hidden = external;
    if (externalPanel) externalPanel.hidden = !external;
    if (trainingTab) trainingTab.setAttribute("aria-selected", String(!external));
    if (externalTab) externalTab.setAttribute("aria-selected", String(external));
  }

  _bindParticipantSelectionTools(container) {
    const directory = container.querySelector("#p360-training-player-options");
    if (!directory) return;
    directory.querySelector("#p360-toggle-guest-directory")?.addEventListener("click",()=>{
      this.trainingGuestDirectoryOpen=!this.trainingGuestDirectoryOpen;
      this._refreshTrainingPlayerOptions(container,date,{query:"",page:1});
    });
    const date = directory.querySelector(".p360-player-directory")?.dataset.date
      || container.querySelector("#p360-training-date")?.value
      || this._defaultDate();

    directory.querySelectorAll('input[name="p360-training-player"]').forEach(input => {
      input.addEventListener("change", () => {
        const id = String(input.value || "");
        if (!id) return;
        if (input.checked) this.trainingPlayerSelection.add(id);
        else this.trainingPlayerSelection.delete(id);
        const count = directory.querySelector(".p360-selected-count");
        if (count) {
          count.textContent = `${this.trainingPlayerSelection.size} seleccionado${this.trainingPlayerSelection.size === 1 ? "" : "s"}`;
        }
        this._refreshTrainingPlayerOptions(container, date, {
          query: this.trainingPlayerQuery, page: this.trainingPlayerPage
        });
      });
    });

    directory.querySelector("#p360-select-all-players")?.addEventListener("click", () => {
      for(const player of this._eligiblePlayers(date))this.trainingPlayerSelection.add(String(player.id));
      this._refreshTrainingPlayerOptions(container, date, {
        query: this.trainingPlayerQuery,
        page: this.trainingPlayerPage
      });
    });

    directory.querySelector("#p360-select-visible-players")?.addEventListener("click", () => {
      directory.querySelectorAll('input[name="p360-training-player"]').forEach(input => {
        input.checked = true;
        if (input.value) this.trainingPlayerSelection.add(String(input.value));
      });
      const count = directory.querySelector(".p360-selected-count");
      if (count) {
        count.textContent = `${this.trainingPlayerSelection.size} seleccionado${this.trainingPlayerSelection.size === 1 ? "" : "s"}`;
      }
      this._refreshTrainingPlayerOptions(container, date, {
        query: this.trainingPlayerQuery, page: this.trainingPlayerPage
      });
    });

    directory.querySelector("#p360-clear-visible-players")?.addEventListener("click", () => {
      directory.querySelectorAll('input[name="p360-training-player"]').forEach(input => {
        if (input.value) this.trainingPlayerSelection.delete(String(input.value));
      });
      this._refreshTrainingPlayerOptions(container, date, {
        query: this.trainingPlayerQuery, page: this.trainingPlayerPage
      });
    });

    directory.querySelector("#p360-clear-all-players")?.addEventListener("click", () => {
      this.trainingPlayerSelection.clear();
      directory.querySelectorAll('input[name="p360-training-player"]').forEach(input => {
        input.checked = false;
      });
      const count = directory.querySelector(".p360-selected-count");
      if (count) count.textContent = "0 seleccionados";
      this.trainingMinutesOverrides.clear();
      this._refreshTrainingPlayerOptions(container,date);
    });

    const search = directory.querySelector("#p360-player-search");
    search?.addEventListener("input", () => {
      clearTimeout(this.trainingPlayerSearchTimer);
      const value = search.value;
      this.trainingPlayerSearchTimer = setTimeout(() => {
        this._refreshTrainingPlayerOptions(container, date, { query: value, page: 1 });
      }, 220);
    });

    // Independent page counters: navigating the roster never changes the guest page
    // or the selected ID set. The full roster is already available in memory.
    directory.querySelector(".p360-roster-prev")?.addEventListener("click",()=>{
      this.trainingRosterPage=Math.max(1,this.trainingRosterPage-1);
      this._refreshTrainingPlayerOptions(container,date);
    });
    directory.querySelector(".p360-roster-next")?.addEventListener("click",()=>{
      this.trainingRosterPage++;
      this._refreshTrainingPlayerOptions(container,date);
    });
    directory.querySelector(".p360-player-prev")?.addEventListener("click", () => {
      this._refreshTrainingPlayerOptions(container, date, {
        query: this.trainingPlayerQuery,
        page: Math.max(1, this.trainingPlayerPage - 1)
      });
    });
    directory.querySelector(".p360-player-next")?.addEventListener("click", () => {
      this._refreshTrainingPlayerOptions(container, date, {
        query: this.trainingPlayerQuery,
        page: this.trainingPlayerPage + 1
      });
    });
  }

  _collectBlocks(form) {
    return [...form.querySelectorAll(".p360-block-row")]
      .map((row, index) => {
        const title = row.querySelector(".p360-block-title")?.value.trim() || "";
        const code = row.querySelector(".p360-block-code")?.value.trim() || "";
        const duration = numberOrNull(row.querySelector(".p360-block-duration")?.value);
        const intensity = numberOrNull(row.querySelector(".p360-block-intensity")?.value);
        const objective = row.querySelector(".p360-block-objective-input")?.value.trim() || "";

        if (!title && !code && duration === null && intensity === null && !objective) {
          return null;
        }

        return {
          block_order: index + 1,
          title: title || code || `Bloque ${index + 1}`,
          activity_code: code || null,
          duration_minutes: duration,
          intensity,
          objective: objective || null
        };
      })
      .filter(Boolean);
  }

  async _bindEvents(container) {
    container.querySelectorAll("[data-p360-tab]").forEach(button => {
      button.addEventListener("click", () => {
        this.activeTab = button.dataset.p360Tab === "external" ? "external" : "training";
        this._applyTab(container);
      });
    });

    container.querySelectorAll(".p360-kind-select").forEach(select => {
      select.addEventListener("change", async () => {
        const session = (this.sessions || []).find(row => String(row.id) === String(select.dataset.sessionId));
        if (!this._canEditTrainingSession(session)) return;
        select.disabled = true;
        try {
          const { error } = await this.supabase.rpc("iq_v64_correct_training_kind", {
            p_session_id: session.id, p_team_season_id: session.team_season_id, p_kind: select.value
          });
          if (error) throw error;
          await this.render(this.containerId, this.teamId);
        } catch (error) {
          select.value = confirmedTrainingModality(session)||"";
          select.disabled = false;
          this.lastError = error;
          window.alert("No se pudo corregir el tipo de entrenamiento: " + (error?.message || error));
        }
      });
    });

    container.addEventListener("change", event => {
      const input = event.target.closest?.(".p360-player-minute-input");
      if (!input) return;
      const value = input.value.trim();
      if (value === "") this.trainingMinutesOverrides.delete(input.dataset.playerId);
      else this.trainingMinutesOverrides.set(input.dataset.playerId,Number(value));
    });

    this._bindParticipantSelectionTools(container);

    // V75 exchange is read-only and scoped to the current team-season. The
    // player-centric history may contain other clubs or historical seasons.
    const trainingEvidenceFile=container.querySelector(".p360-evidence-file-v75");
    trainingEvidenceFile?.addEventListener("change",async()=>{
      const file=trainingEvidenceFile.files?.[0];
      if(!file)return;
      const status=container.querySelector(".p360-evidence-status-v75");
      try{
        if(!this._can(Permission.EXPORT_REPORT)||!this._can(Permission.VIEW_TRAINING))
          throw new Error("No tienes permiso para consultar la plantilla.");
        if(file.size>1_000_000)throw new Error("El CSV supera 1 MB.");
        const selected=(this.sessions||[]).filter(s=>String(s.team_season_id)===String(this.teamSeasonId));
        const preview=previewTrainingEvidenceCsvV75(await file.text(),{
          sessions:selected,teamSeasonId:this.teamSeasonId
        });
        // Preflight is audit metadata, never a permission or a write operation.
        this._trainingImportPlanV77=null;
        const apply=container.querySelector(".p360-apply-evidence-v77");
        if(apply)apply.disabled=true;
        let revisionMessage="Verificación de versiones pendiente.";
        try{
          const plan=buildTrainingImportPreflightV76({
            preview,sessions:selected,teamSeasonId:this.teamSeasonId,
            seasonStatus:this._seasonContext()?.data_status||"ACTIVE"
          });
          revisionMessage="Preflight de versiones preparado para "+plan.changed+" cambio(s), sin aplicar.";
          if(plan.changed>0 && TRAINING_IMPORT_V77_CONFIG.enabled && this._can(Permission.IMPORT_TRAINING_ATTENDANCE) && this._can(Permission.EDIT_TRAINING)){
            this._trainingImportPlanV77=plan;
            if(apply)apply.disabled=false;
          }
        }catch(preflightError){
          revisionMessage="Preflight no disponible: "+String(preflightError.message||preflightError)+
            " Revisa los registros en el editor antes de modificar nada.";
        }
        if(status)status.textContent=preview.changed+" participante(s) con cambios. "+
          preview.warnings.slice(0,3).join(" ")+" "+revisionMessage+" "+preview.message;
      }catch(error){
        if(status)status.textContent="Revisión cancelada: "+String(error.message||error);
      }finally{trainingEvidenceFile.value="";}
    });

    container.querySelector(".p360-apply-evidence-v77")?.addEventListener("click",async event=>{
      const button=event.currentTarget,status=container.querySelector(".p360-evidence-status-v75");
      if(!TRAINING_IMPORT_V77_CONFIG.enabled || !this._trainingImportPlanV77 || button.disabled)return;
      const plan=this._trainingImportPlanV77;
      if(String(plan.teamSeasonId)!==String(this.teamSeasonId)){
        if(status)status.textContent="Ha cambiado la temporada. Importación cancelada.";return;
      }
      if(!confirm("¿Aplicar "+plan.changed+" cambio(s) de asistencia después de volver a verificar los registros? Esta operación modifica datos reales."))return;
      button.disabled=true;
      try{
        const fresh=await this.service.listSessions({teamSeasonId:this.teamSeasonId,limit:500});
        const freshScoped=fresh.filter(item=>String(item.team_season_id)===String(this.teamSeasonId));
        const gateway=new TrainingAttendanceImportServiceV77({client:this.supabase,auth:this.auth});
        await gateway.apply({plan,freshSessions:freshScoped,teamId:this.teamId,confirmed:true});
        this._trainingImportPlanV77=null;
        if(status)status.textContent="Asistencias actualizadas y auditadas por el servidor.";
        await this.render(this.containerId,this.teamId);
      }catch(error){
        this._trainingImportPlanV77=null;
        if(status)status.textContent="No se ha modificado ninguna fila: "+String(error.message||error)+". Vuelve a cargar el CSV.";
      }
    });

    const trainingForm = container.querySelector("#p360-training-form");
    const trainingDate = container.querySelector("#p360-training-date");
    const trainingStart = container.querySelector("#p360-training-start-time");
    const trainingEnd = container.querySelector("#p360-training-end-time");
    const trainingDuration = container.querySelector("#p360-training-duration");
    const trainingTitle = container.querySelector("#p360-training-title");
    const cloneSourceId = container.querySelector("#p360-training-clone-source-id");

    const focusInputs = () => [...container.querySelectorAll('input[name="p360-training-focus"]')];
    const selectedFocusCodes = () => focusInputs().filter(input => input.checked).map(input => input.value);
    const syncFocusVisuals = () => {
      focusInputs().forEach(input => input.closest(".p360-focus-chip")?.classList.toggle("is-selected", input.checked));
      if (trainingTitle && (!trainingTitle.dataset.manualTitle || trainingTitle.value === "Entrenamiento")) {
        trainingTitle.value = this._quickTrainingTitle(selectedFocusCodes());
      }
    };

    focusInputs().forEach(input => input.addEventListener("change", syncFocusVisuals));

    trainingDate?.addEventListener("change", () => {
      // A date correction must never silently replace a copied/selected player list.
      this._refreshTrainingPlayerOptions(container, trainingDate.value, {
        selectedIds: [...this.trainingPlayerSelection],
        query: "",
        page: 1
      });
    });

    const syncTrainingDuration = () => {
      if (!trainingDuration) return null;
      const value = minutesBetweenTimes(trainingStart?.value, trainingEnd?.value);
      trainingDuration.value = value === null ? "" : String(value);
      this._formStartValue = trainingStart?.value || "";
      this._formEndValue = trainingEnd?.value || "";
      container.querySelectorAll(".p360-player-minute-input").forEach(input => { if (!this.trainingMinutesOverrides.has(input.dataset.playerId)) input.value = value ?? ""; });
      return value;
    };
    trainingStart?.addEventListener("input", syncTrainingDuration);
    this._formStartValue = trainingStart?.value || "";
    this._formEndValue = trainingEnd?.value || "";
    trainingEnd?.addEventListener("input", syncTrainingDuration);
    trainingTitle?.addEventListener("input", () => {
      trainingTitle.dataset.manualTitle = trainingTitle.value.trim() && trainingTitle.value.trim() !== this._quickTrainingTitle(selectedFocusCodes()) ? "1" : "";
    });

    let blockCounter = container.querySelectorAll(".p360-block-row").length;

    const applyClone = async session => {
      if (!session || !trainingForm) return;
      const focuses = this._trainingFocusCodes(session);
      focusInputs().forEach(input => { input.checked = focuses.includes(String(input.value).toUpperCase()); });
      syncFocusVisuals();

      if (trainingStart) trainingStart.value = String(session.start_time || "").slice(0, 5);
      if (trainingEnd) trainingEnd.value = String(session.end_time || "").slice(0, 5);
      syncTrainingDuration();

      const intensity = trainingForm.querySelector("#p360-training-intensity");
      if (intensity) intensity.value = session.intensity ?? "";
      const objective = trainingForm.querySelector("#p360-training-objective");
      if (objective) objective.value = session.objective || "";
      const notes = trainingForm.querySelector("#p360-training-notes");
      if (notes) notes.value = "";

      if (trainingTitle) {
        trainingTitle.dataset.manualTitle = "";
        trainingTitle.value = session.title || this._quickTrainingTitle(focuses);
        trainingTitle.dataset.manualTitle = "1";
      }
      if (cloneSourceId) cloneSourceId.value = session.id || "";
      const kind = trainingForm.querySelector("#p360-training-kind");
      if (kind) kind.value = confirmedTrainingModality(session)||"";

      const blocks = container.querySelector("#p360-blocks-container");
      if (blocks) {
        blocks.innerHTML = (session.blocks || []).map((block, index) => this._renderBlockRow(index + 1, block)).join("");
        blockCounter = (session.blocks || []).length;
      }

      const advanced = container.querySelector("#p360-training-advanced");
      if ((session.blocks || []).length && advanced) advanced.open = true;

      const cloneDate = trainingDate?.value || this._defaultDate();
      const selected = [...new Set((session.participants || []).map(participant => String(participant.player_id)).filter(Boolean))];
      for(const id of selected){const identity=this.trainingPlayerIdentities?.get(id)||this._playerDirectory().get(id);if(identity)this.trainingSelectedIdentities.set(id,identity);}
      this.trainingMinutesOverrides = new Map((session.participants || []).filter(p => p.duration_override_minutes != null || p.participated_minutes != null).map(p => [String(p.player_id),Number(p.duration_override_minutes ?? p.participated_minutes)]));
      await this._refreshTrainingPlayerOptions(container, cloneDate, {
        selectedIds: selected,
        query: "",
        page: 1
      });
    };

    container.querySelector("#p360-clone-training")?.addEventListener("click", async () => {
      const id = container.querySelector("#p360-clone-source")?.value;
      const source = (this.sessions || []).find(session => String(session.id) === String(id));
      if (!source) {
        alert("Selecciona primero un entrenamiento anterior.");
        return;
      }
      await applyClone(source);
      const panel = container.querySelector("#p360-create-training-panel");
      if (panel) panel.open = true;
    });

    container.querySelector("#p360-cancel-training")?.addEventListener("click", async () => {
      const panel = container.querySelector("#p360-create-training-panel");
      if (!trainingForm) return;

      trainingForm.reset();
      if (cloneSourceId) cloneSourceId.value = "";
      if (trainingTitle) {
        trainingTitle.dataset.manualTitle = "";
        trainingTitle.value = "Entrenamiento";
      }
      const blocks = container.querySelector("#p360-blocks-container");
      if (blocks) blocks.innerHTML = "";
      blockCounter = 0;

      const date = trainingForm.querySelector("#p360-training-date")?.value || this._defaultDate();
      await this._refreshTrainingPlayerOptions(container, date, {
        resetSelection: true,
        query: "",
        page: 1
      });
      syncTrainingDuration();
      syncFocusVisuals();

      if (panel) panel.open = false;
    });

    container.querySelector("#p360-add-block")?.addEventListener("click", () => {
      blockCounter += 1;
      const target = container.querySelector("#p360-blocks-container");
      if (target) target.insertAdjacentHTML("beforeend", this._renderBlockRow(blockCounter));
    });

    if (this._delegatedClickContainer && this._delegatedClickHandler) {
      this._delegatedClickContainer.removeEventListener(
        "click",
        this._delegatedClickHandler
      );
    }

    this._delegatedClickHandler = async event => {
      if (event.target.closest(".p360-overview-filter-pending")) {
        this.trainingHistoryFilters.status = "PENDING";
        this.trainingHistoryPage = 1;
        this.trainingDetailId = null;
        await this.render(this.containerId, this.teamId);
        document.getElementById("p360-training-history")?.scrollIntoView?.({ block: "start", behavior: "smooth" });
        return;
      }
      const validateTraining = event.target.closest(".p360-validation-toggle");
      if (validateTraining) {
        const session = (this.sessions||[]).find(x=>String(x.id)===String(validateTraining.dataset.sessionId));
        if (!this._canEditTrainingSession(session)) return;
        const desired = validateTraining.dataset.validate === "true";
        if (desired) {
          const issues = this._validationIssues(session);
          if (issues.length) {
            alert(this.t("training.validation.issues","Antes de validar: {issues}",{issues:this._validationIssueCopy(issues)}));
            this.trainingDetailId = String(session.id);
            const attendance = container.querySelector(".p360-attendance-panel");
            if (attendance) attendance.open = true;
            return;
          }
        }
        if (!confirm(desired
          ? this.t("training.validation.singleConfirm","¿Validar este entrenamiento con asistencia y minutos confirmados?")
          : this.t("training.validation.reopenConfirm","¿Reabrir la sesión para corregir los datos?"))) return;
        validateTraining.disabled = true;
        try {
          const {error}=await this.supabase.rpc("iq_v65_set_training_validation",{
            p_session_id:session.id,p_team_season_id:session.team_season_id,p_validate:desired
          });
          if(error)throw error;
          this.trainingValidationFeedback={passed:desired?1:0,details:[]};
          await this.render(this.containerId,this.teamId);
        } catch(error) {
          validateTraining.disabled=false;
          alert(this._validationIssueCopy([{code:trainingValidationErrorCodeV83(error),count:1}]));
        }
        return;
      }
            const openTraining = event.target.closest(".p360-training-list-item");
      if (openTraining) {
        this.trainingDetailId = openTraining.dataset.sessionId;
        this.editingTrainingId = null;
        await this.render(this.containerId,this.teamId);
        return;
      }
      if (event.target.closest(".p360-training-back")) {
        this.trainingDetailId = null;
        this.editingTrainingId = null;
        await this.render(this.containerId,this.teamId);
        return;
      }
      const repeatSession = event.target.closest(".p360-repeat-session");
      if (repeatSession) {
        const select = container.querySelector("#p360-clone-source");
        const button = container.querySelector("#p360-clone-training");
        const panel = container.querySelector("#p360-create-training-panel");
        if (select && button) {
          select.value = repeatSession.dataset.sessionId || "";
          if (panel) panel.open = true;
          button.click();
          panel?.scrollIntoView?.({ behavior: "smooth", block: "start" });
        }
        return;
      }

      const exportSession = event.target.closest(".p360-export-session-word");
      if (exportSession) {
        const session = (this.sessions || []).find(item => String(item.id) === String(exportSession.dataset.sessionId));
        if (!session || !this._can(Permission.EXPORT_REPORT)) return;
        exportTrainingSessionDocx({
          session,
          teamName: DataStore.getTeamById?.(this.teamId)?.name || "Equipo",
          seasonName: DataStore.getActiveSeasonDisplayName?.(this.teamId) || this._seasonContext()?.name || "Temporada",
          directory: this._playerDirectory()
        });
        return;
      }

      if (event.target.closest(".p360-export-season-word")) {
        if (!this._can(Permission.EXPORT_REPORT)) return;
        exportTrainingSeasonDocx({
          sessions: this.sessions || [],
          teamName: DataStore.getTeamById?.(this.teamId)?.name || "Equipo",
          seasonName: DataStore.getActiveSeasonDisplayName?.(this.teamId) || this._seasonContext()?.name || "Temporada",
          directory: this._playerDirectory()
        });
        return;
      }

      if(event.target.closest(".p360-export-evidence-v75")){
        const status=container.querySelector(".p360-evidence-status-v75");
        try{
          if(!this._can(Permission.EXPORT_REPORT)||!this._can(Permission.VIEW_TRAINING))
            throw new Error("Sin permiso de exportación.");
          const sessions=(this.sessions||[]).filter(s=>String(s.team_season_id)===String(this.teamSeasonId));
          const data=exportTrainingEvidenceCsvV75({sessions,teamSeasonId:this.teamSeasonId});
          const url=URL.createObjectURL(new Blob([data.content],{type:"text/csv;charset=utf-8"}));
          const a=document.createElement("a");a.href=url;a.download=data.filename;
          document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
          if(status)status.textContent="Plantilla exportada: "+data.sessionCount+" entrenamientos, "+data.rows+" filas. Solo se puede revisar; no se guardan cambios por esta vía.";
        }catch(error){if(status)status.textContent="Exportación cancelada: "+String(error.message||error);}
        return;
      }
      if(event.target.closest(".p360-preview-evidence-v75")){
        if(this._can(Permission.EXPORT_REPORT)&&this._can(Permission.VIEW_TRAINING))
          container.querySelector(".p360-evidence-file-v75")?.click();
        return;
      }
      if (event.target.closest(".p360-export-season-csv")) {
        if (!this._can(Permission.EXPORT_REPORT)) return;
        exportTrainingSeasonCsv({
          sessions: this.sessions || [],
          teamName: DataStore.getTeamById?.(this.teamId)?.name || "Equipo",
          seasonName: DataStore.getActiveSeasonDisplayName?.(this.teamId) || this._seasonContext()?.name || "Temporada"
        });
        return;
      }

      const removeBlock = event.target.closest(".p360-remove-block");
      if (removeBlock) {
        const rows = container.querySelectorAll(".p360-block-row");
        if (rows.length <= 1) {
          rows[0]?.querySelectorAll("input").forEach(input => { input.value = ""; });
        } else {
          removeBlock.closest(".p360-block-row")?.remove();
        }
        return;
      }

      const editSession = event.target.closest(".p360-edit-session");
      if (editSession) {
        const target = this.sessions.find(s => String(s.id) === String(editSession.dataset.sessionId));
        if (!this._canEditTrainingSession(target)) return;
        this.editingTrainingId = editSession.dataset.sessionId || null;
        this.editingExternalId = null;
        await this.render(this.containerId, this.teamId);
        return;
      }

      const cancelTrainingEdit = event.target.closest(".p360-cancel-training-edit");
      if (cancelTrainingEdit) {
        this.editingTrainingId = null;
        await this.render(this.containerId, this.teamId);
        return;
      }

      const editExternal = event.target.closest(".p360-edit-external");
      if (editExternal) {
        this.editingExternalId = editExternal.dataset.sessionId || null;
        this.editingTrainingId = null;
        this.activeTab = "external";
        await this.render(this.containerId, this.teamId);
        return;
      }

      const cancelExternalEdit = event.target.closest(".p360-cancel-external-edit");
      if (cancelExternalEdit) {
        this.editingExternalId = null;
        this.activeTab = "external";
        await this.render(this.containerId, this.teamId);
        return;
      }

      const addEditBlock = event.target.closest(".p360-add-edit-block");
      if (addEditBlock) {
        const list = addEditBlock.closest(".p360-training-edit-form")?.querySelector(".p360-edit-block-list");
        if (!list) return;
        const nextOrder = list.querySelectorAll(".p360-edit-block-row").length + 1;
        list.insertAdjacentHTML("beforeend", this._renderEditableBlockRow({}, nextOrder));
        return;
      }

      const saveEditBlock = event.target.closest(".p360-save-edit-block");
      if (saveEditBlock) {
        const row = saveEditBlock.closest(".p360-edit-block-row");
        const form = saveEditBlock.closest(".p360-training-edit-form");
        if (!row || !form) return;

        const title = row.querySelector(".p360-edit-block-title")?.value.trim();
        if (!title) {
          alert("⚠️ Indica un nombre para el bloque.");
          return;
        }

        saveEditBlock.disabled = true;
        try {
          await this.service.saveBlock({
            trainingSessionId: form.dataset.sessionId,
            blockId: row.dataset.blockId || null,
            blockOrder: Number(row.dataset.blockOrder) || 1,
            title,
            activityCode: row.querySelector(".p360-edit-block-code")?.value.trim() || null,
            objective: row.querySelector(".p360-edit-block-objective-input")?.value.trim() || null,
            durationMinutes: numberOrNull(row.querySelector(".p360-edit-block-duration")?.value),
            intensity: numberOrNull(row.querySelector(".p360-edit-block-intensity")?.value)
          });
          this.editingTrainingId = form.dataset.sessionId;
          await this.render(this.containerId, this.teamId);
        } catch (error) {
          console.error("[TrainingView] Error guardando bloque:", error);
          alert(`❌ ${error.message || error}`);
          saveEditBlock.disabled = false;
        }
        return;
      }

      const deleteEditBlock = event.target.closest(".p360-delete-edit-block");
      if (deleteEditBlock) {
        const row = deleteEditBlock.closest(".p360-edit-block-row");
        const form = deleteEditBlock.closest(".p360-training-edit-form");
        if (!row || !form) return;

        const blockId = row.dataset.blockId || null;
        if (!blockId) {
          row.remove();
          return;
        }
        if (!confirm("¿Eliminar este bloque del entrenamiento?")) return;

        deleteEditBlock.disabled = true;
        try {
          await this.service.deleteBlock({
            trainingSessionId: form.dataset.sessionId,
            blockId
          });
          this.editingTrainingId = form.dataset.sessionId;
          await this.render(this.containerId, this.teamId);
        } catch (error) {
          console.error("[TrainingView] Error eliminando bloque:", error);
          alert(`❌ ${error.message || error}`);
          deleteEditBlock.disabled = false;
        }
        return;
      }

      const removeParticipant = event.target.closest(".p360-remove-participant");
      if (removeParticipant) {
        const session=this.sessions.find(s=>String(s.id)===String(removeParticipant.dataset.sessionId));
        if(!this._canEditTrainingSession(session))return;
        if (!confirm("¿Quitar a este jugador de la sesión? Úsalo solo para corregir una inclusión errónea.")) return;

        removeParticipant.disabled = true;
        try {
          await this.service.removeParticipant({
            trainingSessionId: removeParticipant.dataset.sessionId,
            teamSeasonId: session.team_season_id,
            playerId: removeParticipant.dataset.playerId
          });
          await this.render(this.containerId, this.teamId);
        } catch (error) {
          console.error("[TrainingView] Error quitando participante:", error);
          alert(`❌ ${error.message || error}`);
          removeParticipant.disabled = false;
        }
        return;
      }

      const saveAttendance = event.target.closest(".p360-save-attendance");
      if (saveAttendance) {
        const row = saveAttendance.closest(".p360-attendance-row");
        if (!row) return;

        saveAttendance.disabled = true;
        try {
          await this.service.setParticipant({
            trainingSessionId: saveAttendance.dataset.sessionId,
            playerId: saveAttendance.dataset.playerId,
            attendanceStatus: row.querySelector(".p360-att-status")?.value || "PLANNED",
            participatedMinutes: numberOrNull(row.querySelector(".p360-att-minutes")?.value),
            rpe: numberOrNull(row.querySelector(".p360-att-rpe")?.value),
            notes: row.querySelector(".p360-att-notes")?.value.trim() || null
          });
          await this.render(this.containerId, this.teamId);
        } catch (error) {
          console.error("[TrainingView] Error guardando asistencia:", error);
          alert(`❌ ${error.message || error}`);
          saveAttendance.disabled = false;
        }
        return;
      }

      const confirmPlanned = event.target.closest(".p360-confirm-planned");
      if (confirmPlanned) {
        const session = this.sessions.find(
          item => String(item.id) === String(confirmPlanned.dataset.sessionId)
        );
        const planned = (session?.participants || []).filter(
          participant => String(participant.attendance_status || "").toUpperCase() === "PLANNED"
        );
        if (!session || !planned.length) return;

        if (!confirm(this.t("training.validation.allPresentConfirm", "¿Confirmas que todos los participantes pendientes realmente asistieron durante la sesión completa?"))) return;
        confirmPlanned.disabled = true;
        try {
          const duration = this._sessionDuration(session);
          for (const participant of planned) {
            await this.service.setParticipant({
              trainingSessionId: session.id,
              playerId: participant.player_id,
              attendanceStatus: "PRESENT",
              participatedMinutes: duration,
              rpe: numberOrNull(participant.rpe),
              notes: participant.notes || null
            });
          }
          await this.render(this.containerId, this.teamId);
        } catch (error) {
          console.error("[TrainingView] Error confirmando asistencia planificada:", error);
          alert(`❌ ${error.message || error}`);
          confirmPlanned.disabled = false;
        }
        return;
      }

      const addParticipant = event.target.closest(".p360-add-participant");
      if (addParticipant) {
        const wrapper = addParticipant.closest(".p360-add-participant-row");
        const playerId = wrapper?.querySelector(".p360-new-participant-player")?.value;
        if (!playerId) return;

        addParticipant.disabled = true;
        try {
          const session = this.sessions.find(
            item => String(item.id) === String(addParticipant.dataset.sessionId)
          );
          const alreadyOccurred = String(session?.session_date || "") <= localIsoDate();
          await this.service.setParticipant({
            trainingSessionId: addParticipant.dataset.sessionId,
            playerId,
            attendanceStatus: alreadyOccurred ? "PRESENT" : "PLANNED",
            participatedMinutes: alreadyOccurred
              ? this._sessionDuration(session)
              : null
          });
          await this.render(this.containerId, this.teamId);
        } catch (error) {
          console.error("[TrainingView] Error añadiendo participante:", error);
          alert(`❌ ${error.message || error}`);
          addParticipant.disabled = false;
        }
        return;
      }

      const archive = event.target.closest(".p360-archive-session");
      if (archive) {
        const session=this.sessions.find(s=>String(s.id)===String(archive.dataset.sessionId));
        if(!this._canForTrainingSession(session,Permission.DELETE_TRAINING))return;
        if (!confirm("¿Archivar esta sesión? Se conservarán sus datos históricos.")) return;
        archive.disabled = true;
        try {
          await this.service.archiveSession(archive.dataset.sessionId);
          await this.render(this.containerId, this.teamId);
        } catch (error) {
          console.error("[TrainingView] Error archivando sesión:", error);
          alert(`❌ ${error.message || error}`);
          archive.disabled = false;
        }
      }
    };

    container.addEventListener("click", this._delegatedClickHandler);
    this._delegatedClickContainer = container;

    const trainingEditForm = container.querySelector(".p360-training-edit-form");
    if (trainingEditForm) {
      const editStart = trainingEditForm.querySelector(".p360-edit-training-start");
      const editEnd = trainingEditForm.querySelector(".p360-edit-training-end");
      const editDuration = trainingEditForm.querySelector(".p360-edit-training-duration");
      const syncEditDuration = () => {
        const duration = minutesBetweenTimes(editStart?.value, editEnd?.value);
        if (editDuration) editDuration.value = duration === null ? "" : String(duration);
        return duration;
      };
      editStart?.addEventListener("input", syncEditDuration);
      editEnd?.addEventListener("input", syncEditDuration);

      trainingEditForm.addEventListener("submit", async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const submit = form.querySelector('button[type="submit"]');
        const date = form.querySelector(".p360-edit-training-date")?.value;
        const title = form.querySelector(".p360-edit-training-title")?.value.trim();
        const durationMinutes = syncEditDuration();

        if (!date || !title || durationMinutes === null) {
          alert("⚠️ Indica fecha, nombre y un horario válido.");
          return;
        }

        submit.disabled = true;
        try {
          await this.service.updateSession({
            trainingSessionId: form.dataset.sessionId,
            teamSeasonId: this.teamSeasonId,
            sessionDate: date,
            title,
            objective: form.querySelector(".p360-edit-training-objective")?.value.trim() || null,
            durationMinutes,
            intensity: numberOrNull(form.querySelector(".p360-edit-training-intensity")?.value),
            startTime: editStart?.value || null,
            endTime: editEnd?.value || null
          });
          this.editingTrainingId = null;
          await this.render(this.containerId, this.teamId);
        } catch (error) {
          console.error("[TrainingView] Error corrigiendo entrenamiento:", error);
          alert(`❌ ${error.message || error}`);
          submit.disabled = false;
        }
      });
    }

    const externalEditForm = container.querySelector(".p360-external-edit-form");
    if (externalEditForm) {
      const editExternalDate = externalEditForm.querySelector(".p360-edit-external-date");
      editExternalDate?.addEventListener("change", () => {
        const select = externalEditForm.querySelector(".p360-edit-external-player");
        if (select) {
          const selected = select.value;
          select.innerHTML = this._renderExternalPlayerOptions(editExternalDate.value, selected);
        }
      });

      externalEditForm.addEventListener("submit", async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const submit = form.querySelector('button[type="submit"]');
        const date = form.querySelector(".p360-edit-external-date")?.value;
        const playerId = form.querySelector(".p360-edit-external-player")?.value;
        const title = form.querySelector(".p360-edit-external-title")?.value.trim();

        if (!date || !playerId || !title) {
          alert("⚠️ Indica fecha, jugador y actividad.");
          return;
        }

        submit.disabled = true;
        try {
          await this.service.updateExternalDevelopment({
            externalSessionId: form.dataset.sessionId,
            teamSeasonId: this.teamSeasonId,
            playerId,
            activityDate: date,
            title,
            activityCode: form.querySelector(".p360-edit-external-code")?.value.trim() || null,
            providerType: form.querySelector(".p360-edit-external-provider-type")?.value || null,
            providerName: form.querySelector(".p360-edit-external-provider")?.value.trim() || null,
            objective: form.querySelector(".p360-edit-external-objective")?.value.trim() || null,
            durationMinutes: numberOrNull(form.querySelector(".p360-edit-external-duration")?.value),
            intensity: numberOrNull(form.querySelector(".p360-edit-external-intensity")?.value),
            rpe: numberOrNull(form.querySelector(".p360-edit-external-rpe")?.value),
            notes: form.querySelector(".p360-edit-external-notes")?.value.trim() || null
          });
          this.editingExternalId = null;
          this.activeTab = "external";
          await this.render(this.containerId, this.teamId);
        } catch (error) {
          console.error("[TrainingView] Error corrigiendo tecnificación:", error);
          alert(`❌ ${error.message || error}`);
          submit.disabled = false;
        }
      });
    }

    container.querySelector("#p360-training-form")?.addEventListener("submit", async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const submit = form.querySelector('button[type="submit"]');
      const date = form.querySelector("#p360-training-date")?.value;
      const focusCodes = [...form.querySelectorAll('input[name="p360-training-focus"]:checked')]
        .map(input => String(input.value || "").toUpperCase())
        .filter(Boolean);
      const titleInput = form.querySelector("#p360-training-title");
      const title = (titleInput?.value.trim() || this._quickTrainingTitle(focusCodes)).slice(0, 140);

      if (!date) {
        alert("⚠️ Indica la fecha del entrenamiento.");
        return;
      }
      if (!focusCodes.length) {
        alert("⚠️ Marca al menos un tipo de trabajo. Con uno o dos toques es suficiente.");
        return;
      }

      const selectedPlayers = [...this.trainingPlayerSelection].filter(Boolean);
      if (!selectedPlayers.length) {
        alert("⚠️ Selecciona al menos un jugador. La plantilla elegible aparece marcada por defecto.");
        return;
      }

      const startTime = form.querySelector("#p360-training-start-time")?.value || "";
      const endTime = form.querySelector("#p360-training-end-time")?.value || "";
      const durationMinutes = minutesBetweenTimes(startTime, endTime);

      if (durationMinutes === null) {
        alert("⚠️ Indica una hora de inicio y fin válidas. La hora de fin debe ser posterior al inicio.");
        return;
      }

      const alreadyOccurred = String(date) < localIsoDate() || (String(date) === localIsoDate() && endTime <= new Date().toTimeString().slice(0,5));
      const sessionKind=form.querySelector("#p360-training-kind")?.value;
      if(!TRAINING_MODALITIES.includes(sessionKind)){alert(this.t("training.history.modalityPending","Selecciona la modalidad."));return;}
      let participants;
      try { participants = selectedPlayers.map(playerId => {
        const override = this.trainingMinutesOverrides.get(String(playerId));
        const effective = override == null ? durationMinutes : Number(override);
        if (!Number.isInteger(effective) || effective < 0 || effective > durationMinutes) {
          throw new Error("Los minutos individuales deben estar entre 0 y la duración general.");
        }
        return {
          player_id: playerId,
          attendance_status: alreadyOccurred ? "PRESENT" : "PLANNED",
          participated_minutes: alreadyOccurred ? effective : null,
          duration_override_minutes: override == null || Number(override) === durationMinutes ? null : effective
        };
      }); } catch (error) { alert(error.message); return; }
      const cloneSourceIdValue = form.querySelector("#p360-training-clone-source-id")?.value || null;
      const advanced = form.querySelector("#p360-training-advanced");
      const entryMode = cloneSourceIdValue ? "CLONE" : (advanced?.open ? "ADVANCED" : "QUICK");

      submit.disabled = true;
      try {
        await this.service.createSession({
          teamSeasonId: this.teamSeasonId,
          sessionDate: date,
          title,
          objective: form.querySelector("#p360-training-objective")?.value.trim() || null,
          notes: form.querySelector("#p360-training-notes")?.value.trim() || null,
          durationMinutes,
          intensity: numberOrNull(form.querySelector("#p360-training-intensity")?.value),
          startTime,
          endTime,
          blocks: this._collectBlocks(form),
          participants,
          focusCodes,
          cloneSourceId: cloneSourceIdValue,
          entryMode,
          sessionKind,
          completeOnSave: alreadyOccurred
        });
        this._resetTrainingPlayerSelection(date);
        await this.render(this.containerId, this.teamId);
      } catch (error) {
        console.error("[TrainingView] Error creando entrenamiento:", error);
        alert(`❌ ${error.message || error}`);
        submit.disabled = false;
      }
    });

    const externalDate = container.querySelector("#p360-external-date");
    externalDate?.addEventListener("change", () => {
      const select = container.querySelector("#p360-external-player");
      if (select) select.innerHTML = this._renderExternalPlayerOptions(externalDate.value);
    });

    container.querySelector("#p360-cancel-external")?.addEventListener("click", () => {
      const panel = container.querySelector("#p360-create-external-panel");
      const form = container.querySelector("#p360-external-form");
      if (!form) return;

      form.reset();

      const date = form.querySelector("#p360-external-date")?.value || this._defaultDate();
      const select = form.querySelector("#p360-external-player");
      if (select) select.innerHTML = this._renderExternalPlayerOptions(date);

      if (panel) panel.open = false;
    });

    container.querySelector("#p360-external-form")?.addEventListener("submit", async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const submit = form.querySelector('button[type="submit"]');

      const date = form.querySelector("#p360-external-date")?.value;
      const playerId = form.querySelector("#p360-external-player")?.value;
      const title = form.querySelector("#p360-external-title")?.value.trim();

      if (!date || !playerId || !title) {
        alert("⚠️ Indica fecha, jugador y actividad.");
        return;
      }

      submit.disabled = true;
      try {
        await this.service.createExternalDevelopment({
          teamSeasonId: this.teamSeasonId,
          playerId,
          activityDate: date,
          title,
          activityCode: form.querySelector("#p360-external-code")?.value.trim() || null,
          providerType: form.querySelector("#p360-external-provider-type")?.value || null,
          providerName: form.querySelector("#p360-external-provider")?.value.trim() || null,
          objective: form.querySelector("#p360-external-objective")?.value.trim() || null,
          durationMinutes: numberOrNull(form.querySelector("#p360-external-duration")?.value),
          intensity: numberOrNull(form.querySelector("#p360-external-intensity")?.value),
          rpe: numberOrNull(form.querySelector("#p360-external-rpe")?.value),
          sourceType: PLAYER360_SOURCE_TYPE.EXTERNAL_COACH,
          notes: form.querySelector("#p360-external-notes")?.value.trim() || null,
          provenance: { entered_from: "IQBASKET_PLAYER360_UI" }
        });
        this.activeTab = "external";
        await this.render(this.containerId, this.teamId);
      } catch (error) {
        console.error("[TrainingView] Error creando desarrollo externo:", error);
        alert(`❌ ${error.message || error}`);
        submit.disabled = false;
      }
    });
  }

  async render(containerId = "dashboard-content-area", teamId = null) {
    this._trainingImportPlanV77=null;
    this.containerId = containerId;
    this.teamId = teamId || DataStore.getActiveTeamId?.() || null;
    this.teamSeasonId = DataStore.getActiveTeamSeasonId?.(this.teamId) || null;

    const container = document.getElementById(containerId);
    if (!container) return;

    if (!this.teamSeasonId) {
      container.innerHTML = `
        <section class="p360-training-view">
          <div class="p360-error">
            No se ha podido resolver un equipo-temporada activo. Selecciona una temporada antes de abrir Player 360 Training.
          </div>
        </section>
      `;
      return;
    }

    if (!this._can(Permission.VIEW_TRAINING)) {
      container.innerHTML = `
        <section class="p360-training-view">
          <div class="p360-error">Tu perfil no tiene permiso para consultar entrenamientos de este equipo-temporada.</div>
        </section>
      `;
      return;
    }

    await this._load();
    this._ensureTrainingPlayerSelection(this._defaultDate());

    const seasonName = DataStore.getActiveSeasonDisplayName?.(this.teamId)
      || this._seasonContext()?.name
      || "Temporada activa";
    const teamName = DataStore.getTeamById?.(this.teamId)?.name || "Equipo";

    container.innerHTML = `
      <section class="p360-training-view">
        ${this._renderStyles()}

        <header class="p360-hero">
          <div>
            <h1>${escapeHtml(this.t("training.ui.heroTitle", "Player 360 · Entrenamientos"))}</h1>
            <p>${escapeHtml(this.t("training.ui.heroSubtitle", "Planifica, confirma la asistencia real y revisa el progreso."))}</p>
          </div>
          <span class="p360-context-pill">
            ${escapeHtml(teamName)} · ${escapeHtml(seasonName)}
          </span>
        </header>

        ${this.lastError ? `
          <div class="p360-error">
            No se ha podido cargar Player 360 Training: ${escapeHtml(this.lastError.message || this.lastError)}
          </div>
        ` : ""}

        ${!this.capabilities?.training_core ? `
          <div class="p360-readonly">
            El backend Training Core no está disponible en este entorno. No se permiten escrituras.
          </div>
        ` : ""}

        <div class="p360-tabs" role="tablist" aria-label="Player 360 Training">
          <button
            type="button"
            class="p360-tab"
            data-p360-tab="training"
            role="tab"
            aria-selected="${this.activeTab !== "external"}"
          >
            🏀 ${escapeHtml(this.t("training.ui.tabTraining", "Entrenamientos"))}
          </button>

          ${this._can(Permission.VIEW_EXTERNAL_DEVELOPMENT) ? `
            <button
              type="button"
              class="p360-tab"
              data-p360-tab="external"
              role="tab"
              aria-selected="${this.activeTab === "external"}"
            >
              ⚡ ${escapeHtml(this.t("training.ui.tabExternal", "Desarrollo externo"))}
            </button>
          ` : ""}
        </div>

        ${this._renderTrainingPanel()}
        ${this._can(Permission.VIEW_EXTERNAL_DEVELOPMENT)
          ? this._renderExternalPanel()
          : ""}
      </section>
    `;

    this._applyTab(container);
    await this._bindEvents(container);
    this._bindTrainingHistory(container);
    await this._refreshTrainingPlayerOptions(container, this._defaultDate(), {
      query: this.trainingPlayerQuery,
      page: this.trainingPlayerPage
    });
  }
}

export default TrainingView;
