# Vision 3.1 → IQBasket Tactics
Un único modelo táctico; Vision mantiene su motor y vídeos locales. El adaptador de esta carpeta usa `engine.calibrated` de la instalación Vision 3.1, no duplica el detector ni la homografía. No usa red.
1. Abre y revisa el vídeo en Vision Studio. Corrige identidades, cajas y referencias. Guarda la calibración en todo el intervalo únicamente si la cámara está fija. Guarda el proyecto `.iqv.json`.
2. Crea un fichero local `revision.json` como este (no lo subas: contiene claves de roster locales; no nombres reales):
```json
{"reviewed":true,"title":"Corte y ayuda","startMs":1500,"endMs":3500,"court":"half","orientation":"near-left","roles":{"local_player_1":"off_1","local_player_2":"def_1"}}
```
`near-left` orienta x de Vision (longitud creciente desde el fondo izquierdo) hacia la profundidad de la pizarra; `near-right` gira 180°. Las claves de `roles` son las identidades confirmadas del proyecto local, los valores `off_1..5` y `def_1..5` identificadores anónimos. No inventes identidades; no se proyecta balón aéreo como coordenada de suelo.
3. Ejecuta con el Python de Vision:
```
python export_reviewed_clip.py --vision-dir "C:\IQBasket-Vision" --project "partido.iqv.json" --review "revision.json" --output "corte.tactics.json"
```
4. Importa `corte.tactics.json` en la biblioteca del equipo mediante **Importar JSON**, solo si tienes permisos. Guarda explícitamente. La repetición de una misma evidencia no duplica la jugada. Puedes interpretar la trayectoria y añadir pases, bloqueos y ramas manualmente; no se atribuyen estadísticas ni eventos confirmados por defecto.

En esta integración se exportan solo posiciones revisadas y tiempos anónimos de un intervalo continuo (máx. 80 muestras). Si faltan identidades, puntos fuera de pista o calibración, se rechaza; no se inventan fotogramas. No se envían nombres, vídeos, rutas, rostros ni IDs de roster. La referencia de clip es opaca y la evidencia permanece local. El flujo aún requiere el comando local; no modifica la instalación de Vision.
