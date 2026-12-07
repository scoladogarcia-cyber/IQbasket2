/** Deterministic, scoped evidence; not generative AI. No network or storage.
 * Trend windows require six comparable, complete, chronological observations.
 * No rankings, mental-health inference, causal claims or invented facts.
 */
import {essentialDashboard,essentialIndividual,recentComparison} from "./EssentialDashboardV95.js";
const finite=v=>typeof v==="number"&&Number.isFinite(v);
export function guidePeriodV95(profile,data,{individual=false}={}){
 const model=individual?essentialIndividual(data):essentialDashboard(profile,data);
 const facts=[...model.facts],review=facts.filter(f=>["partialFact","unclosedFact","pendingFact"].includes(f.key));
 if(!individual&&!data?.partial&&profile==="TEAMS"&&data?.unclosed===0){
  const rows=(Array.isArray(data.results)?data.results:[]).map(r=>({...r,margin:finite(r.value)&&finite(r.other)?r.value-r.other:null}));
  const last=rows.slice(-6);
  if(last.length===6&&last.every((r,i)=>finite(r.margin)&&!r.unclosed&&/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&(!i||r.date>=last[i-1].date))){
   const mean=a=>a.reduce((s,r)=>s+r.margin,0)/a.length;
   facts.push({key:"teamTrend",values:[mean(last.slice(0,3)),mean(last.slice(3))]});
  }
 }
 if(!individual&&!data?.partial&&profile==="COACHES"){
  const c=recentComparison(data?.results,"value");
  if(c)facts.push({key:"trainingTrend",values:[c.earlier,c.recent]});
 }
 const action=({TEAMS:"teamAction",COACHES:"coachAction",PLAYERS:"playerAction",FAMILIES:"familyAction"})[profile]||"individualAction";
 return {facts,review,action:review.length?"checkData":action};
}
