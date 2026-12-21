/** Server-verified comparison, fixed team-season or one own game.
 * No arbitrary roster, date slice, identifier list, or peer statistics returned. */
import {boundedReportQuery} from "../reports/ReportReadDeadline.js";
import {BENCHMARK_METRICS} from "../../domain/stats/BenchmarkEngine.js";
const codes=new Set(BENCHMARK_METRICS.map(m=>m.code));
export async function loadPrivatePeerBenchmark(client,{playerId,mode,teamSeasonId,gameId=null}){
 if(!playerId||!teamSeasonId||!["PLAYERS","FAMILIES"].includes(mode))throw Error("BENCHMARK_SCOPE_DENIED");
 const {data,error}=await boundedReportQuery(client.rpc("iq_v98_peer_benchmark",{p_player_id:playerId,p_mode:mode,p_team_season_id:teamSeasonId,p_game_id:gameId}));
 if(error||data?.allowed!==true||!Array.isArray(data.metrics))throw Error("BENCHMARK_UNAVAILABLE");
 const seen=new Set(),out=[];
 for(const metric of data.metrics){
  if(!codes.has(metric.code)||seen.has(metric.code)||!Number.isInteger(metric.n)||metric.n<5||![metric.mean,metric.median,metric.q25,metric.q75].every(Number.isFinite)||metric.q25>metric.median||metric.median>metric.q75)throw Error("BENCHMARK_INVALID_DATA");
  seen.add(metric.code);out.push({code:metric.code,n:metric.n,mean:metric.mean,median:metric.median,q25:metric.q25,q75:metric.q75});
 }
 return out;
}
