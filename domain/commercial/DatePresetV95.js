/** Local calendar presets; inclusive endpoints and no UTC date shifts.
 * These are filters within the caller's authorized season, never broader scope.
 */
const format=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
export function datePresetV95(preset,today=new Date()){
 if(preset==="all")return {from:"",to:""};
 if(!["week","month"].includes(preset)||!(today instanceof Date)||!Number.isFinite(today.getTime()))return null;
 const end=new Date(today.getFullYear(),today.getMonth(),today.getDate(),12);
 const start=new Date(end);
 start.setDate(start.getDate()-(preset==="week"?6:29));
 return {from:format(start),to:format(end)};
}
