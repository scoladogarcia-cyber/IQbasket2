/** Read-only report comparator. Existing player permissions and database RLS remain the boundary. */
import { ReportType } from "../../security/ReportAccessPolicy.js";
import { loadAuthorizedPlayerSeasonStats } from "./PlayerSeasonReadService.js";
import { buildPlayerReportIntelligence } from "../../domain/stats/PlayerReportIntelligence.js";
const id = value=>String(value??"");

/**
 * Read peers only if the existing policy authorizes every queried player.
 * A family/player without access to colleagues never receives their raw data.
 * Lack of permission/data leaves the comparator unavailable, not fabricated.
 */
export async function loadPlayerReportIntelligence({supabase,policy,context,players,games,authorizedPlayers=[],stats,requireExport=false,peerAggregatesByPlayer=new Map()}) {
  const permit=player=>policy[requireExport?"canExport":"canView"](ReportType.PLAYER_STATS,{
    ...context,playerId:player.id,playerTeamId:player.team_id||player.teamId||context.teamId
  });
  if(!players.every(permit)) throw Error("El jugador no está autorizado.");
  const targets=new Set(players.map(p=>id(p.id)));
  const peers=[...new Map(authorizedPlayers.filter(permit).map(p=>[id(p.id),p])).values()];
  const missing=peers.filter(p=>!targets.has(id(p.id)));
  let peerRows=[];
  try {
    if(missing.length) peerRows=await loadAuthorizedPlayerSeasonStats({supabase,policy,context,players:missing,games});
  } catch {
    // A denied/unavailable peer query may not block the target's own report.
    peerRows=[];
  }
  if(!players.every(permit)) throw Error("Han cambiado tus permisos de informe individual.");
  const allowed=new Set(peers.filter(permit).map(p=>id(p.id)));
  const rows=[...stats,...peerRows].filter(r=>targets.has(id(r.player_id??r.playerId))||allowed.has(id(r.player_id??r.playerId)));
  return new Map(players.map(player=>[id(player.id),buildPlayerReportIntelligence({
    player,games,stats:rows,peerIds:[...allowed],peerAggregates:peerAggregatesByPlayer.get(id(player.id))||[]
  })]));
}
