/** Accessible and printable anonymous comparison. No raw peer records or identity. */
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=v=>Number.isFinite(v)?v.toLocaleString("es-ES",{maximumFractionDigits:1}):"N/D";
const delta=v=>Number.isFinite(v)?(v>0?"+":"")+fmt(v):"N/D";
const reference=r=>r?fmt(r.mean)+" (n="+r.sampleSize+")":"N/D";
export function renderPlayerReportIntelligence(report) {
  if(!report) return "";
  const any=report.metrics.some(m=>m.mean!==null);
  const external=report.metrics.flatMap(m=>[m.national,m.federation]).filter(Boolean);
  const sourceNotes=[...new Set(external.map(r=>r.source+" · "+r.sourceDate))];
  const rows=report.metrics.map(m=>{
    const max=Math.max(1,m.value??0,m.mean??0);
    const visual=m.mean===null||m.value===null||m.value<0||m.mean<0?"":`<div aria-hidden="true" class="iq-ri-bars"><i style="width:${100*m.value/max}%;background:#2563eb"></i><i style="width:${100*m.mean/max}%;background:#64748b"></i></div>`;
    return `<tr><th scope="row">${esc(m.label)}${m.priority?" <small>· rol</small>":""}</th><td>${fmt(m.value)}${!m.eligible&&m.value!==null?"*":""}${visual}</td><td>${fmt(m.mean)}</td><td>${fmt(m.median)}</td><td>${m.sampleSize??"N/D"}</td><td>${delta(m.difference)}</td><td>${reference(m.national)}</td><td>${reference(m.federation)}</td></tr>`;
  }).join("");
  const lists=(items,empty,action=false)=>items.length?"<ul>"+items.map(m=>`<li><strong>${esc(m.label)}</strong>: ${fmt(m.value)} frente a ${fmt(m.reference)} de media.${action?" "+esc(m.action):""}</li>`).join("")+"</ul>":"<p>"+empty+"</p>";
  const trend=report.trend.length?`<h3>Evolución propia · primera mitad frente a segunda mitad</h3><div class="iq-ri-scroll iq-ri-trend"><table><thead><tr><th scope="col">Indicador</th><th scope="col">Inicial</th><th scope="col">Reciente</th><th scope="col">Variación</th></tr></thead><tbody>${report.trend.map(m=>`<tr><th scope="row">${esc(m.label)}</th><td>${fmt(m.early)}</td><td>${fmt(m.recent)}</td><td>${delta(m.change)}</td></tr>`).join("")}</tbody></table></div>`:"";
  return `<section class="iq-ri" aria-label="Análisis individual comparativo">
    <h2>Análisis individual y desarrollo</h2>
    <p>${report.position?"Posición registrada: "+esc(report.position)+" · ":"Posición sin registrar · "}${report.secondaryPositions?.length?"Secundarias: "+esc(report.secondaryPositions.join(", "))+" · ":""}${report.finalizedGames}/${report.selectedGames} partidos cerrados con posible acta · ${fmt(report.played)} participaciones registradas · ${fmt(report.minutes)} min</p>
    <p>${report.single?"Lectura descriptiva del partido: no establece fortalezas o debilidades persistentes.":"Lectura del periodo: las diferencias orientan la revisión, no califican el potencial del jugador."}</p>
    <h3>Comparación anónima con compañeros</h3>
    <p>Azul: jugador · gris: media de compañeros. El jugador no entra en su propia referencia. Por indicador se requieren al menos cinco compañeros con datos suficientes.</p>
    <div class="iq-ri-scroll"><table><thead><tr><th scope="col">Indicador</th><th scope="col">Jugador</th><th scope="col">Media compañeros</th><th scope="col">Mediana</th><th scope="col">n</th><th scope="col">Diferencia</th><th scope="col">Media país</th><th scope="col">Media federación</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${!any?"<p>No hay una referencia de compañeros suficiente o autorizada para esta selección.</p>":""}
    <p class="iq-ri-muted">N/D: no disponible o muestra insuficiente. * Valor descriptivo sin muestra válida. Tasas por 40 minutos; porcentajes sobre intentos acumulados. Diferencias en puntos porcentuales para porcentajes; en pérdidas, menos suele ser favorable. Comparación del mismo periodo; no ajusta por rival, ritmo ni función táctica. Mínimos: ${report.single?"10 min para tasas y 3 intentos para porcentajes":"3 partidos, 30 min para tasas, 15 tiros de campo para eFG/TS y 8 triples para 3P"}. ${external.length?"Fuentes externas: "+esc(sourceNotes.join("; ")):"No hay medias externas verificadas para edad, país, federación y contexto comparables."}</p>
    ${trend}
    <div class="iq-ri-summary"><div><h3>${report.single?"Indicadores favorables del partido":"Puntos fuertes observados"}</h3>${lists(report.strengths,"Sin diferencias favorables suficientemente sustentadas.")}</div><div><h3>${report.single?"Aspectos a revisar del partido":"Puntos de mejora observados"}</h3>${lists(report.opportunities,"Sin diferencias desfavorables suficientemente sustentadas.",true)}</div></div>
    <h3>Propuesta de seguimiento</h3><p>${report.roleFocus?esc(report.roleFocus)+" ":""}${report.opportunities.length?"Acordar con el entrenador una prioridad de las anteriores; observarla en vídeo y medir el mismo indicador durante las próximas 3–5 actuaciones.":"Completar los datos que falten y acordar con el entrenador una prioridad según la posición y las observaciones técnicas; revisar de nuevo tras 3–5 actuaciones."} La función táctica y las valoraciones técnicas del entrenador contextualizan estos datos; no se prescriben cargas físicas.</p>
    <style>.iq-ri{min-width:0;max-width:100%;color:inherit;margin:18px 0;line-height:1.45;font-size:13px}.iq-ri h2{font-size:19px;margin:12px 0}.iq-ri h3{font-size:15px;margin:14px 0 6px}.iq-ri p{margin:6px 0}.iq-ri-scroll{overflow:auto;width:100%;min-width:0;max-width:100%}.iq-ri table{border-collapse:collapse;width:100%;font-size:12px;min-width:620px}.iq-ri-trend table{min-width:0}.iq-ri td,.iq-ri th{border-bottom:1px solid #94a3b8;padding:5px;text-align:right}.iq-ri th:first-child{text-align:left}.iq-ri-bars{width:55px;display:grid;gap:2px;margin:3px 0 0 auto}.iq-ri-bars i{display:block;height:4px;border-radius:4px}.iq-ri-muted{font-size:11px}.iq-ri-summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:16px}.iq-ri li{margin:5px 0}.iq-ri small{font-weight:normal}@media print{.iq-ri{color:#0f172a;font-size:10px}.iq-ri table{min-width:0;font-size:8px}.iq-ri td,.iq-ri th{padding:3px}.iq-ri-scroll{overflow:visible}.iq-ri tr,.iq-ri li{break-inside:avoid}.iq-ri-bars i{print-color-adjust:exact;-webkit-print-color-adjust:exact}.iq-ri-summary{display:block}.iq-ri h3{break-after:avoid}.iq-ri thead{display:table-header-group}}</style>
  </section>`;
}
