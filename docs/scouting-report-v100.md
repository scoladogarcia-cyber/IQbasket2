# V100 — Informe profesional individual de scouting

## Uso
- General → Informes → Jugador: seleccionar equipo, temporada, jugador y, cuando proceda, partido o fechas. En formato individual elegir **Scouting profesional · ejecutivo** (dos páginas lógicas A4) o **ampliado** (incluye detalle de actas, mapa de tiro y comparación temporal).
- Desde la comparativa individual de Jugador/Familia se ofrece el mismo informe para la selección autorizada (temporada o partido). Vista previa integrada y acción explícita Abrir PDF / imprimir, sin abrir una pestaña vacía durante las consultas.
- Un informe siempre corresponde a un único jugador; los informes existentes y las exportaciones colectivas conservan sus formatos.

## Arquitectura
- `domain/stats/ScoutingReport.js`: proyección de actas del jugador seleccionado, indicadores y trayectoria, sin acoplarse a UI ni a red. Reutiliza el motor de agregación, valoración y mapa de tiro; limita el mapa a eventos propios de partidos elegidos. Tasas por 40 = 40 × suma / minutos; porcentajes = suma de aciertos / suma de intentos; no promedia tasas de partido.
- `domain/stats/PlayerReportIntelligence.js`: cohorte y recomendaciones ya existentes en V97/V99; añade percentil de rendimiento para plantilla accesible y banda ordinal para agregados privados (no simula percentiles exactos).
- `services/reports/ScoutingReportService.js`: acceso opcional a ficha registrada e histórico por el RPC autorizado V94, comprobación de permisos/scope y plazos acotados; no modifica registros. No usa los valores por defecto de la interfaz como datos observados.
- `views/reports/ScoutingReportRenderer.js`: documento HTML responsivo y A4 original IQBasket, con etiquetas de fiabilidad, N/D y fuentes.
- `views/ReportsViewV50.js` y `views/commercial/PrivatePeerReview.js`: integración en vistas existentes y verificación de autorización al generar y al abrir PDF. La vista privada reutiliza exclusivamente los agregados anonimizados del RPC vigente, nunca actas nominales de compañeros.

## Interpretación de resultados
- Siempre se excluye al jugador analizado de la cohorte; se respeta equipo, temporada y partidos elegidos. Media/mediana corresponden a valores individuales de compañeros elegibles (cada jugador aporta un valor); son estadísticas distintas, no la tasa acumulada de toda la plantilla.
- Umbral de muestra: los establecidos en V97/V99 (mínimo 5 compañeros por indicador, requisitos de minutos/partidos/intentados según periodo e indicador). Dirección inversa en pérdidas. En privado solo se muestran agregados y bandas de cuartiles; nunca nombres ni valores individuales de compañeros.
- Las fortalezas y mejoras son observaciones estadísticas, condicionadas por muestra y posición registrada. No diagnostican capacidad, maduración o comportamiento táctico no observado.
- Trayectoria: temporadas completas autorizadas, con equipo señalado; no mezcla plantillas en la referencia del periodo principal. Entrenamiento: asistencia presente/parcial y minutos registrados cuando disponibles.
- No se imputan estadísticas que faltan ni referencias de país/federación. USG%, porcentajes relativos de rebote, asistencia, robo y tapón, y perfiles similares no se publican sin denominadores/cohortes comprobados. El diseño nuevo se entrega inicialmente en castellano.

## Pruebas y seguridad
- `node tests/scouting-report-v100.mjs`: fuentes, cálculos, selección por jugador/partido, duplicados, ausencia de datos, autorización histórica, anonimato y escape.
- `node tests/scouting-report-v100-browser.mjs`: Chromium/WebKit, 390/1100 px, ambos formatos, vista previa, PDF y revocación del permiso. Las variables opcionales de diagnóstico `IQ_SCOUT_PDF` y `IQ_SCOUT_EXEC_PDF` generan PDF locales de datos sintéticos.
- Los flujos CI ejecutan las pruebas junto con las regresiones de informes existentes. No requiere migraciones Supabase ni altera tablas, RLS o estadísticas guardadas.
