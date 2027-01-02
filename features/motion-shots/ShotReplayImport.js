/** Read-only, device-local integration of Shot Studio exports.
 * No cloud uploads, player linking or competition statistics mutations.
 * The existing TrainingView owns authorization and scope. No new backend
 * endpoint/permission is introduced for a local file the user chooses.
 */
import {mountShotReplay} from "./shot-replay.mjs";
import {validateExport,verifyVideo} from "./replay-model.mjs";
import "./shot-replay.css";
export function openShotReplayImport(container,{canOpen=()=>false,locale="es"}={}){
 if(!container?.isConnected||!canOpen())return;
 const copy={
  es:["Análisis de tiro · Motion","Importa el JSON de Shot Studio y el vídeo original. Se revisan solo en este dispositivo.","Análisis JSON","Vídeo original","Abrir análisis","Cerrar","Comprobando archivos…"],
  ca:["Anàlisi del tir · Motion","Importa el JSON de Shot Studio i el vídeo original. Només es revisen en aquest dispositiu.","Anàlisi JSON","Vídeo original","Obrir anàlisi","Tancar","Comprovant fitxers…"],
  en:["Shot analysis · Motion","Import the Shot Studio JSON and original video. Review stays on this device.","Analysis JSON","Original video","Open analysis","Close","Checking files…"],
  fr:["Analyse du tir · Motion","Importez le JSON Shot Studio et la vidéo originale. La révision reste sur cet appareil.","Analyse JSON","Vidéo originale","Ouvrir l’analyse","Fermer","Vérification des fichiers…"]
 }[locale]||["Análisis de tiro · Motion","Importa el JSON de Shot Studio y el vídeo original. Se revisan solo en este dispositivo.","Análisis JSON","Vídeo original","Abrir análisis","Cerrar","Comprobando archivos…"];
 const make=(tag,text,parent)=>{const e=document.createElement(tag);e.textContent=text||"";if(parent)parent.append(e);return e};
 const dialog=make("dialog","",document.body);dialog.className="iq-shot-import";dialog.setAttribute("aria-label",copy[0]);
 const top=make("header","",dialog);make("h2",copy[0],top);const close=make("button",copy[5],top);close.type="button";close.onclick=()=>dialog.close();
 make("p",copy[1],dialog);const form=make("form","",dialog);
 const input=(name,accept)=>{const label=make("label",name,form),file=make("input","",label);file.type="file";file.accept=accept;file.required=true;return file};
 const json=input(copy[2],".json,application/json"),video=input(copy[3],"video/*");const open=make("button",copy[4],form);open.type="submit";
 const status=make("p","",dialog);status.setAttribute("role","status");const target=make("section","",dialog);let mounted=null,dead=false;
 function dispose(){if(dead)return;dead=true;mounted?.destroy();observer.disconnect();dialog.remove()}
 const observer=new MutationObserver(()=>{if(!dialog.isConnected||!container.isConnected){if(dialog.open)dialog.close();dispose()}});
 observer.observe(document.body,{childList:true,subtree:true});
 dialog.addEventListener("close",dispose,{once:true});
 form.onsubmit=async e=>{e.preventDefault();if(!canOpen()){dialog.close();return}if(!json.files[0]||!video.files[0])return;open.disabled=true;status.textContent=copy[6];try{
   if(json.files[0].size>64*1024*1024)throw Error("JSON demasiado grande (64 MB).");
   const session=validateExport(JSON.parse(await json.files[0].text()));await verifyVideo(video.files[0],session);
   if(dead||!canOpen())return;mounted?.destroy();mounted=mountShotReplay(target,{session,videoBlob:video.files[0],onError:msg=>status.textContent=msg});status.textContent="";
 }catch(error){status.textContent=error?.message||"No se pudo abrir la sesión."}finally{open.disabled=false}};
 if(typeof dialog.showModal==="function")dialog.showModal();else{dispose();throw Error("Este navegador no admite el visor modal.");}
}
