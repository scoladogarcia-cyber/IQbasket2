# IQBasket V101 · Dashboards visuales de decisión

## Alcance e integración

- General: lectura de marcadores cerrados, porcentaje de victorias y evolución de puntos a favor/en contra, con datos de cada partido y ventanas de tres encuentros. Conserva todos los KPIs, gráficas, comparador, actas y auditoría anteriores. La capa nueva se carga de forma diferida para no penalizar la aplicación inicial.
- Equipos: la misma lectura con el ámbito del equipo/temporada y periodo seleccionado; rating/eFG únicamente si la proyección autorizada contiene el valor. Mapa canónico de tiros y acumulados por zona (intentos, acierto y puntos por tiro con evidencia completa de puntos), comparación descriptiva de quintetos reales por minutos y diferencial, sin estimar posesiones o simular quintetos.
- Entrenadores: actividad, asistencia, pendientes, áreas trabajadas y datos de sesiones. Una sesión puede pertenecer a varias áreas.
- Jugadores y familias: medias por partido, minigráficas, cobertura por indicador y cambio de las últimas tres actuaciones frente a las tres anteriores en un solo contexto. Conserva selección de temporada/equipo, comparación de temporadas, gráfico histórico acumulado/por partido y filtros. Las comparativas ya existentes se enriquecen visualmente con medias, medianas, muestra y percentil si el motor lo devuelve; las referencias privadas son anónimas y no se deducen percentiles a partir de cuartiles.

## Arquitectura y garantía de datos

- `domain/commercial/DecisionDashboardV101.js`: proyecciones puras sobre resultados existentes, sin persistencia. Los valores ausentes se mantienen como N/D. No se compara una ventana con datos incompletos, fechas inválidas, actas abiertas o contextos individuales mezclados. No se imputan tiros sin ubicación ni puntos sin constancia; se indica el denominador.
- `views/commercial/DecisionDashboardV101View.js`: componentes HTML/CSS/SVG accesibles, número y unidad textual, detalles de datos y controles táctiles; escalas por métrica, sin pesos o puntuaciones globales arbitrarias. `locales/decisionDashboardV101.js`: ES/CA/EN/FR.
- Integración en `SeasonDashboardView.js`, `PackageHomeView.js`, `IndividualProgressV94View.js`, `DashboardPlayerReview.js` y `PrivatePeerReview.js`. Sin nuevas consultas ni permisos; se usan los modelos producidos por el RBAC/RLS/RPC existentes. No se concede acceso nuevo a otras identidades, no se cambian permisos comerciales, exportaciones ni fórmulas PIR/FIBA.
- **No hay cambios en Supabase, migraciones, borrados, backfills, claves, o almacenamiento local**. Los tests usan únicamente fixtures sintéticos. Revertir el commit de código recupera la presentación previa sin tocar los datos.

## Límites deliberados

La versión es descriptiva y diagnóstica, no un motor de predicciones validado. No presenta probabilidades de victoria, índices IQ, comparativas nacionales sin fuente ni recomendaciones causales fingidas. El futuro motor predictivo requerirá suficientes actas y validación temporal fuera de muestra; las observaciones presentes orientan la revisión con el cuerpo técnico, no sustituyen su juicio. Los mapas se limitan a tiros propios localizados; los resultados no representan todos los intentos si faltan eventos. El comparador privado conserva sus ámbitos de partido o temporada de equipo, ya autorizados, sin recuperar actas de otros jugadores.

## Validación

- `node tests/decision-dashboard-v101.mjs`: resultados cerrados, denominadores, ausencia de datos, cero real, ventanas, permisos por proyección, retorno sin mutación, anonimización, escape HTML, 4 idiomas y zonas de tiro.
- `tests/decision-dashboard-v101-browser.mjs`: Chromium y WebKit, 320/390/430/768/1280 px, gráficas, datos desplegables y selector de tres modos de tiro, sin desbordamiento ni errores JS. Workflow `decision-dashboard-v101.yml`. Los tests existentes de General y navegación de paquetes verifican además el montaje del dashboard visual.
