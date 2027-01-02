# IQBasket Motion · Repetición de tiro V5

Entrenamientos → Análisis de tiro · Motion, para usuarios con permiso de edición
de entrenamientos en el contexto de equipo/temporada. El visor usa el JSON
exportado por Shot Studio V4/V5 y el vídeo original elegido localmente. Comprueba
el SHA-256 del vídeo antes de mostrar resultados. No transmite archivos a
Supabase, no modifica registros ni estadísticas, no identifica el jugador
automáticamente en el directorio central y no publica a familias.

La presentación es una revisión sincronizada por PTS, con intentos,
resultado confirmado, métricas proyectadas, fase, trayectoria y física si disponible.
La similitud técnica se calcula frente a la referencia de la misma sesión;
exige al menos seis mediciones de dos fases y no representa una nota de calidad.
Si faltan datos, muestra no disponible.

El motor completo sigue en Shot Studio local (Windows); el visor central
consume su contrato exportado sin depender del proveedor de visión. V5 admite
propuestas anónimas para varios jugadores y requiere confirmar el tirador antes
de asociar medidas a su ficha; sólo un tirador por sesión. Para otro jugador,
crear otra sesión del mismo vídeo. No se garantiza identificación tras oclusiones,
cortes o varios balones. La versión web es de sólo lectura.

Antes de habilitar persistencia o publicación, añadir autorización de recurso
en RPC y RLS, vinculación explícita con ID canónico y contexto deportivo real,
privacidad de vídeo de menores, revocación y auditoría. No usar localStorage
como control de seguridad ni subir automáticamente un vídeo o JSON importado.
La interfaz de repetición está en castellano, y el punto de entrada/importación
se presenta en ES/CA/EN/FR. Queda la traducción integral antes de publicar.

Prueba pura: node tests/motion-shot-replay-v5.mjs. Validar build y flujos reales
de login, licencia, cambio de equipo, navegación y vídeo en Chromium/WebKit
antes de fusionar. Esta rama no solicita cambios en base de datos.
