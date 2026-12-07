/** Calendar periods and authorization contract for a future server-side report worker.
 * Date math uses local calendar dates supplied by the timezone-aware scheduler.
 * Never render, enqueue or send from the browser using this decision alone.
 */
const dateOnly=value=>{if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error("INVALID_LOCAL_DATE");const d=new Date(value+"T00:00:00Z");if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==value)throw Error("INVALID_LOCAL_DATE");return d;};
const iso=d=>d.toISOString().slice(0,10);
export function previousReportPeriodV95(cadence,localDate){
 const d=dateOnly(localDate),start=new Date(d),end=new Date(d);
 if(cadence==="WEEKLY"){const shift=(d.getUTCDay()+6)%7;end.setUTCDate(d.getUTCDate()-shift-1);start.setTime(end.getTime());start.setUTCDate(end.getUTCDate()-6);}
 else if(cadence==="MONTHLY"){end.setUTCDate(0);start.setTime(end.getTime());start.setUTCDate(1);}
 else throw Error("INVALID_REPORT_CADENCE");
 return {from:iso(start),to:iso(end)};
}
export function reportDeliveryDecisionV95({schedule,authorization,period,localDate,providerReady=false,alreadyDelivered=false}={}){
 if(!schedule||schedule.status!=="ACTIVE"||!schedule.id||!schedule.recipientUserId||!schedule.consentVersion||!schedule.consentAt||!Number.isFinite(Date.parse(schedule.consentAt)))return {action:"SKIP",reason:"NOT_OPTED_IN"};
 if(alreadyDelivered)return {action:"SKIP",reason:"ALREADY_DELIVERED"};
 if(!["IN_APP","EMAIL"].includes(schedule.channel)||!["TEAMS","COACHES","PLAYERS","FAMILIES"].includes(schedule.productId))return {action:"SKIP",reason:"UNKNOWN_SCHEDULE"};
 const subjectType=["TEAMS","COACHES"].includes(schedule.productId)?"TEAM":"PLAYER";
 if(schedule.subjectType!==subjectType||!schedule.subjectId||(subjectType==="TEAM"&&!schedule.teamSeasonId))return {action:"SKIP",reason:"INVALID_SCOPE"};
 if(authorization?.allowed!==true||authorization.recipientUserId!==schedule.recipientUserId||authorization.productId!==schedule.productId||authorization.subjectType!==schedule.subjectType||authorization.subjectId!==schedule.subjectId||(authorization.teamSeasonId??null)!==(schedule.teamSeasonId??null)||authorization.consentVersion!==schedule.consentVersion)return {action:"SKIP",reason:"ACCESS_OR_CONSENT_CHANGED"};
 try{const expected=previousReportPeriodV95(schedule.cadence,localDate);if(period.from!==expected.from||period.to!==expected.to||authorization.periodFrom!==period.from||authorization.periodTo!==period.to)throw Error("PERIOD");}catch{return {action:"SKIP",reason:"INVALID_PERIOD"};}
 if(schedule.channel==="EMAIL"&&providerReady!==true)return {action:"BLOCKED",reason:"DELIVERY_PROVIDER_NOT_CONFIGURED"};
 // The final send rechecks exactly the same authorization; e-mail contains a
 // private app link only, not a child's health/profile data or PDF attachment.
 return {action:"QUEUE_PRIVATE_REPORT",key:[schedule.id,period.from,period.to].join(":"),recipientUserId:schedule.recipientUserId,scope:{subjectType,subjectId:schedule.subjectId,teamSeasonId:schedule.teamSeasonId??null},channel:schedule.channel};
}
