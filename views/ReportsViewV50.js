/**
 * @fileoverview Informes V50: exportación completa de temporada y ficha individual.
 * @description Mantiene V49, dossier y RBAC. Los informes de jugador leen actas
 * actuales y añaden T2/T3/TC/TL, rebotes, acciones y porcentajes al PDF.
 */
import ReportsView from "./ReportsView.js";
import { DataStore } from "../services/DataStore.js";
import { showPreparedReport } from "./reports/PreparedReportPreview.js";
import { reportReadDeadline } from "../services/reports/ReportReadDeadline.js";
import { ReportType } from "../security/ReportAccessPolicy.js";
import { Permission } from "../security/permissions.js";
import { supabase as reportSupabase } from "../config/database.config.js";
import { loadAuthorizedFinalGameReport } from "../services/games/GameFinalReportReadService.js";
import { loadCompleteSeasonReports, buildCompleteSeasonReport } from "../services/reports/CompleteSeasonReportService.js";
import { loadAuthorizedPlayerSeasonStats, replaceScopedPlayerStatsInMemory } from "../services/reports/PlayerSeasonReadService.js";
import { renderPlayerCompleteBoxScore } from "./reports/PlayerCompleteBoxScore.js";
import { loadPrivatePeerBenchmark } from "../services/commercial/PrivatePeerBenchmarkService.js";
import { loadPlayerReportIntelligence } from "../services/reports/PlayerReportIntelligenceService.js";
import { renderPlayerReportIntelligence } from "./reports/PlayerReportIntelligence.js";
import { filterReportGamesByDateV78 } from "../services/reports/ReportDateRangeV78.js";
import { selectPlayerReportGames, playerReportSelectionKey } from "../services/reports/PlayerReportMatchScope.js";

const gameScope = (game, context) => ({
  ...context,
  teamId: game.team_id || game.teamId || context.teamId,
  teamSeasonId: game.team_season_id || game.teamSeasonId || context.teamSeasonId,
  gameId: game.id
});
const scoutingFormat = value => value === "scouting" || value === "scouting-detailed";
const normalizeId = value => String(value ?? "");
const safeTitle = value => String(value ?? "").replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 90);
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
const sameScope = (a, b) => normalizeId(a.teamId) === normalizeId(b.teamId)
  && normalizeId(a.teamSeasonId) === normalizeId(b.teamSeasonId);

export class ReportsViewV50 extends ReportsView {
  constructor(authController = null) {
    super(authController);
    this._completeSeasonExportRunning = false;
    this._playerPdfRunning = false;
    this._playerReadToken = 0;
    this._playerReportReady = false;
    this._playerReportFormat = "complete";
    this._scoutingDates = {fromDate:"",toDate:""};
    this._playerReportIntelligence = new Map();
    this._playerReportRawStats = [];
    this._playerReportRawScope = null;
  }

