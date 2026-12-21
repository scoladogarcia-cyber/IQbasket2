/**
 * @fileoverview Desglose individual de tiros y acta para informes de jugador.
 * @description Función pura: únicamente filas de un jugador y partidos autorizados
 * de la temporada recibida. Nunca sustituye información ausente por cifras ficticias.
 */
import { getPlayerValuation } from "../PlayerValuationPreference.js";
import { valuation } from "../../domain/commercial/PackageDashboardMetrics.js";
import { canonicalPlayerRow, formatMetric } from "../../domain/stats/GameReportMetrics.js";

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
const numberOrNull = value => value === null || value === undefined || value === "" || !Number.isFinite(Number(value))
  ? null : Number(value);
const numeric = v=>Number.isFinite(v);
const sumObserved = values=>values.every(numeric)?values.reduce((a,b)=>a+b,0):null;
const percentage = (made, attempted) => numeric(made) && numeric(attempted) && attempted > 0 ? formatMetric(made * 100 / attempted, "%") : "N/D";
const ratio = (numerator, denominator) => numeric(numerator) && numeric(denominator) && denominator > 0 ? formatMetric(numerator / denominator, "", 1) : "N/D";
const attempts = (made, attempted) => `${made??"N/D"}/${attempted??"N/D"}`;
const cell = value => `<td style="padding:5px 6px;border-bottom:1px solid #e2e8f0;text-align:center">${escapeHtml(value??"N/D")}</td>`;
const table = (title, headings, rows) => `<div style="margin:14px 0;break-inside:auto"><h3 style="font-size:13px;margin:0 0 6px">${escapeHtml(title)}</h3><div style="overflow-x:auto"><table class="iq-player-boxscore" style="width:100%;border-collapse:collapse;font-size:10px"><thead><tr>${headings.map(label => `<th scope="col" style="padding:5px;background:#eaf0fa;text-align:center">${escapeHtml(label)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div></div>`;
const rowHtml = (label, values, isTotal = false) => `<tr${isTotal ? ' style="font-weight:800;background:#f1f5f9"' : ""}><th scope="row" style="padding:5px;text-align:left;border-bottom:1px solid #e2e8f0">${escapeHtml(label)}</th>${values.map(cell).join("")}</tr>`;

/**
 * @param {{player:object,games:object[],stats:object[]}} payload
 * @returns {string} HTML seguro para pantalla y exportación PDF.
 */
export function renderPlayerCompleteBoxScore({ player, games = [], stats = [] } = {}) {
  if (!player?.id || !Array.isArray(games) || !Array.isArray(stats)) throw new Error("Informe de jugador: contexto inválido.");
  const allowed = new Map(games.filter(game => game?.id).map(game => [String(game.id), game]));
  const byGame = new Map();
  for (const stat of stats) {
    if (String(stat.player_id ?? stat.playerId ?? "") !== String(player.id)) continue;
    const id = String(stat.game_id ?? stat.gameId ?? "");
    if (!allowed.has(id)) continue;
    if (byGame.has(id)) throw new Error("Acta individual duplicada: se ha cancelado el informe para evitar totales incorrectos.");
    byGame.set(id, stat);
  }
  const played = games.filter(game => byGame.has(String(game.id))).map(game => {
    const source = byGame.get(String(game.id));
    const m = canonicalPlayerRow(source);
    // canonicalPlayerRow is also used by legacy dashboards, which zero-fill.
    // Preserve missing evidence in the individual report before computing ratios.
    const fields={minutes:["minutes","minutesPlayed"],fg2m:["fg2_made","fg2Made"],fg2a:["fg2_attempted","fg2Attempted"],
      fg3m:["fg3_made","fg3Made"],fg3a:["fg3_attempted","fg3Attempted"],ftm:["ft_made","ftMade"],fta:["ft_attempted","ftAttempted"],
      offReb:["off_reb","offReb","rebounds_offensive"],defReb:["def_reb","defReb","rebounds_defensive"],
      assists:["assists","ast"],steals:["steals","stl"],blocks:["blocks_made","blocksMade","blocks"],turnovers:["turnovers","tov"],
      foulsCommitted:["fouls_committed","foulsCommitted"],foulsDrawn:["fouls_drawn","fouls_received","foulsDrawn"]};
    for(const [key,aliases] of Object.entries(fields)) m[key]=numberOrNull(aliases.map(k=>source[k]).find(v=>v!==null&&v!==undefined&&v!==""));
    m.rebounds=sumObserved([m.offReb,m.defReb]);m.fga=sumObserved([m.fg2a,m.fg3a]);
    const two=sumObserved([m.fg2m,m.fg3m]);
    m.shootingPoints=[m.fg2m,m.fg3m,m.ftm].every(numeric)?2*m.fg2m+3*m.fg3m+m.ftm:null;
    const points=numberOrNull(source.points);
    m.efg=two!==null&&m.fga>0?(m.fg2m+1.5*m.fg3m)*100/m.fga:null;
    m.ts=points!==null&&m.fga!==null&&m.fta!==null&&m.fga+.44*m.fta>0?100*points/(2*(m.fga+.44*m.fta)):null;
    m.astTo=m.assists!==null&&m.turnovers>0?m.assists/m.turnovers:null;
    m.pir=valuation(source,"pir");m.efficiency=valuation(source,"efficiency");
    return { game, source, m, points };
  });
  if (!played.length) return `<section class="iq-player-detail" style="padding:12px;border:1px solid #cbd5e1;border-radius:9px"><h3>Acta individual y tiros de campo</h3><p>No existen estadísticas individuales registradas en los partidos autorizados seleccionados. No se muestran ceros inventados.</p></section>`;

  const sum = key => sumObserved(played.map(row=>row.m[key]));
  const totalPoints = sumObserved(played.map(row=>row.points));
  const total = Object.fromEntries(["minutes", "fg2m", "fg2a", "fg3m", "fg3a", "ftm", "fta", "offReb", "defReb", "assists", "steals", "blocks", "turnovers", "foulsCommitted", "foulsDrawn", getPlayerValuation().field].map(key => [key, sum(key)]));
  // Received blocks are distinct from made blocks; unknown historical values
  // stay N/D rather than being converted to zero.
  const receivedBlocks = row => numberOrNull(row.source.blocks_received ?? row.source.blocksReceived);
  const totalReceivedBlocks = played.every(row => receivedBlocks(row) !== null)
    ? played.reduce((sum, row) => sum + receivedBlocks(row), 0) : "N/D";
  const scopeLabel = games.length === 1 ? "PARTIDO" : "SELECCIÓN";
  const fgMade = sumObserved([total.fg2m,total.fg3m]);
  const fgAttempted = sumObserved([total.fg2a,total.fg3a]);
  const gamesCount = played.filter(row => numberOrNull(row.source.minutes) > 0).length;
  const hasUnknownMinutes = played.some(row=>numberOrNull(row.source.minutes)===null);
  const minutes = hasUnknownMinutes ? "N/D" : total.minutes;
  const label = row => `${row.game.date || "Sin fecha"} · ${row.game.opponent || "Rival"}`;
  const shooting = played.map(row => {
    const m = row.m;
    return rowHtml(label(row), [numberOrNull(row.source.minutes) ?? "N/D", row.points, attempts(m.fg2m,m.fg2a),percentage(m.fg2m,m.fg2a),attempts(m.fg3m,m.fg3a),percentage(m.fg3m,m.fg3a),attempts(sumObserved([m.fg2m,m.fg3m]),m.fga),percentage(sumObserved([m.fg2m,m.fg3m]),m.fga),attempts(m.ftm,m.fta),percentage(m.ftm,m.fta)]);
  }).join("") + rowHtml("TOTAL", [minutes,totalPoints,attempts(total.fg2m,total.fg2a),percentage(total.fg2m,total.fg2a),attempts(total.fg3m,total.fg3a),percentage(total.fg3m,total.fg3a),attempts(fgMade,fgAttempted),percentage(fgMade,fgAttempted),attempts(total.ftm,total.fta),percentage(total.ftm,total.fta)], true);
  const rebounding = played.map(row => {
    const m = row.m;
    return rowHtml(label(row), [m.offReb,m.defReb,m.rebounds,m.assists,m.steals,m.blocks,receivedBlocks(row) ?? "N/D",m.turnovers,m.foulsCommitted,m.foulsDrawn,m[getPlayerValuation().field]]);
  }).join("") + rowHtml("TOTAL", [total.offReb,total.defReb,sumObserved([total.offReb,total.defReb]),total.assists,total.steals,total.blocks,totalReceivedBlocks,total.turnovers,total.foulsCommitted,total.foulsDrawn,total[getPlayerValuation().field]], true);
  const efficiency = played.map(row => {
    const m = row.m;
    return rowHtml(label(row), [formatMetric(m.efg,"%"),formatMetric(m.ts,"%"),formatMetric(m.astTo),numberOrNull(row.source.plus_minus ?? row.source.plusMinus) ?? "N/D"]);
  }).join("") + rowHtml(scopeLabel, [percentage(fgMade!==null?total.fg2m+1.5*total.fg3m:null,fgAttempted),percentage(totalPoints,fgAttempted!==null&&total.fta!==null?2*(fgAttempted+0.44*total.fta):null),ratio(total.assists,total.turnovers),"No aditivo"],true);
  const warnings = played.filter(row => row.points!==null&&row.m.shootingPoints!==null&&row.points !== row.m.shootingPoints).map(row => `<p style="color:#9a3412">Revisar ${escapeHtml(label(row))}: puntos guardados (${row.points}) y puntos derivados de tiros (${row.m.shootingPoints}) no coinciden.</p>`).join("");
  return `<section class="iq-player-detail" style="margin:12px 0;padding:12px;border:1px solid #cbd5e1;border-radius:9px;break-inside:auto">
    <h2 style="font-size:16px;margin:0 0 8px">Acta individual completa · tiros de campo y estadísticas</h2>
    <p style="font-size:11px;color:#334155">${played.length} actas registradas; ${gamesCount} partidos con minutos. Totales: ${totalPoints??"N/D"} puntos, ${minutes??"N/D"} minutos, ${formatMetric(gamesCount && totalPoints!==null ? totalPoints/gamesCount : null)} puntos/PJ. Solo se incluyen los partidos seleccionados.</p>
    ${table("Tiros: 2 puntos, triples, tiros de campo y libres",["Partido","MIN","PTS","T2 C/I","T2%","T3 C/I","T3%","TC C/I","TC%","TL C/I","TL%"],shooting)}
    ${table("Rebotes y acciones individuales",["Partido","RO","RD","REB","AST","ROB","TAP R.","TAP REC.","PER","FC","FR",getPlayerValuation().label],rebounding)}
    ${table("Eficiencia y diferencial",["Partido","eFG%","TS%","AST/PER","+/−"],efficiency)}
    ${warnings}
    <p style="font-size:10px;color:#475569">C/I = convertidos/intentados; TC = tiros de campo (T2 + T3); RO/RD = rebotes ofensivos/defensivos; VAL = valoración FIBA; eFG% pondera el triple; TS% considera también tiros libres; N/D = sin denominador o dato no registrado. TAP R./REC. = tapones realizados/recibidos. Porcentajes de la selección calculados sobre el total de aciertos e intentos, no promediando porcentajes. El diferencial +/− no se suma.</p>
  </section>`;
}
