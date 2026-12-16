# Incidente del 3 de diciembre de 2026: personas que se dieron de baja del SMS siguieron recibiendo mensajes

**Autor:** Georgio · **Sistema afectado:** centro de preferencias v2.3 (Café Montaña Alta) · **Severidad:** alta (exposición legal ante la SIC y daño reputacional)

## 0. Resumen ejecutivo

Tras el envío masivo de las 10:00, una regla del **API gateway** (`limite_ip_20_por_min`) rechazó con **429** las solicitudes de guardado de muchas personas. La regla limitaba por **dirección IP**, y la mayoría de esas personas compartía la misma IP pública de su operador móvil (CGNAT). El **cliente web 2.3** no distinguió el 429 de un éxito: registró `preferencias_guardadas` para cualquier respuesta. Por eso las personas creyeron que se habían dado de baja y no lo intentaron de nuevo. Esas revocatorias nunca llegaron al API. La exportación de las 11:00 hacia el proveedor de SMS, que lee del API, las incluyó como activas, y siguieron recibiendo SMS.

- **Causa raíz:** capa de **gateway / infraestructura de borde**: límite de tasa por IP incompatible con tráfico móvil detrás de CGNAT.
- **Causa contribuyente:** capa de **cliente (front-end 2.3)**: trataba cualquier respuesta HTTP como guardado exitoso y no reintentaba.
- **Factor agravante:** la exportación por lotes de SMS una hora después del envío de correo, justo en la ventana del pico.

## 1. Cómo leí la evidencia

- Numeré las 30 líneas como **L1 a L30** (son las líneas 56–85 del enunciado: `Ln` = línea `55 + n`).
- **Muestreo:** el agregador conserva 1 de cada 50 solicitudes, con todas sus líneas. Cada línea que vemos representa unas 50 solicitudes reales. Sirve para ver patrones y proporciones, no para contar personas.
- **El gateway** guarda conteos por minuto y por código de respuesta. Esa es la fuente para dimensionar el impacto (sección 5).
- `tok=#xxxx` es un resumen de 4 hexadecimales (65.536 valores posibles). Sirve para correlacionar las líneas de una misma solicitud, pero no para identificar a una persona entre 420.000.

## 2. Cronología

| Hora | Línea | Hecho | Lectura |
|---|---|---|---|
| 10:00:02 | L1 | Inicia la campaña `navidad-2026`: 420.000 correos | Empieza el pico (hasta 900 solicitudes/min según la sección 6) |
| 10:03:41 – 10:03:58 | L2–L6 | `#a91f` (IP 191.95.12.40, Chrome Android) carga en 820 ms, guarda: gateway 201 → API `sms:false` | **Flujo sano**: la baja llega al API y se registra |
| 10:04:12 | L7 | `#3c07` desde **la misma IP** 191.95.12.40 abre su enlace (GET 200) | Otra persona distinta (otro token), misma IP pública |
| 10:04:19 | L8–L9 | POST de `#3c07` → **429 en 2 ms**, `regla=limite_ip_20_por_min`. El cliente registra `evento=preferencias_guardadas estado_http=429` | **Primer rechazo.** No hay línea `[api]` para `#3c07`: el gateway cortó la solicitud antes de que llegara al API |
| 10:04:25 | L10 | `db_pool activos=6/20 p95_consulta_ms=12` | La base está holgada |
| 10:04:31 | L11–L13 | `#77e2` (otra IP, 200.118.4.9) se da de baja de todo: 201 y registrado | Desde IPs no compartidas, el guardado funciona |
| 10:05:02 | L14–L15 | `#b410` desde 191.95.12.40 → **429**; el cliente registra "guardadas" | Segundo rechazo, misma IP |
| 10:05:07 | L16 | La CSP bloquea `cdn.widgets-chat.example/w.js` en la página de `#b410` | Widget de chat de terceros, **después** del 429 |
| 10:05:40 – 10:05:41 | L17–L18 | `#0d5a` usa un enlace vencido → 410 y vista `enlace_vencido` | Comportamiento correcto |
| 10:06:15 | L19–L20 | `#5e9c` desde 191.95.12.40 → **429**; "guardadas" | Tercer rechazo, misma IP |
| 10:06:50 | L21 | `db_pool activos=7/20 p95_consulta_ms=14` | La base sigue holgada |
| 10:07:03 | L22–L23 | `#c2d8` desde **181.49.200.17** → **429**; "guardadas" | El problema no es de una sola IP: afecta a otra IP de operador |
| 10:08:12 | L24–L25 | `#e611` (200.118.4.9) → **400**; el cliente registra "guardadas" con 400 | El cliente también da por guardado un error de validación |
| 10:09:30 | L26–L27 | `#9a4b` desde 191.95.12.40 → **429**; "guardadas" | Quinto rechazo en la muestra |
| 11:00:00 | L28 | `sms-sync` exporta `navidad-2026-sms` desde `api_preferencias`: 61.250 contactos activos | La lista sale del estado del API, sin las revocatorias rechazadas |
| 11:00:01 | L29 | `sincronizacion_ok revocatorias_desde_ultima=1874` | La sincronización funcionó con lo que había |
| 14:22:10 | L30 | Soporte: 37 tickets "sms después de darse de baja" | **Detección por quejas, 4 horas y 18 minutos después** |

