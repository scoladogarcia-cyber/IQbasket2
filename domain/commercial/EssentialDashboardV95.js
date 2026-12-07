/** Essential interpretation of existing authorized projections, without new sport calculations.
 * Unknown, partial or unclosed evidence never becomes a positive/negative assessment.
 */
import {observed} from "./PackageDashboardMetrics.js";

const fact=(key,...values)=>({key,values});
const card=(key,value,suffix="")=>({key,value:observed(value),suffix});
const nonnegative=v=>{const n=observed(v);return n!==null&&n>=0?n:null;};
const mean=a=>a.reduce((s,n)=>s+n,0)/a.length;
/** Equal-sized recent windows, only when all six observations have known values. */
export function recentComparison(rows,key){
 const last=Array.isArray(rows)?rows.slice(-6):[];
 if(last.length!==6||last.some(r=>r?.unclosed||!/^\d{4}-\d{2}-\d{2}$/.test(String(r?.date||""))))return null;
 if(last.some((r,i)=>i>0&&r.date<last[i-1].date))return null;
 const values=last.map(r=>nonnegative(r[key]));
 if(values.some(v=>v===null))return null;
 const earlier=mean(values.slice(0,3)),recent=mean(values.slice(3));
 return {earlier,recent};
}
export function essentialDashboard(id,data){
 if(!data||data.empty)return {cards:[],facts:[]};
 const facts=[];
 let cards=[];
 if(id==="TEAMS"){
  cards=[card("games",data.games),card("wins",data.wins),card("losses",data.losses),card("points",data.points)];
  const wins=nonnegative(data.wins),losses=nonnegative(data.losses),games=nonnegative(data.games);
  if(wins!==null&&losses!==null&&games>0&&wins+losses===games&&data.unclosed===0&&!data.partial)
    facts.push(fact("resultsFact",wins,games));
  if(nonnegative(data.unclosed)>0)facts.push(fact("unclosedFact",data.unclosed));
  else if(!data.partial&&data.unclosed===0){
   const scored=nonnegative(data.points),against=nonnegative(data.against);
   if(scored!==null&&against!==null)facts.push(fact("scoreFact",scored,against));
  }
 }else if(id==="COACHES"){
  cards=[card("sessions",data.sessions),card("pending",data.pending),card("minutes",data.minutes),card("attendance",data.attendance,"%")];
  const pending=nonnegative(data.pending);
  if(pending>0)facts.push(fact("pendingFact",pending));
  const next=Array.isArray(data.upcoming)?data.upcoming[0]:null;
  if(next?.session_date)facts.push(fact("nextSession",String(next.session_date).slice(0,10)));
  const attendance=nonnegative(data.attendance);
  if(attendance!==null&&attendance<=100&&!data.partial)facts.push(fact("attendanceFact",attendance));
 }else if(id==="PLAYERS"){
  cards=[card("games",data.games),card("minutes",data.minutes),card("points",data.points),card("training",data.training?.minutes)];
 }else if(id==="FAMILIES"){
  const c=data.career||{};
  cards=[card("games",c.games),card("minutes",c.minutes),card("sessions",c.sessions),card("attendance",c.attendance,"%")];
 }
 if(data.partial)facts.unshift(fact("partialFact"));
 return {cards,facts:facts.slice(0,3)};
}
/** Reuse the V94 scoped season/period projection, not the global player cache. */
export function essentialIndividual(result){
 const d=result||{};
 const cards=[card("games",d.games),card("minutes",d.totals?.minutes),card("sessions",d.sessions),card("attendance",d.attendance,"%")];
 const facts=[];
 const minutes=nonnegative(d.averages?.minutes),attendance=nonnegative(d.attendance);
 if(minutes!==null&&nonnegative(d.games)>0)facts.push(fact("playingFact",minutes));
 // Do not blend different seasons or team environments into a trend.
 if(d.selected?.length===1&&d.selected[0]?.teams?.length===1&&nonnegative(d.games)!==null){
  const c=recentComparison(d.rows,"minutes");
  if(c)facts.push(fact("minutesComparison",c.earlier,c.recent));
 }
 if(attendance!==null&&attendance<=100)facts.push(fact("attendanceFact",attendance));
 return {cards,facts:facts.slice(0,3)};
}
