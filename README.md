# Arquero Gym

PWA en español con un programa de gimnasio de 8 semanas para arqueros de fútbol.
Funciona en el celular y sin internet. No usa cuentas ni servidor: los datos quedan en cada teléfono.

## Probarla en el computador

```powershell
python -m http.server 8765 --bind 127.0.0.1
```

Luego abre http://localhost:8765. No sirve abrir `index.html` con doble clic.

En http://localhost:8765/pruebas.html se revisan el respaldo, las lesiones, el peso sugerido, la semana, las reglas de
entrenamiento, las metas y el historial con datos inventados. Ábrela después de cambiar el programa o el código.

## Editar el programa

Todo el programa está en `data/programa.json`. Ábrelo con el Bloc de notas u otro editor.
Los textos van entre comillas y los elementos se separan con comas. Los decimales usan punto (`7.5`).

| Quiero cambiar | Dónde |
|---|---|
| Series, repeticiones, RPE u objetivo de cada semana | `semanas` |
| Ejercicios de cada sesión | `sesiones` → `A`, `B`, `C`, `M` |
| Calentamiento | `calentamiento` |
| Manos y pared (`G`), hombro y muñeca (`H`), calentamiento de partido (`P`) | `sesiones` |
| Nombre, claves, error común, alternativa | `ejercicios` |
| Intensidad de pretemporada | `pretemporada` |
| Series y repeticiones semana a semana de nórdico, Copenhague y arranques | `progresiones` |
| Ejercicios que cambian en los ciclos pares | `ciclo2` |
| Ajustes por edad, nivel o lesión | `edades`, `niveles`, `lesiones` |

### Un ejercicio dentro de una sesión

```json
{"id": "goblet", "tipo": "principal", "series": 3, "reps": 8, "descanso": 120, "rpe": 7}
```

- `id`: debe existir en `ejercicios`.
- `tipo`: define cómo progresa.
  - `principal`: toma series y repeticiones de la semana (un ejercicio con `reps` 10 hace 2 más que la semana).
  - `accesorio` y `potencia`: conservan sus repeticiones.
  - `salto`: las repeticiones se ajustan con `saltos` de la semana.
  - `movilidad`: no cambia.
- `progresion`: usa la tabla de ese nombre en `progresiones`; el recorte por tiempo no le quita series.
  `soloPretemporada`: `true` para que salga solo en esas semanas.
- `porLado`: `true` si se hace por cada lado. `unidad`: `"s"`, `"m"` o `"min"` si no son repeticiones.
- `rpe` es el valor base (semana 2); las otras semanas suben o bajan a partir de él.

### Agregar un ejercicio

1. Agrégalo en `ejercicios`:

```json
"sentadilla_frontal": {"nombre": "Sentadilla frontal", "grupo": "Piernas", "foto": "Front_Barbell_Squat",
  "carga": true, "incremento": 2.5, "alternativa": "goblet",
  "claves": ["Codos altos", "Tronco erguido"], "error": "Dejar caer los codos"}
```

