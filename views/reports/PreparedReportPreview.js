/** Prepare in the visible tab; only open a print document from a second,
 * explicit tap. Mobile Safari suspends asynchronous work in background tabs. */
import { ReportExporter } from "../../services/ReportExporter.js";

let active=null;
export function showPreparedReport({title,html,authorize,host}){
  if(typeof authorize!=="function"||!authorize()?.allowed||!host?.isConnected)throw Error("La selección o los permisos han cambiado.");
  active?.close();
  const dialog=document.createElement("dialog");
  dialog.setAttribute("aria-label","Vista previa del informe");
  dialog.style.cssText="position:fixed;inset:0;box-sizing:border-box;width:min(1100px,100vw);height:calc(100vh - 12px);height:calc(100dvh - 12px);max-width:100%;max-height:100%;margin:auto;padding:0;border:1px solid #cbd5e1;border-radius:12px;background:white;color:#0f172a;overflow:hidden";
  const layout=document.createElement("div");
  layout.style.cssText="height:100%;width:100%;display:flex;flex-direction:column;min-height:0;min-width:0";
  const toolbar=document.createElement("header");toolbar.style.cssText="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;padding:12px;border-bottom:1px solid #cbd5e1";
  const heading=document.createElement("strong");heading.textContent="Informe preparado";
  const actions=document.createElement("div");actions.style.cssText="display:flex;gap:8px;flex-wrap:wrap;max-width:100%;min-width:0";
  const makeButton=(label,primary)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.style.cssText="padding:10px 12px;min-height:44px;border:1px solid #94a3b8;border-radius:8px;font-weight:700;background:"+(primary?"#1e40af":"white")+";color:"+(primary?"white":"#0f172a");return b;};
  const print=makeButton("Abrir PDF / imprimir",true),close=makeButton("Cerrar",false);
  actions.append(print,close);toolbar.append(heading,actions);
  const status=document.createElement("p");status.setAttribute("role","status");status.style.cssText="margin:0;padding:8px 12px;font-size:12px";status.textContent="Revisa el documento. Pulsa Abrir PDF / imprimir para guardarlo desde el navegador.";
  const frame=document.createElement("iframe");frame.title="Vista previa del informe";frame.setAttribute("sandbox","");frame.style.cssText="flex:1;min-height:0;width:100%;border:0";
  // A sandboxed, script-free document renders exactly the prepared report and
  // isolates report-specific CSS from the dashboard.
  frame.srcdoc=ReportExporter.buildReportDocument(title,html,{preview:true});
  layout.append(toolbar,status,frame);dialog.append(layout);
  const prior=document.activeElement;
  const cleanup=()=>{window.removeEventListener("hashchange",cleanup);observer.disconnect();dialog.remove();if(active?.dialog===dialog)active=null;if(prior?.isConnected)prior.focus?.();};
  const observer=new MutationObserver(()=>{if(!host.isConnected)cleanup();});
  const handle={dialog,close:cleanup};active=handle;
  close.addEventListener("click",cleanup);
  dialog.addEventListener("cancel",e=>{e.preventDefault();cleanup();});
  print.addEventListener("click",()=>{
    if(!host.isConnected){cleanup();return;}
    const decision=authorize();
    if(!decision?.allowed){status.textContent="Los permisos o la selección han cambiado. Vuelve a preparar el informe.";print.disabled=true;return;}
    // No await, fetch or deferred work after window.open. The new tab is
    // populated synchronously; the user prints with its own visible button.
    if(!ReportExporter.printReport(title,html,{authorization:decision,manualPrint:true}))status.textContent="No se pudo abrir la ventana. Permite ventanas emergentes y vuelve a pulsar.";
  });
  document.body.append(dialog);
  window.addEventListener("hashchange",cleanup,{once:true});
  observer.observe(document.body,{childList:true,subtree:true});
  if(typeof dialog.showModal==="function")dialog.showModal();else dialog.setAttribute("open","");
  print.focus();
  return handle;
}