  /** La vista puede filtrar sede, siempre dentro de la temporada activa. */
  _getFilteredGames() {
    const teamId = DataStore.getActiveTeamId?.();
    const activeSeasonGames = DataStore.getGamesForActiveSeason?.(teamId);
    if (!Array.isArray(activeSeasonGames)) return super._getFilteredGames();
    const games = activeSeasonGames.filter(game => {
      if (this.filters.venue === "all") return true;
      const venue = String(game.venue || "").toLowerCase();
      return this.filters.venue === "local"
        ? venue === "local" || venue === "home" || game.is_home === true
        : venue === "visitante" || venue === "away" || game.is_home === false;
    });
    return [...games].sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));
  }

  /**
   * El acta va PRIMERO: la ficha visual legacy ocupaba una pantalla entera y el
   * PDF desplazaba los tiros a páginas posteriores, haciendo parecer que faltan.
   * Se reutiliza exactamente el mismo HTML para pantalla y PDF, sin recálculos.
   */
  _renderSinglePlayerCard(player, games) {
    // The legacy season dossier also invokes this renderer: do not reuse the
    // individual view's data or comparator in a different report/scope.
    const current=this.reportMode==="player" && this._playerReportRawScope &&
      playerReportSelectionKey({players:[player],games})===playerReportSelectionKey({players:[player],games:this._playerReportRawScope.games}) && this._playerReportRawScope.players.some(p=>normalizeId(p.id)===normalizeId(player.id));
    const detail = renderPlayerCompleteBoxScore({
      player,
      games,
      stats: current ? this._playerReportRawStats : DataStore.getPlayerGameStats?.(player.id) || []
    });
    const name = [player.first_name ?? player.firstName, player.last_name ?? player.lastName]
      .filter(Boolean).join(" ") || player.name || "Jugador";
    // Se preserva el dorsal 0: player.jersey || '-' lo ocultaba en la ficha antigua.
    const label = `#${player.jersey ?? player.number ?? "–"} ${name}`;
    const original = super._renderSinglePlayerCard(player, games);
    const scopeLabel = games.length === 1 ? `${games[0].date || "Sin fecha"} · ${games[0].opponent || "Rival"}` : `${games.length} partidos seleccionados`;
    return `<section class="iq-player-report" style="margin-bottom:20px;break-inside:auto">
      <header style="background:#eff6ff;border:1px solid #bfdbfe;padding:12px 14px;border-radius:10px;margin-bottom:10px">
        <h2 style="font-size:18px;color:#172554;margin:0">${escapeHtml(label)}</h2>
        <p style="font-size:11px;margin:4px 0 0;color:#334155">${escapeHtml(scopeLabel)} · Tiros, estadísticas, gráficas y mapa de tiro de la selección.</p>
      </header>
      ${detail}
      ${current ? renderPlayerReportIntelligence(this._playerReportIntelligence.get(normalizeId(player.id))) : ""}
      <div class="iq-player-visuals" style="margin-top:14px;break-before:page;page-break-before:always">
        <h3 style="font-size:13px;color:#334155;margin-bottom:8px">Gráficas complementarias · ${escapeHtml(label)}</h3>
        ${current&&this._playerEventsUnavailable?'<p role="status">Mapa de tiro no disponible: no se pudo completar su consulta. Las estadísticas verificadas siguen disponibles.</p>':""}
        ${original}
      </div>
    </section>`;
  }

  /** Selección exacta del jugador y de los partidos de la temporada filtrada. */
  _playerSelection(context) {
    const authorized = this._authorizedPlayers();
    const players = this.selectedPlayerId === "all"
      ? authorized
      : authorized.filter(player => normalizeId(player.id) === normalizeId(this.selectedPlayerId));
    if (!players.length) throw new Error("No hay jugadores autorizados en esta selección.");
    let games = selectPlayerReportGames(this._getFilteredGames(), this.selectedGameId);
    if (scoutingFormat(this._playerReportFormat)) {
      if(players.length!==1)throw Error("Selecciona un jugador para el informe profesional de scouting.");
      if(!this._scoutingPermission(context,players[0]))throw Error("No tienes permiso para consultar este informe de scouting.");
      games=filterReportGamesByDateV78(games,this._scoutingDates);
      if(games.some(g=>normalizeId(g.team_id??g.teamId)!==normalizeId(context.teamId)||normalizeId(g.team_season_id??g.teamSeasonId)!==normalizeId(context.teamSeasonId)))throw Error("Partido fuera del equipo y temporada autorizados.");
    }
    if (!games.length) throw new Error("No hay partidos de esta temporada con los filtros seleccionados.");
    if (!context.teamSeasonId) throw new Error("Selecciona una temporada válida para consultar las actas individuales.");
    return { players, games };
  }

  /** During legacy rendering, do not show cached season totals before the fresh read. */
  _renderPlayerReport() {
    return '<p role="status">Recuperando actas y tiros individuales actualizados…</p>';
  }

  /** Verify selection again before displaying or exporting asynchronous results. */
  _isCurrentPlayerSelection(selection, context) {
    if (this.reportMode !== "player" || !sameScope(context, this._reportContext())) return false;
    try {
      return playerReportSelectionKey(selection) === playerReportSelectionKey(this._playerSelection(this._reportContext()));
    } catch { return false; }
  }

  /** Lectura con RLS y RBAC; reemplaza SOLO las actas autorizadas en memoria. */
  async _loadPlayerSelection(context, selection) {
    const stats = await loadAuthorizedPlayerSeasonStats({
      supabase: reportSupabase,
      policy: this.reportAccessPolicy,
      context,
      players: selection.players,
      games: selection.games
    });
    return stats;
  }

  /** Benchmark only the same game scope; no peer identity is retained in the report. */
  async _loadReportIntelligence(context, selection, stats, requireExport = false) {
    const role=this.auth?.getAuthenticatedRole?.();
    const peerAggregatesByPlayer=new Map();
    const privateMode=["JUGADOR","FAMILIA_TUTOR"].includes(role);
    // Private mode never requests arbitrary date/rival subsets. Only one
    // explicitly selected match or the exact full-season selection is eligible.
    if(privateMode&&selection.players.length===1){
      const all=this._exportableGames(context);
      const full=selection.games.length===all.length&&selection.games.every(g=>all.some(a=>normalizeId(a.id)===normalizeId(g.id)));
      if(selection.games.length===1||full){
        const player=selection.players[0];
        try{peerAggregatesByPlayer.set(normalizeId(player.id),await loadPrivatePeerBenchmark(reportSupabase,{
          playerId:player.id,mode:role==="JUGADOR"?"PLAYERS":"FAMILIES",teamSeasonId:context.teamSeasonId,
          gameId:selection.games.length===1?selection.games[0].id:null
        }));}catch{/* preserve the own report without an unavailable cohort */}
      }
    }
    return loadPlayerReportIntelligence({
      supabase: reportSupabase, policy: this.reportAccessPolicy, context,
      players: selection.players, games: selection.games, stats,
      authorizedPlayers: privateMode?[]:this._authorizedPlayers(), requireExport, peerAggregatesByPlayer
    });
  }

  _scoutingPermission(context,player,requireExport=false){
    const scope={...context,playerId:player.id,playerTeamId:context.teamId};
    const method=requireExport?"canExport":"canView";
    return this.reportAccessPolicy[method](ReportType.PLAYER_STATS,scope)&&
      [Permission.GENERATE_REPORT,Permission.VIEW_PLAYER_STATS,...(requireExport?[Permission.EXPORT_REPORT]:[])].every(p=>this.auth?.canPreview?.(p,scope)===true);
  }

  /** A self-contained original scouting report; same authorized acta and
   * comparator for screen and PDF. History is optional and separately scoped. */
  async _renderScoutingSelection(context,selection,stats,intelligence,requireExport=false) {
    const [{buildScoutingReport},{renderScoutingReport},{loadScoutingHistory,safeScoutingPhoto,loadScoutingPlayerProfile}]=await Promise.all([
      import("../domain/stats/ScoutingReport.js"),
      import("./reports/ScoutingReportRenderer.js"),
      import("../services/reports/ScoutingReportService.js")
    ]);
    const player=selection.players[0],format=this._playerReportFormat;
    const allowed=()=>this._isCurrentPlayerSelection(selection,context)&&this._scoutingPermission(context,player,requireExport);
    const [history,profile]=await Promise.all([
      loadScoutingHistory({client:reportSupabase,policy:this.reportAccessPolicy,auth:this.auth,context,player,dataStore:DataStore,requireExport}),
      loadScoutingPlayerProfile(reportSupabase,player,allowed)
    ]);
    const analysis=intelligence.get(normalizeId(player.id));
    const verifiedAnalysis=profile.primary_position?analysis:analysis?{...analysis,position:null,roleFocus:null}:null;
    const team=DataStore.getTeamById?.(context.teamId);
    const report=buildScoutingReport({
      player:profile,games:selection.games,stats,intelligence:verifiedAnalysis,
      events:Array.isArray(this._playerEvents)?this._playerEvents:this._getGameShotEvents?.(null,player.id)??[],history,
      teamName:team?.name||"Equipo",category:team?.category||"",seasonName:DataStore.getActiveSeasonDisplayName?.(context.teamId)||"Temporada",
      photo:safeScoutingPhoto(profile,reportSupabase)
    });
    if(format!==this._playerReportFormat)throw Error("El formato ha cambiado durante la consulta.");
    return {html:renderScoutingReport(report,{detailed:format==="scouting-detailed"}),stillAllowed:()=>allowed()&&(!history||history.stillAllowed())};
  }

  /** No dibujar un informe aparentemente vacío cuando falla la consulta. */
  async _refreshPlayerMode(container) {
    const content = container.querySelector("#report-view-content-area");
    if (!content) return;
    const token = ++this._playerReadToken;
    const context = this._reportContext();
    const selected = normalizeId(this.selectedPlayerId);
    const format=this._playerReportFormat;
    this._playerReportReady = false;
    this._playerReportIntelligence = new Map();
    this._playerReportRawScope = null;
    content.textContent = "Recuperando actas y tiros individuales actualizados…";
    try {
      const selection = this._playerSelection(context);
      const stats = await reportReadDeadline(()=>this._loadPlayerSelection(context, selection),30000);
      const intelligence = await reportReadDeadline(()=>this._loadReportIntelligence(context, selection, stats),30000);
      const scoutingResult=scoutingFormat(format)?await this._renderScoutingSelection(context,selection,stats,intelligence):null;
      const scoutingHtml=scoutingResult?.html??null;
      if (format!==this._playerReportFormat||token !== this._playerReadToken || normalizeId(this.selectedPlayerId) !== selected
        || !this._isCurrentPlayerSelection(selection, context)) return;
      const stillAllowed = selection.players.every(player => this.reportAccessPolicy.canView(ReportType.PLAYER_STATS, {
        ...context, playerId: player.id, playerTeamId: player.team_id || player.teamId || context.teamId
      }));
      if (!stillAllowed||(scoutingResult&&!scoutingResult.stillAllowed())) throw new Error("Tus permisos han cambiado durante la consulta.");
      replaceScopedPlayerStatsInMemory(DataStore, { ...selection, stats });
      this._playerReportIntelligence = intelligence;
      this._playerReportRawStats = stats;
      this._playerReportRawScope = selection;
      content.innerHTML = scoutingHtml??super._renderPlayerReport(selection.players, selection.games);
      this._playerReportReady = true;
      const button = container.querySelector("#btn-export-complete-players");
      if (button) button.disabled = !this._canExportPlayers(context, selection.players) || this._playerPdfRunning;
    } catch (error) {
      console.warn("[ReportsViewV50] Lectura individual cancelada:", error);
      if (token === this._playerReadToken && this.reportMode === "player") {
        ++this._playerReadToken;
        content.textContent = `No se ha podido recuperar el informe individual actualizado. ${error.message || "Reintenta la lectura."} No se ha modificado ningún dato.`;
      }
    }
  }

  _canExportPlayers(context, players) {
    return players.length > 0 && players.every(player => (!scoutingFormat(this._playerReportFormat)||this._scoutingPermission(context,player,true))&&this.reportAccessPolicy.canExport(ReportType.PLAYER_STATS, {
      ...context, playerId: player.id, playerTeamId: player.team_id || player.teamId || context.teamId
    }));
  }

  /** Exportación específica sin cifras prefijadas del antiguo PDF personalizado. */
  async _exportCompletePlayers(button) {
    if (this._playerPdfRunning || !this._playerReportReady) return;
    const context = this._reportContext();
    let selection;
    try { selection = this._playerSelection(context); }
    catch (error) { button.title = error.message; return; }
    if (!this._canExportPlayers(context, selection.players)) return;
    this._playerPdfRunning = true;
    button.disabled = true;
    const initialText = button.textContent;
    button.parentElement?.querySelector("[data-individual-export-status]")?.remove();
    const status = document.createElement("p");status.dataset.individualExportStatus="";status.setAttribute("role","status");button.after(status);
    button.textContent="Preparando informe…";
    status.textContent="Recuperando estadísticas individuales actualizadas…";
    try {
      const selected = normalizeId(this.selectedPlayerId);
      const format=this._playerReportFormat;
      const stats = await reportReadDeadline(()=>this._loadPlayerSelection(context, selection),30000);
      const intelligence = await reportReadDeadline(()=>this._loadReportIntelligence(context, selection, stats, true),30000);
      const scoutingResult=scoutingFormat(format)?await this._renderScoutingSelection(context,selection,stats,intelligence,true):null;
      const scoutingHtml=scoutingResult?.html??null;
      if ((scoutingResult&&!scoutingResult.stillAllowed())||format!==this._playerReportFormat||!this._isCurrentPlayerSelection(selection, context)
        || normalizeId(this.selectedPlayerId) !== selected
        || !this._canExportPlayers(this._reportContext(), selection.players)) {
        throw new Error("El jugador, la temporada o los permisos han cambiado durante la exportación.");
      }
      replaceScopedPlayerStatsInMemory(DataStore, { ...selection, stats });
      this._playerReportIntelligence = intelligence;
      this._playerReportRawStats = stats;
      this._playerReportRawScope = selection;
      const report = scoutingHtml??selection.players.map((player, i) => `<section style="${i ? "break-before:page;page-break-before:always;" : ""}break-inside:auto">
        ${this._playerReportFormat === "short" ? `<h2>${escapeHtml(`#${player.jersey ?? player.number ?? "–"} ${[player.first_name ?? player.firstName, player.last_name ?? player.lastName].filter(Boolean).join(" ") || player.name || "Jugador"}`)}</h2>${renderPlayerCompleteBoxScore({player,games:selection.games,stats})}${renderPlayerReportIntelligence(intelligence.get(normalizeId(player.id)))}` : this._renderSinglePlayerCard(player, selection.games)}
      </section>`).join("");
      const team = DataStore.getTeamById?.(context.teamId);
      const season = DataStore.getActiveSeasonDisplayName?.(context.teamId) || "Temporada";
      const scopeLabel = selection.games.length === 1 ? `${selection.games[0].date || "Sin fecha"} · ${selection.games[0].opponent || "Rival"}` : `${selection.games.length} partidos seleccionados`;
      const name = selection.players.length === 1 ? selection.players[0].first_name || selection.players[0].name || "Jugador" : "Plantilla";
      const html = scoutingHtml??`<style>@media print{@page{size:A4 landscape;margin:9mm}.iq-player-boxscore{font-size:8px!important}.iq-player-boxscore td,.iq-player-boxscore th{padding:2px 3px!important}.iq-player-detail{break-inside:auto!important}}</style>
        <header style="padding:12px;border-bottom:2px solid #1e3a8a;margin-bottom:14px"><h1>Informe individual completo · ${selection.players.length === 1 ? "Jugador" : "Plantilla"}</h1><p>${String(team?.name || "Equipo").replace(/[&<>"']/g, "")} · ${String(season).replace(/[&<>"']/g, "")} · ${escapeHtml(scopeLabel)}</p></header>${report}`;
      const decision = this.reportAccessPolicy.authorizeExport(ReportType.PLAYER_STATS, {
        ...context,
        playerId: selection.players[0].id,
        playerTeamId: selection.players[0].team_id || selection.players[0].teamId || context.teamId
      });
      if(!decision.allowed) throw Error("No tienes permiso de exportación.");
      showPreparedReport({title:`IQBasket_${scoutingFormat(format)?"Scouting":"Jugador"}_${safeTitle(name)}_${safeTitle(selection.games.length === 1 ? scopeLabel : season)}`,html,host:button,
        authorize:()=> (!scoutingResult||scoutingResult.stillAllowed())&&format===this._playerReportFormat&&this._isCurrentPlayerSelection(selection,context)&&this._canExportPlayers(this._reportContext(),selection.players)
          ?this.reportAccessPolicy.authorizeExport(ReportType.PLAYER_STATS,{...this._reportContext(),playerId:selection.players[0].id,playerTeamId:selection.players[0].team_id||selection.players[0].teamId||context.teamId}):null});
      status.textContent="Informe completo. Revisa la vista previa y pulsa Imprimir / Guardar PDF.";
    } catch (error) {
      console.warn("[ReportsViewV50] Exportación individual cancelada:", error);
      status.textContent = `No se ha generado un PDF incompleto. ${error.message || "Vuelve a intentarlo."}`;
    } finally {
      this._playerPdfRunning = false;
      if (button.isConnected) {button.textContent=initialText;button.disabled = !this._playerReportReady || !this._canExportPlayers(this._reportContext(), this._authorizedPlayers().filter(player => this.selectedPlayerId === "all" || normalizeId(player.id) === normalizeId(this.selectedPlayerId)));}
    }
  }

  /**
   * Exportación COMPLETA: no se aplican los filtros de sede ni de partido de la
   * pantalla. Solo temporada activa, partidos legibles y permiso por recurso.
   */
  _exportableGames(context) {
    const seasonGames = DataStore.getGamesForActiveSeason?.(context.teamId) || [];
    const allowed = this.reportAccessPolicy.filterGames(seasonGames, context);
    return allowed
      .filter(game => this.reportAccessPolicy.canExport(ReportType.GAME_STATS, gameScope(game, context)))
      .sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));
  }

  /** El informe se prepara en primer plano antes de abrir cualquier ventana. */
  async _exportCompleteSeason(button) {
    if (this._completeSeasonExportRunning) return;
    const context = this._reportContext();
    const authorization = this.reportAccessPolicy.authorizeExport(ReportType.SEASON_DOSSIER, context);
    const games = this._exportableGames(context);
    if (!authorization.allowed || !games.length) {
      button.disabled = true;
      button.title = "Sin permiso de exportación o sin partidos autorizados en esta temporada.";
      return;
    }
    this._completeSeasonExportRunning = true;
    button.disabled = true;
    const initialText = button.textContent;
    button.textContent = `Preparando ${games.length} informe(s)…`;
    const status=document.createElement("p");status.setAttribute("role","status");button.after(status);status.textContent="Consultando actas autorizadas…";
    try {
      const reports = await reportReadDeadline(()=>loadCompleteSeasonReports({
        games,
        teamId: context.teamId,
        teamSeasonId: context.teamSeasonId,
        loadReport: gameId => loadAuthorizedFinalGameReport({
          supabase: this.auth?.supabase,
          dataStore: DataStore,
          auth: this.auth,
          gameId
        })
      }),60000);
      // Revocar una sesión, cambiar de equipo/temporada o perder permisos durante
      // la lectura debe cancelar el documento antes de sacarlo del navegador.
      const current = this._reportContext();
      if (normalizeId(current.teamId) !== normalizeId(context.teamId)
        || normalizeId(current.teamSeasonId) !== normalizeId(context.teamSeasonId)
        || !this.reportAccessPolicy.canExport(ReportType.SEASON_DOSSIER, current)
        || !reports.every(({ game }) => this.reportAccessPolicy.canExport(ReportType.GAME_STATS, gameScope(game, current)))) {
        throw new Error("El ámbito o los permisos han cambiado durante la exportación.");
      }
      const teamName = DataStore.getTeamById?.(context.teamId)?.name || "Nuestro equipo";
      const seasonName = DataStore.getActiveSeasonDisplayName?.(context.teamId) || "Temporada seleccionada";
      const html = buildCompleteSeasonReport({ reports, teamName, seasonName });
      const freshAuthorization = this.reportAccessPolicy.authorizeExport(ReportType.SEASON_DOSSIER, current);
      if(!freshAuthorization.allowed) throw Error("No tienes permiso de exportación.");
      showPreparedReport({title:`IQBasket_Completo_${seasonName}`,html,host:button,authorize:()=>{
        const scope=this._reportContext();
        return sameScope(scope,context)&&reports.every(({game})=>this.reportAccessPolicy.canExport(ReportType.GAME_STATS,gameScope(game,scope)))
          ?this.reportAccessPolicy.authorizeExport(ReportType.SEASON_DOSSIER,scope):null;
      }});
      status.textContent="Informe de temporada preparado.";
    } catch (error) {
      console.warn("[ReportsViewV50] Exportación completa cancelada:", error);
      status.textContent=`No se ha generado ningún informe parcial. ${error?.message || "Vuelve a intentarlo."}`;
      button.title = "Se ha cancelado la exportación; vuelve a intentarlo.";
    } finally {
      this._completeSeasonExportRunning = false;
      if (button.isConnected) {
        button.textContent = initialText;
        const current = this._reportContext();
        button.disabled = !this.reportAccessPolicy.canExport(ReportType.SEASON_DOSSIER, current)
          || this._exportableGames(current).length === 0;
      }
    }
  }

  /** Botones específicos junto al selector; en Jugador se oculta el PDF obsoleto. */
  async render(containerId = "dashboard-content-area") {
    // Invalida las lecturas asíncronas de jugador al cambiar de pantalla.
    ++this._playerReadToken;
    await super.render(containerId);
    const container = document.getElementById(containerId) || document.getElementById("main-content") || document.querySelector(".app-main-content") || document.body;
    if (this.reportMode === "player") {
      const toolbar = container?.querySelector("#filter-venue")?.parentElement;
      const legacy = toolbar?.querySelector("#btn-open-dossier-modal");
      if (legacy) legacy.style.display = "none";
      if (toolbar) {
        // Reuse the same match ID when switching from the team match report.
        // No silent fallback if a venue/season filter excludes that match.
        const matchLabel = document.createElement("label");
        matchLabel.textContent = "Partido del informe individual: ";
        matchLabel.style.cssText = "display:flex;gap:8px;align-items:center;font-size:12px;flex-wrap:wrap";
        const match = document.createElement("select");
        match.id = "select-player-game";
        match.setAttribute("aria-label", "Partido del informe individual");
        match.style.cssText = "min-height:44px;max-width:100%;border:1px solid #cbd5e1;border-radius:9px;padding:8px";
        const options = this._getFilteredGames();
        for (const [value, label] of [["all", "Todos los partidos (temporada)"], ...options.map(g => [normalizeId(g.id), `${g.date || "Sin fecha"} · ${g.opponent || "Rival"}`])]) {
          const option = document.createElement("option");
          option.value = value; option.textContent = label; match.append(option);
        }
        if (this.selectedGameId !== "all" && !options.some(g => normalizeId(g.id) === normalizeId(this.selectedGameId))) {
          const unavailable = document.createElement("option");
          unavailable.value = normalizeId(this.selectedGameId);
          unavailable.textContent = "Partido no disponible con estos filtros";
          match.append(unavailable);
        }
        match.value = normalizeId(this.selectedGameId);
        match.addEventListener("change", () => { this.selectedGameId = match.value; void this.render(containerId); });
        matchLabel.append(match); toolbar.append(matchLabel);
        const formatLabel=document.createElement("label");
        formatLabel.textContent="Extensión del informe individual: ";
        formatLabel.style.cssText="display:flex;gap:8px;align-items:center;font-size:12px;flex-wrap:wrap";
        const format=document.createElement("select");
        format.id="iq-player-report-format";
        format.setAttribute("aria-label","Extensión del informe de jugadores");
        format.style.cssText="min-height:44px;border:1px solid #cbd5e1;border-radius:9px;padding:8px";
        for(const [value,text] of [["complete","Completo · gráficos, mapa y estadísticas"],["short","Breve · actas y estadísticas esenciales"],["scouting","Scouting profesional · ejecutivo"],["scouting-detailed","Scouting profesional · ampliado"]]){
          const option=document.createElement("option");option.value=value;option.textContent=text;format.append(option);
        }
        format.value=this._playerReportFormat;
        format.addEventListener("change",()=>{
          const wasScouting=scoutingFormat(this._playerReportFormat);
          this._playerReportFormat=format.value;
          // The selected player remains explicit in the visible selector.
          if(scoutingFormat(format.value)&&this.selectedPlayerId==="all"){
            const p=this._authorizedPlayers()[0];if(p)this.selectedPlayerId=normalizeId(p.id);
          }
          if(wasScouting||scoutingFormat(format.value))void this.render(containerId);
        });
        formatLabel.append(format);toolbar.append(formatLabel);
        if(scoutingFormat(this._playerReportFormat)){
          const dates=document.createElement("form");
          dates.style.cssText="display:flex;flex-wrap:wrap;gap:6px;align-items:end;max-width:100%";
          dates.setAttribute("aria-label","Periodo personalizado de scouting");
          for(const [key,label] of [["fromDate","Desde"],["toDate","Hasta"]]){
            const l=document.createElement("label"),input=document.createElement("input");
            l.textContent=label;l.style.cssText="display:grid;gap:3px;font-size:12px";
            input.type="date";input.name=key;input.value=this._scoutingDates[key];input.style.cssText="max-width:100%;min-height:44px";
            l.append(input);dates.append(l);
          }
          const apply=document.createElement("button");apply.type="submit";apply.textContent="Aplicar periodo";apply.style.cssText="min-height:44px;cursor:pointer";
          dates.append(apply);dates.addEventListener("submit",e=>{e.preventDefault();this._scoutingDates={fromDate:dates.elements.fromDate.value,toDate:dates.elements.toDate.value};void this.render(containerId);});
          toolbar.append(dates);
        }
        const button = document.createElement("button");
        button.type = "button";
        button.id = "btn-export-complete-players";
        button.textContent = scoutingFormat(this._playerReportFormat) ? "Vista previa / PDF de scouting" : "📥 Exportar jugadores seleccionados (PDF)";
        button.style.cssText = "padding:10px 14px;border-radius:8px;border:1px solid #15803d;background:#15803d;color:#fff;font-size:12px;font-weight:800;min-height:44px;max-width:100%;white-space:normal;cursor:pointer";
        button.disabled = true;
        button.title = "Acta individual por partido, T2/T3/TC/TL, rebotes, acciones, porcentajes, radar y mapa de tiro. Imprimir → Guardar como PDF.";
        button.addEventListener("click", () => { void this._exportCompletePlayers(button); });
        toolbar.append(button);
      }
      await this._refreshPlayerMode(container);
      return;
    }
    if (this.reportMode !== "game" && this.reportMode !== "season_dossier") return;
    const toolbar = container?.querySelector("#filter-venue")?.parentElement;
    if (!toolbar || toolbar.querySelector("#btn-export-complete-season")) return;
    const context = this._reportContext();
    const games = this._exportableGames(context);
    const canExport = this.reportAccessPolicy.canExport(ReportType.SEASON_DOSSIER, context) && games.length > 0;
    const button = document.createElement("button");
    button.type = "button";
    button.id = "btn-export-complete-season";
    button.textContent = "📥 Exportar temporada completa · datos + mapas (PDF)";
    button.disabled = !canExport || this._completeSeasonExportRunning;
    button.title = canExport
      ? `${games.length} partido(s) autorizados: actas completas, comparativas, mapas y glosario final. Imprimir → Guardar como PDF.`
      : "No hay partidos autorizados para exportar o falta el permiso de exportación.";
    button.style.cssText = "padding:10px 14px;border-radius:8px;border:1px solid #0f766e;background:#0f766e;color:#fff;font-size:12px;font-weight:800;min-height:44px;max-width:100%;white-space:normal;cursor:pointer";
    if (!canExport) button.style.cssText += ";opacity:.55;cursor:not-allowed";
    button.addEventListener("click", () => { void this._exportCompleteSeason(button); });
    const oldExport = toolbar.querySelector("#btn-open-dossier-modal");
    if (oldExport) toolbar.insertBefore(button, oldExport);
    else toolbar.append(button);
    const help = document.createElement("span");
    help.textContent = "Completo: todos los partidos autorizados de la temporada, independientemente del filtro Local/Visitante. El PDF personalizado antiguo es una selección distinta.";
    help.style.cssText = "width:100%;font-size:11px;color:#475569";
    toolbar.append(help);
  }
}

export default ReportsViewV50;