2. `foto` es el nombre de la carpeta en [free-exercise-db](https://github.com/yuhonas/free-exercise-db/tree/main/exercises). Revisa que la imagen muestre ese ejercicio.
3. Descarga las imágenes nuevas (requiere Python y `pip install pillow`):

```powershell
python herramientas/generar_recursos.py
```

4. Úsalo en una sesión con su `id`.

Si no hay una foto adecuada, usa `"dibujo": "mi_dibujo"` y define las dos posturas en
`DIBUJOS` dentro de `herramientas/generar_recursos.py`; `herramientas/render3d.py` las convierte en un atleta 3D
(requiere `pip install numpy`; tarda unos minutos). Las manos vistas de cerca también salen de `render3d.py` (`PRIMEROS_PLANOS`).
La app lo marca como "Ilustración referencial".

### Que el cambio llegue a los teléfonos

La app abre desde la copia guardada en el teléfono, sin esperar a la red.

- **Código, estilos o imágenes:** sube el número de `CACHE` en `sw.js` (por ejemplo `arquero-gym-v21` → `v22`).
  Sin eso, los teléfonos siguen con la versión anterior. Al detectarla, la app ofrece **Actualizar**.
- **`data/programa.json` y `data/nutricion.json`:** se renuevan solos; el cambio se ve al abrir la app por segunda vez.
  Un archivo con un error de escritura no reemplaza la copia que ya funciona.

Si la app muestra "No se pudo abrir la app", casi siempre es una coma o comilla que falta en el JSON.

## Cómo decide la app

- Se programa semana a semana en **Programa → Programar semana**: una fila por día (gimnasio, cancha, partido) y pretemporada. Los días habituales se fijan en Ajustes.
- Víspera de partido: solo sesión B, con 2 series. Dos días antes: B o C sin curl nórdico. Día después: B o movilidad.
- Con dos días de gimnasio se alternan las sesiones: tiene prioridad la que lleva más tiempo sin hacerse.
- En los ciclos pares cambian seis ejercicios de A y B (solo en el gimnasio).
- Una lesión puede cambiar el reemplazo en casa (`lesiones.*.enCasa`). Los ítems con `"previo": true` (entrar en calor) no mantienen viva una rutina si no queda nada más.
- Con un límite corto, los ítems con `"prescindible": true` salen antes de quitar series a los ejercicios principales.
- Los ejercicios que reemplazan sin peso (marcados `"altas": true`) van con `repsSinPeso` de la semana, bajando en 3 segundos.
- El primer ejercicio de fuerza con peso muestra series de aproximación. Los saltos indican cómo caer.
- El peso sugerido sube solo tras 2 sesiones completas marcadas "Fácil" o "Bien" (3 si el salto es grande) y se convierte al cambiar las repeticiones.
- Semanas 4 y 8: descarga y test de salto. Al terminar la 8 empieza un nuevo ciclo con tu historial.
- Para que otra persona use una réplica, basta con que la instale en su teléfono y complete Ajustes.

## En casa y alimentación

- En **Hoy** se elige **Gimnasio** o **En casa**. Los reemplazos sin implementos están en `casa` dentro de `data/programa.json`; los ejercicios válidos en casa llevan `"casa": true`.
- La pestaña **Comida** muestra la energía, el agua, las comidas del día y los hábitos. Los textos se editan en `data/nutricion.json`. No es una dieta personal.
  Cada comida se abre al tocarla (la que toca por la hora ya viene abierta), dice cómo va (**Sin anotar**, **No comí**, las calorías anotadas) y ofrece **Comí la idea**, **No comí**, **Lo de ayer**, **Comida libre** y los alimentos **frecuentes**.
- **Comidas que no haces:** tras marcar **No comí** aparece «¿Nunca tomas desayuno? Sacarlo de mi día» (también en **Comida → Mis alimentos → Comidas que hago**, para desayuno, colación y cena). El menú reparte la energía en las demás. No se ofrece a menores ni a quien marcó problemas con la alimentación.
- **Cerveza y alcohol** (solo mayores de 18): se anota en **Lo que tomé hoy**, suma calorías, muestra el total de la semana y no cuenta como líquido. «Igual que ayer» nunca lo repite. Los tamaños y calorías están en `bebidas` de `data/nutricion.json` (`"cerveza"`, `"alcohol"`).
- **Compras:** lo marcado se guarda durante la semana y se limpia solo el lunes.

## Partido, mochila, videos y logros

- **Calentamiento de partido** y **recuperación** son las sesiones `P` y `R` de `data/programa.json` (`"extra": true`: sin límite de tiempo y fuera de la cuenta semanal).
  El de partido lleva `"cronometrada": true`: tres bloques con reloj, un toque por bloque.
- **Manos y pared** (`G`) y **hombro y muñeca** (`H`) se ofrecen en Hoy, en **Trabajo de arquero**, hasta `porSemana` veces:
  los días sin gimnasio y, con `"antesDeCancha": true`, también los días de cancha. Nunca el día de partido.
  Desde la semana 5 muestran el texto `desdeSemana5` del ejercicio. No reemplazan la sesión de gimnasio.
- **Con mochila** usa los reemplazos de `mochila` y, para el resto, los de `casa`.
- La sesión C comienza con **arranques a la señal** (en casa, **reacción a señales**: flechas al azar con sonido).
- En cada ejercicio se puede guardar **un video propio** (hasta 60 MB). Queda solo en ese teléfono y **no se incluye en el respaldo**.

## Cancha, partidos y lados

- **Anotar** (en Hoy o en Progreso): minutos, esfuerzo, lo que más costó, dolor y golpes en la cabeza; en partido, goles y atajadas. Se borra desde Progreso.
- **Carga alta** (minutos × esfuerzo de un día desde 600, `CARGA_ALTA` en `js/cancha.js`): al día siguiente propone una serie menos en el gimnasio.
- **Dolor:** llega marcado a la siguiente sesión, donde se confirma o se quita.
- **Golpe en la cabeza:** no se puede empezar ninguna sesión hasta confirmar la autorización médica.
- **Mismo error dos veces** (manos, pies o salida): sugiere un ejercicio contra la pared.
- **Salto lateral:** si un lado salta más de 10 % menos, la sesión C agrega una serie hacia ese lado (no en descarga ni la víspera).
- **Días de cancha:** la sesión A se programa en otro día de gimnasio cuando hay uno donde quepa.

Los umbrales son reglas prácticas, no límites médicos.

## Duración y sesiones parciales

- En **Ajustes** (las secciones se abren al tocarlas) se elige el tiempo máximo por sesión (60 minutos por defecto; 15 más en pretemporada). Si no cabe, la app acorta descansos, quita series y después omite los ejercicios marcados con `"opcional": true`.
- Una sesión cuenta como hecha desde el 70 % de las series; con menos queda como parcial (◐) y sigue pendiente.
- Si una alternativa se mide distinto, decláralo en el ejercicio con `porLado`, `unidad` y `reps`.

## Funciones para el seguimiento

- **Bienestar:** antes de cada sesión pregunta por sueño, cansancio y dolor. Si llegas mal, quita una serie y baja 1 punto de RPE; con dolor articular pregunta dónde, quita los saltos y lo que carga esa zona. Se puede omitir.
- **Corregir:** **Progreso → Mis sesiones** permite cambiar pesos y repeticiones o borrar una sesión. Los pesajes se borran en Ajustes.
- **Sesión sin terminar:** si quedó abierta de otro día, la app pregunta si guardarla, continuarla o descartarla.
- **Tests:** en Progreso. Se editan en `tests` dentro de `data/programa.json`.
- **Reporte:** **Progreso → Enviar reporte por correo** (o **Diario → Enviar a mi correo**) arma un texto de 7 días o 4 semanas. **Para mí** incluye comidas, bebidas, peso y diario, sin el nombre, para revisarlo con un asistente de IA; **Entrenador** lleva solo lo deportivo. Se envía desde la app de correo del teléfono: la app no manda nada sola.
- **Varios arqueros:** en Ajustes. El respaldo exporta solo el arquero activo, con su nombre y la fecha en el archivo. El reporte y el respaldo contienen datos personales: compártelos solo con quien corresponda.

## Publicar en GitHub Pages

Con una cuenta gratuita, el repositorio debe ser **público**: se publica el código, no tus datos de entrenamiento.

1. Crea una cuenta en https://github.com e instala [GitHub Desktop](https://desktop.github.com).
2. En GitHub Desktop: **File → New repository**. Nombre `arquero-gym`, en una carpeta local (por ejemplo Documentos, no en Google Drive). Pulsa **Create repository**.
3. Copia a esa carpeta todo el contenido de este proyecto, excepto la carpeta `.claude`.
4. Escribe un resumen (por ejemplo "Primera versión"), pulsa **Commit to main** y luego **Publish repository**, sin marcar "Keep this code private".
5. En github.com abre el repositorio: **Settings → Pages → Build and deployment**. En *Source* elige **Deploy from a branch**, rama **main**, carpeta **/ (root)**, y guarda.
6. Espera unos minutos. La dirección será `https://TU-USUARIO.github.io/arquero-gym/`.

Para actualizar: cambia los archivos en esa carpeta, **Commit** y **Push origin**.

## Instalar en el teléfono

Abre la dirección una vez **con internet** y espera unos segundos para que se guarde todo.

**Android (Chrome):** menú **⋮** → **Instalar app** (o **Agregar a la pantalla principal**) → **Instalar**.

**iPhone (Safari):** botón **Compartir** → **Agregar a inicio** → **Agregar**.

Para comprobarlo, activa el modo avión y abre la app desde su ícono.

En iPhone instala primero y registra tus datos desde el ícono: Safari y la app instalada guardan datos por separado.

## Cosas a saber

- El aviso del descanso suena con la app abierta. Con el teléfono bloqueado o en otra app no suena.
- La vibración no funciona en iPhone. El modo silencio puede callar el sonido.
- La app intenta mantener la pantalla encendida durante la sesión; no todos los teléfonos lo permiten.
- Exporta un respaldo (Ajustes) de vez en cuando: si borras los datos del navegador, se pierde el historial.

## Estructura

```
index.html, manifest.webmanifest, sw.js
css/          estilos
pruebas.html  revisión automática en el navegador
js/           app.js, plan.js (reglas), cancha.js, db.js (datos), ui.js, vistas/
data/         programa.json
img/          fotos y dibujos
icons/        íconos
herramientas/ generar_recursos.py
```

Fotos: [free-exercise-db](https://github.com/yuhonas/free-exercise-db), publicada por su autor como dominio público.
Los dibujos e íconos son propios. Esta app no reemplaza a un entrenador ni a un médico.
