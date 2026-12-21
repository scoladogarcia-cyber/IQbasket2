/** A slow/unreachable read may never hold the report UI forever. Read-only calls
 * can be abandoned; PostgREST builders that expose abortSignal are cancelled. */
export function reportReadDeadline(factory, ms=12000) {
  const controller=typeof AbortController==="function"?new AbortController():null;
  let timer;
  return Promise.race([
    Promise.resolve().then(()=>factory(controller?.signal)),
    new Promise((_,reject)=>{timer=setTimeout(()=>{controller?.abort();reject(Error("La consulta ha tardado demasiado. Comprueba la conexión y vuelve a intentar."));},ms);})
  ]).finally(()=>clearTimeout(timer));
}
export function boundedReportQuery(query,ms=12000){
  return reportReadDeadline(signal=>signal&&typeof query.abortSignal==="function"?query.abortSignal(signal):query,ms);
}
