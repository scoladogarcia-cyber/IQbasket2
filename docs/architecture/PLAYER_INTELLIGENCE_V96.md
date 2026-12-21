# Player Intelligence — comparativas objetivas

## Acceso y arquitectura

- `views/PlayerStatsView.js`: reemplaza el antiguo comparador con medias constantes en la pestaña **Comparativa** de la ficha. No cambia el resumen ni edición.
- `views/Player360View.js`: reutiliza el mismo panel en la pestaña **Inteligencia del jugador**, con montaje estable al cambiar de pestaña, sin duplicar registros ni rutas principales.
- `views/commercial/IndividualProgressV94View.js`: las familias y jugadores consultan únicamente la historia individual ya autorizada por `iq_v94_individual_progress`, con filtros de temporada, equipo y fecha existentes. La distribución representa sus propios partidos; no otros menores.
- `services/player360/BenchmarkService.js`: autorización RBAC real y de previsualización, contexto exacto de equipo-temporada, comprobación de licencia `BENCHMARKING` del servidor (revisión interna exclusivamente para superadministrador verificado). Se consultan partidos cerrados y estadísticas originales en lotes con las políticas RLS vigentes. No se usa la caché normalizada que puede convertir datos no registrados en cero. Los jugadores de referencia también requieren permiso de lectura y pertenencia a la plantilla histórica del contexto. Error de lectura o licencia: no hay datos de referencia.
- `domain/stats/BenchmarkEngine.js`: agregación, elegibilidad, empate por rango medio, percentiles (P100 mejor rendimiento observado, sentido invertido para pérdidas), series acumuladas mensuales y comparación de mitades. Se conservan las fórmulas existentes de eFG y TS estimado; PIR y FIBA/EFF reutilizan el calculador canónico de la app. Sin división por cero ni imputación de campos ausentes. Un registro con minutos cero y evidencia de juego se considera incongruente, no DNP.
- `views/player360/PlayerIntelligenceRenderer.js` y `Player360BenchmarkPanelV58.js`: interfaz compartida, filtros aplicables, distribuciones sin identidades, mediana, percentiles, tendencia mensual, radar cuando las seis dimensiones son válidas, interpretación descriptiva, tablas, estados sin datos. Comparaciones externas sólo si el RPC V58 existente devuelve cuantiles válidos con n>=20; son aproximaciones, no puntos inventados.
- `locales/playerIntelligence.js`: textos en ES, CA, EN y FR.

## Criterios de muestra

- Equipo: mínimo cinco jugadores (incluido el seleccionado), cada uno con tres partidos, 30 minutos para tasas/40; tiros de campo: 15 intentos y tres partidos; triples: ocho intentos y tres partidos. Sin distinción de rival o ajuste de posesiones en esta versión.
- El punto naranja es el valor acumulado del jugador; puntos azules representan un valor acumulado por compañero elegible. No se muestran nombres, orden ni puntos por debajo del umbral. La línea P50 del radar es la referencia de rendimiento; la mediana de la distribución usa la unidad del indicador.
- Distribución privada: cada punto azul es un partido propio elegible (al menos 10 minutos para tasas por 40, o tres intentos relevantes para tiro), mínimo cinco; naranja, valor agregado del periodo; no se atribuye un percentil frente a otros jugadores.
- Tendencia de percentiles acumulados por mes usa los mismos filtros y recalcula elegibilidad; cuando falta muestra se interrumpe la línea. No extrapola datos.
- La referencia externa depende de snapshots reales con categoría, competición, posición y edad disponibles mediante el RPC; no se ejecuta al filtrar fechas, porque la ventana de los cuantiles podría no coincidir.
- No se añaden migraciones, credenciales, permisos de acceso a terceros, nuevas escrituras ni cambios a actas, estadísticas, entrenamientos o pasaportes. Datos físicos/tácticos/subjetivos de otras fuentes quedan en sus módulos existentes. Las comparativas anónimas externas para familiares requieren un endpoint autorizado específicamente para ese uso antes de habilitarse.

## Verificación

`node tests/v58-intelligence-contract.mjs` incluye el nuevo contrato V96 (estadística, datos nulos, duplicados, DNP, muestras, permisos, licencia, alcance, localización y presentación). Se mantiene en el workflow V58.
`npm run build` produce el artefacto de Pages.
Prueba visual automatizada opcional en `tests/player-intelligence-v96-browser.mjs` con `playwright-core`, esbuild (dependencia de Vite) y Chromium; utiliza exclusivamente fixtures, no datos reales ni credenciales.