## 3. Hipótesis descartadas

| # | Hipótesis | Evidencia | Por qué se descarta |
|---|---|---|---|
| H1 | La base de datos se saturó o respondió lento y los guardados fallaron | **L10**, **L21** | Pool en 6/20 y 7/20, p95 de consulta de 12–14 ms. Hay capacidad de sobra |
| H2 | El API estaba lento o con timeouts | **L4**, **L11** (201 en 44–47 ms); **L8**, **L14** (429 en 1–2 ms) | Los POST que llegan al API responden rápido. Los 429 salen en 1–2 ms y **no tienen línea `[api]`**: los responde el gateway sin consultar al API |
| H3 | El API registra mal las revocatorias (error de lógica) | **L6**, **L13** | Cuando la solicitud llega, el API registra exactamente lo pedido (`sms:false`; los tres canales en `false`) |
| H4 | La CSP rompió el formulario | **L16** (contra **L14**) | Lo bloqueado es un widget de chat de terceros, no el código de la aplicación. Además ocurre 5 s **después** de que el POST de `#b410` ya había recibido 429. La CSP hizo bien su trabajo |
| H5 | Los enlaces vencidos impidieron darse de baja | **L17–L18** | Aparece una vez y se maneja bien (410 y vista de enlace vencido). No explica los 429. Sí es un riesgo aparte (RIESGOS.md, R-03) |
| H6 | `sms-sync` falló o usó una fuente desactualizada | **L28–L29** | `sincronizacion_ok`, con fuente `api_preferencias` y 1.874 revocatorias aplicadas. Exportó fielmente lo que tenía el API. El problema es que las revocatorias rechazadas nunca entraron |
| H7 | La causa principal son errores de validación (400) | **L24–L25** | Es 1 de 8 POST en la muestra, desde una IP no compartida. Es secundario, aunque confirma que el cliente da por guardado cualquier código |
| H8 | El navegador móvil es incompatible | **L3–L5** | Chrome Android carga en 820 ms y guarda con éxito (`#a91f`) |
| H9 | Un ataque o bot desde 191.95.12.40 | **L2**, **L7**, **L8**, **L14**, **L19**, **L26** | Hay al menos 6 tokens distintos y legítimos (todos con GET/POST normales, uno con navegador real en L3) desde esa IP. Es el patrón de muchas personas detrás de una IP compartida, no de un atacante |

## 4. Causa raíz y capa

