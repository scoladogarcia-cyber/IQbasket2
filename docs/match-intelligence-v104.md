# V104 · Ritmo, eficiencia y preparación de partido
## Alcance e integración
- Equipo: analítica por periodo/temporada ya seleccionado; cobertura, posesiones propias, ritmo conjunto, ORtg, DRtg, net, cuatro factores y último tramo de partidos.
- Entrenador: misma evidencia del equipo activo, contraste de factores y preguntas de revisión, simulador de marcador y sensibilidad ±3 posesiones, previsión local antes del inicio y revisión posterior. Seleccionar todos los partidos de la temporada para la referencia histórica; no se usan fechas posteriores ni el mismo día.
- Jugador: historial propio autorizado, tasas de anotación/40 min, eFG, TS, pérdidas y acciones de finalización, evolución propia solo con al menos seis partidos y 15 tiros en cada mitad. Familia: dos indicadores, explicación no técnica y conversación de apoyo; se conservan las comparaciones anonimizadas preexistentes.
- Informe final de partido: sección de equipo opcional si la licencia y los permisos lo autorizan. Informe individual: acciones de finalización/40, no posesiones reales de equipo.

## Cálculos y calidad
Posesiones estimadas = TC intentados + 0,44 × TL intentados + pérdidas − rebotes ofensivos. ORtg y DRtg = puntos × 100 / respectivas posesiones estimadas. Ritmo = media de posesiones de ambos × 40 / duración, incluyendo prórrogas. Net = diferencia de las dos tasas solo en la muestra común. Las tasas acumuladas ponderan por su denominador; eFG=(TC anotados + 0,5 × triples anotados)/TC intentados; TOV%=pérdidas/(TC intentados+0,44×TL intentados+pérdidas); ORB%=rebotes ofensivos/(propios ofensivos + rival defensivos); FTr=TL intentados/TC intentados. Se muestran porcentajes multiplicados por 100.

Solo actas cerradas, sin filas duplicadas y con datos positivos/válidos o ceros realmente registrados, marcador coherente con los lanzamientos y suma de minutos propios compatible con la duración. El ritmo conjunto exige ambas fuentes; las tasas no mezclan unidades. Sin registro rival completo se muestra por separado puntos recibidos por 100 posesiones propias como aproximación; no es una tasa defensiva independiente, no se usa en cruces. No se estiman posesiones observadas de quintetos o cuartos ni el rendimiento federativo sin una fuente válida.

La simulación separa posesiones y eficiencia. Referencia cruzada: mínimo 3 partidos previos contra otros rivales y 3 contra el mismo nombre de rival, misma duración reglamentaria, con datos de ambos; el nombre es una aproximación de identidad, no una base de datos de toda la liga. Alternativa: referencia propia previa (≥3 partidos), con defensa aproximada sobre posesiones propias y sin información específica del rival. Siempre editable y explícita; no predice probabilidades. Revisión: solo sin prórroga y ambas estimaciones válidas, descompone error en ritmo y eficiencia.

## Seguridad, almacenamiento y archivos
- `domain/stats/MatchIntelligenceV104.js`: funciones puras, validación, cobertura, simulación y proyección privada.
- `services/commercial/PackageDashboardService.js`, `services/games/GameFinalReportReadService.js`: consultas de lectura limitadas al equipo/temporada/partido, RLS existente, permisos VIEW_GAMES, VIEW_PLAYER_STATS, VIEW_ADVANCED_TEAM_STATS, alcance estricto y licencia avanzada; si falla la lectura opcional, conservar el resto del panel.
- `views/commercial/MatchIntelligenceV104View.js`: componentes adaptativos, simulador y vista impresa. `PackageHomeView.js`, `IndividualProgressV94View.js`, `FamilyDashboardV103View.js`: integración en paneles existentes. `locales/matchIntelligenceV104.js`: ES/CA/EN/FR.
- `domain/stats/ScoutingReport.js` y renderizadores existentes: proyección de informes y unidades.
- Las previsiones se guardan exclusivamente en localStorage con clave de usuario/equipo/temporada/partido; comprobación de permisos y estado programado desde servidor antes del guardado. Registro de fecha, fuente y valores; quedan editables hasta el inicio, no son auditables ni se sincronizan entre dispositivos. No se escriben actas, entrenamientos, PBP, datos personales ni tablas. No hay migraciones.
- Jugador/familia reciben únicamente su historial autorizado para la nueva sección. La comparativa previa conserva su diseño y reglas de privacidad.
- Pruebas: `tests/match-intelligence-v104.mjs`, `tests/match-intelligence-v104-browser.mjs` en la matriz Chromium/WebKit del flujo V101.
