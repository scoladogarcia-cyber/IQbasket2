/** Quick navigation intents open existing editors, never persist records.
 * Existing controllers and database authorization remain responsible for saves.
 */
import {Permission} from "../../security/permissions.js";
const actions=Object.freeze([
 {key:"game",route:"games",create:Permission.CREATE_GAME,read:Permission.VIEW_GAMES,packages:["TEAMS","COACHES"],selector:"#btn-create-game"},
 {key:"training",route:"training",create:Permission.CREATE_TRAINING,read:Permission.VIEW_TRAINING,packages:["TEAMS","COACHES"],selector:"[data-v93-root] [data-action=new]"}
]);
const allowed=(auth,a,scope)=>!!scope?.teamId&&!!scope?.teamSeasonId&&
 auth?.can?.(a.read,scope)===true&&auth?.canPreview?.(a.read,scope)===true&&
 auth?.can?.(a.create,scope)===true&&auth?.canPreview?.(a.create,scope)===true;
export function quickActionsV95(packageId,auth,scope){
 return actions.filter(a=>a.packages.includes(packageId)&&allowed(auth,a,scope)).map(a=>({key:a.key,href:"#/"+a.route+"/new"}));
}
export function quickIntentV95(route,id){
 if(id!=="new")return null;
 const canonical=["games","game","partidos"].includes(route)?"games":["training","entrenamientos","development","desarrollo"].includes(route)?"training":null;
 return actions.find(a=>a.route===canonical)||null;
}
export function openQuickIntentV95(root,intent,auth,scope){
 if(!intent||!actions.includes(intent)||!allowed(auth,intent,scope)||!root?.isConnected)return false;
 const button=(intent.key==="game"?root.querySelector("#btn-create-game-guided"):null)||root.querySelector(intent.selector);
 if(!button||button.disabled||button.getAttribute("aria-disabled")==="true")return false;
 // Reuse the normal click path; it performs existing frozen-season and
 // resource checks. This only opens a form, never clicks Save.
 button.click();return true;
}