**Causa raíz: capa de gateway / infraestructura de borde.** La regla `limite_ip_20_por_min` (**L8, L14, L19, L22, L26**) usa la IP como identidad. La sección 2 y la sección 6 del enunciado dicen que el 70 % abre desde el celular y que tras un envío llegan hasta 900 solicitudes por minuto, *"muchas desde la IP pública compartida de los operadores móviles"*. Con CGNAT, cientos de personas comparten una IP: en 6 minutos de **muestra al 2 %** aparecen 7 solicitudes de 191.95.12.40, unas ~350 reales, o sea ~58/min, casi el triple del límite. Cualquier persona detrás de esa IP que guardara después de la vigésima solicitud del minuto recibía 429, aunque fuera su primer intento.

Evidencia de que el rechazo ocurre en el gateway y no en el API: los 429 tardan 1–2 ms, llevan el campo `regla=` y **ninguno tiene línea `[api] preferencias_registradas`** (comparar L4–L6 con L8–L9).

**Causa contribuyente: capa de cliente (front-end 2.3).** El evento `preferencias_guardadas` se emite con `estado_http=429` (**L9, L15, L20, L23, L27**) y con `400` (**L25**). El cliente marca el guardado al terminar la solicitud, no cuando tiene éxito. Lo confirman las quejas de **L30**: las personas dicen que *se dieron de baja*, es decir, la interfaz no les avisó que había fallado. Por eso no reintentaron, y la falla del gateway quedó **silenciosa**.

**Factor agravante: capa de integración (`sms-sync`).** La exportación es un lote (**L28**). No vuelve a verificar las revocatorias justo antes de cada envío.

## 5. Impacto

**Personas afectadas.** Quienes intentaron darse de baja (de SMS u otros canales) desde una IP compartida durante el pico y recibieron 429. Si tenían SMS activo, quedaron en la exportación de las 11:00 (**L28**: 61.250 contactos) y recibieron SMS sin autorización vigente. Las que pidieron baja de correo también pudieron seguir recibiendo correos.

**Estimación con la muestra.** Entre 10:03:58 y 10:09:30 hay 8 POST muestreados: 2 × 201, **5 × 429**, 1 × 400. Eso equivale a ~400 POST reales en ~5,5 minutos, de los que **~250 serían rechazos por el límite de tasa**, solo en esa ventana. Con apenas 8 muestras la incertidumbre es grande: la proporción de 429 podría estar entre ~25 % y ~90 %. El pico siguió después de las 10:09, así que el total del día es mayor. Las **37 quejas** (L30) son solo quienes reclamaron.

**Cómo dimensionarlo con exactitud.** Con los conteos del gateway por minuto y código: la suma de **429 del 3 de diciembre** es el número de solicitudes rechazadas. Es un techo de personas, porque incluye reintentos y algún GET. Esa misma serie mostraría si el problema venía de campañas anteriores: la regla existía antes de este envío.

**Legal.** La Ley 1581 de 2012 garantiza al titular el derecho de revocar la autorización, y la revocatoria debe ser tan fácil como autorizar. Enviar SMS después de una revocatoria expone a la marca a sanción de la SIC. Esto agrava el antecedente de octubre: la agencia no logró probar autorizaciones en 15 días hábiles.

**Operación y reputación.** 37 tickets el mismo día, y la detección llegó por quejas 4 horas después. El gateway tenía los conteos de 429 por minuto, pero no había alerta sobre ellos.

## 6. Remediación de los afectados

1. **Contener (mismo día).**
   - Pausar los envíos de SMS pendientes de `navidad-2026-sms` y de otras campañas de Café Montaña Alta hasta corregir el límite.
   - Cambiar la regla del gateway: quitar el límite de 20/min por IP en `POST /api/v1/preferencias/*`, o subirlo por encima del pico total, y limitar por token (ver la sección 7).
2. **Atender los 37 tickets.**
   - Registrar la revocatoria de cada persona como evento con origen `soporte-ticket` y la fecha en que dice haberla pedido.
   - Responderles dentro del término legal de reclamos (15 días hábiles) con disculpa y confirmación.
3. **Identificar la población probable** (supuesto S-14: la plataforma de correo registra clics por destinatario).
   - Cruzar quienes hicieron clic en el enlace del centro de preferencias el 3 de diciembre con quienes **no tienen un cambio registrado ese día**.
   - A ese grupo aplicarle una **suspensión preventiva de SMS y WhatsApp**: una lista operativa de supresión, no un evento de preferencia, porque no podemos inventar una decisión del titular.
   - Enviarles un correo de disculpa con un **enlace nuevo** (token nuevo) para que confirmen sus preferencias.
   - Si no existe el registro de clics, la alternativa es usar los conteos del gateway para acotar la ventana y suspender preventivamente el SMS a los destinatarios del correo de esa campaña hasta que confirmen.
   - Suspender de más solo cuesta alcance de marketing. Seguir enviando sin autorización cuesta una sanción.
4. **No es viable identificar a las personas con los registros.** `tok` tiene 4 hexadecimales (~6 tokens posibles por cada resumen entre 420.000) y solo vemos el 2 % de las solicitudes. Esto queda documentado para la SIC.
5. **Dejar evidencia** del incidente (cronología, alcance, medidas) por si la SIC la pide, junto con la bitácora de eventos del corte nuevo.

## 7. Cómo el corte nuevo evita que se repita

| Falla en la 2.3 | Qué hace el corte | Dónde se ve | Prueba |
|---|---|---|---|
| Límite de 20/min **por IP** | El límite principal es **por token** (20/min por enlace). El de IP es solo un techo anti-abuso de **1.200/min**, por encima del pico total de 900/min | `server/src/http/limitador.ts`, `server/src/http/rutas-preferencias.ts`, `server/src/config.ts` | `seguridad.test.ts` → *"regresión del incidente: muchas personas detrás de la MISMA IP (CGNAT) no se bloquean entre sí"* |
| El cliente da por guardado un 429/400 | El cliente traduce cada respuesta a un resultado explícito. **Solo un 201 produce confirmación**, que muestra el estado **devuelto por el servidor**. Un 429 persistente muestra una alerta (`role="alert"`): "No pudimos guardar tus cambios" | `client/src/api/clientePreferencias.ts`, `client/src/componentes/FormularioPreferencias.tsx` | `pantalla.test.tsx` → *"regresión del incidente: si el 429 persiste, avisa que NO se guardó y nunca muestra confirmación"* |
| Sin reintentos | Reintentos automáticos ante 429/503/fallo de red, respetando `Retry-After`, hasta 5 s. Es seguro porque **el POST es idempotente** (repetir la misma elección no registra nada nuevo) | `clientePreferencias.ts`, `preferencias.servicio.ts` | *"ante 429 reintenta y solo confirma cuando el servidor responde 201"*, *"es idempotente"* |
| Registros que no separan éxito de fracaso | `preferencias_registradas` solo se emite cuando el servidor **registró** cambios. Cada solicitud deja una línea con `estado` y `ruta` como patrón, sin IP ni token | `server/src/app.ts`, `rutas-preferencias.ts` | `seguridad.test.ts` → registros |
| Sin prueba de autorización (antecedente SIC) | Bitácora **append-only** con fecha, origen y versión de política. Unos triggers impiden modificarla. "¿Cuándo y cómo autorizó?" se responde con una consulta | `server/src/db/conexion.ts` | `dominio.test.ts` → append-only |
| Capacidad | p95 medido: GET 9 ms y POST 21 ms con 50 concurrentes (≈4.300 POST/s), frente a 15/s del pico | `server/perf/carga.ts` | `npm run perf` |

**Recomendaciones fuera del alcance del corte** (registradas en RIESGOS.md):

- `sms-sync` debe consumir revocatorias casi en tiempo real (outbox o eventos) y verificar la supresión **justo antes de cada envío**, no solo al exportar.
- Alerta cuando la proporción de 429 sobre los POST del gateway pase de ~1 % en un minuto: el dato ya existe.
- Telemetría RUM con eventos distintos: `preferencias_guardadas` solo con 201 y `preferencias_no_guardadas` con el código.
- Monitoreo sintético del centro de preferencias durante cada envío masivo.
