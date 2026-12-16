# Registro de decisiones — DS-FS-20261215-u3m4
Inicio: 15:21 · Fin de la Parte 1: 15:36 · Fin: 15:53

**Autor:** Georgio · Fecha: 16 de diciembre de 2026 · Horas en hora local de Colombia (UTC-5).

## Supuestos

| # | Supuesto | Por qué lo asumí | Qué cambiaría si es falso |
|---|---|---|---|
| S-01 | Las fechas de la tabla de preferencias (4.1) están en **hora de Colombia (UTC-5)** y se guardan en UTC | La agencia y las marcas operan en Medellín y los datos no traen zona | Solo cambia `horaColombia()` en `server/src/db/semilla.ts`; los eventos nuevos ya se guardan en UTC |
| S-02 | El token vence **exactamente** a las 30 × 24 h de emitido (vencido si `ahora ≥ emitido + 30 días`) | "Vence a los 30 días de emitido" | Cambiar `tokenVencido()` o `vigenciaTokenMs` |
| S-03 | Un canal **sin ningún registro** se reporta `activo: false` y `actualizado_en: null` | Sin registro no hay autorización, y el contrato dice "null si nunca se registró" | — |
| S-04 | Pedir `false` sobre un canal nunca registrado **no** genera evento | "Si la solicitud no cambia el estado de un canal, no se registra nada" y el estado efectivo ya es inactivo | Registrar también revocatorias "preventivas" (habría que acordarlo con negocio) |
| S-05 | **Activar** exige `version_politica` = vigente (v3). **Revocar** acepta cualquier versión existente y registra la enviada | El consentimiento debe ser informado (la persona vio la vigente), y la revocatoria debe ser tan fácil como autorizar: nunca se bloquea | Si negocio exige la vigente también para revocar, se ajusta una línea en `shared/src/validacion.ts` |
| S-06 | El `celular` del POST es opcional; vacío equivale a no enviado. **No se permite borrar** el celular desde aquí | Borrar un dato personal es **supresión**, que el glosario declara como trámite aparte | Agregar `celular: null` con la regla de desactivar SMS/WhatsApp |
| S-07 | Cambiar el celular **no** crea evento de preferencia ni reinicia las autorizaciones de SMS/WhatsApp | La regla habla de "cambio de preferencia"; el celular es un dato del contacto | Riesgo R-02: historial de celulares o verificación por OTP |
| S-08 | El celular se normaliza: se aceptan espacios, guiones, puntos, paréntesis y +57 | Así lo escribe la gente en el celular; rechazar formato no aporta seguridad | Validación estricta sin normalizar (un solo cambio en `normalizarCelular`) |
| S-09 | El **primer nombre** basta para saludar; correo y celular **enmascarados** bastan para reconocer la suscripción | Ley 1581 (circulación restringida), el 18 % de reenvíos y la frase del contrato "para que el contacto la reconozca" | Si UX demuestra que no se reconoce, mostrar más caracteres, nunca el dato completo |
| S-10 | Un POST que no cambia nada responde **201** con el estado actual | El contrato solo define 201, y así el POST es idempotente y reintentable | Responder 200 en ese caso (el cliente acepta ambos) |
| S-11 | El JSON mal formado responde **400** con `{ errores: [{ campo: "cuerpo" }] }` | El contrato define 400 con ese cuerpo | — |
| S-12 | Cada despliegue atiende una **marca** (`MARCA`) y un token solo vale dentro de su marca | Aísla las 14 marcas desde el primer día | Derivar la marca del dominio (RIESGOS M-01) |
| S-13 | `Retry-After` en **segundos** | Es el estándar HTTP | — |
| S-14 | La plataforma de correo registra **clics por destinatario** (lo uso para la remediación del incidente) | Es una función estándar del email marketing | Plan alternativo descrito en INCIDENTE.md §6 |
| S-15 | Los 429 del incidente los genera el **gateway** y no el API | Responden en 1–2 ms, llevan `regla=` y no tienen línea `[api]` | Si fueran del API, la causa raíz sigue siendo la misma regla, en otra capa |
| S-16 | La "versión vigente" es única y global (v3) para este corte | El enunciado solo habla de v1–v3 para Café Montaña Alta | Tabla de políticas por marca (RIESGOS M-02) |

## Decisiones

### D-01 TypeScript de punta a punta: Node.js + React
- **Tema:** stack
- **Contexto:** hay que construir API, persistencia y pantalla en ~75 minutos, con validación **coherente en cliente y servidor**, y que otra persona del equipo la pueda extender.
- **Alternativas consideradas:**
  - *Java/Spring Boot + Angular:* robusto y tipado, pero dos lenguajes impiden compartir la validación y el arranque es más lento para un corte pequeño.
  - *Python/FastAPI + JS sin framework:* rápido de escribir, pero la validación se duplica en dos lenguajes y el front sin tipos es más frágil.
  - *TypeScript en ambos lados:* un solo lenguaje y **el mismo código de validación** corre en navegador y servidor.
- **Decisión:** TypeScript estricto en `shared`, `server` y `client`.
- **Por qué:** el requisito "validación coherente en cliente y servidor" se cumple *por construcción* si es la misma función.
- **Consecuencias y trade-offs:** el equipo necesita saber TypeScript; a cambio, un cambio de regla se hace en un solo lugar.
- **Dónde se ve:** `shared/src/validacion.ts`, usado en `server/src/dominio/preferencias.servicio.ts` y `client/src/componentes/FormularioPreferencias.tsx`.

### D-02 Monorepo con npm workspaces y un paquete `@pulso/shared`
- **Tema:** arquitectura
- **Contexto:** compartir contrato y reglas sin publicar paquetes ni copiar código.
- **Alternativas consideradas:**
  - *Dos repositorios:* obliga a versionar y publicar el paquete compartido; demasiado para un corte.
  - *Copiar las reglas en cada capa:* divergen con el tiempo (RIESGOS R-09).
  - *Generar código desde OpenAPI:* bueno para muchos consumidores, pero genera tipos, no reglas de negocio como "SMS requiere celular".
  - *Workspaces:* un `npm install`, un `npm test`, imports directos.
- **Decisión:** workspaces `shared`, `server` y `client`.
- **Por qué:** es lo más simple que da una fuente única de verdad.
- **Consecuencias y trade-offs:** `shared` se consume como TypeScript fuente (lo resuelven tsx y Vite), sin paso de compilación propio.
- **Dónde se ve:** `package.json` (raíz), `shared/package.json`.

### D-03 Validación propia en `shared`, sin librería de esquemas
- **Tema:** patrón
- **Contexto:** la validación tiene reglas de forma y reglas de negocio con contexto (¿tiene celular?, ¿qué política está vigente?), y mensajes en español iguales en ambas capas.
- **Alternativas consideradas:**
  - *Zod:* expresivo, pero los mensajes y la ruta `canales[1].activo` requieren mapeo adicional, y suma unos 12 KB al cliente.
  - *JSON Schema (AJV) en Fastify:* rápido en el servidor, pero no corre igual en el cliente sin otra dependencia, y no expresa reglas con contexto.
  - *Función pura propia:* control total de los mensajes, sin dependencias, fácil de probar.
- **Decisión:** `validarSolicitudPreferencias(cuerpo, contexto)`, pura y con 33 pruebas.
- **Por qué:** el contrato pide `{ campo, mensaje }` exactos, y la regla del celular depende de un contexto que solo una función recibe con naturalidad.
- **Consecuencias y trade-offs:** más código que un esquema declarativo; a cambio es explícito, sin magia y con el orden de reglas documentado.
- **Dónde se ve:** `shared/src/validacion.ts`, `shared/src/validacion.test.ts`.

### D-04 Fastify como servidor HTTP
- **Tema:** stack
- **Contexto:** p95 ≤ 150 ms (GET) y ≤ 250 ms (POST) con 50 concurrentes, y picos de 900/min.
- **Alternativas consideradas:**
  - *Express:* el más conocido, pero más lento, sin serialización por esquema y con un manejo de errores asíncronos más pobre.
  - *NestJS:* buena estructura para equipos grandes, pero mucha ceremonia (módulos, decoradores) para dos endpoints.
  - *Fastify:* rápido, con `inject()` para probar sin red, serialización por esquema y logger estructurado incluido.
- **Decisión:** Fastify 5.
- **Por qué:** `inject()` permite probar todo el pipeline HTTP sin puertos, y el esquema de respuesta sirve a la vez de lista blanca y de serializador rápido (D-13).
- **Consecuencias y trade-offs:** menos conocido que Express para alguien junior; lo compenso con comentarios y la guía.
- **Dónde se ve:** `server/src/app.ts`, `server/src/http/rutas-preferencias.ts`.

### D-05 SQLite con el módulo nativo `node:sqlite`
- **Tema:** datos
- **Contexto:** "persistencia libre", "sin servicios externos", y la prueba de autorización debe ser durable.
- **Alternativas consideradas:**
  - *PostgreSQL en Docker:* lo que usaría en producción multi-marca, pero es un servicio externo y exige Docker para correr la prueba.
  - *Arreglos en memoria:* sin durabilidad: perder la bitácora es justo el problema de la SIC.
  - *better-sqlite3:* excelente, pero es un binario nativo que en Windows puede exigir herramientas de compilación.
  - *Archivo JSON:* sin transacciones ni índices; las escrituras concurrentes lo corrompen.
  - *`node:sqlite`:* SQL real, transacciones, índices, WAL, sin instalar nada.
- **Decisión:** `node:sqlite` en modo WAL, `synchronous=NORMAL`, FK activas y `busy_timeout`.
- **Por qué:** cumple "sin servicios externos" con garantías transaccionales reales, y mide 4.300 POST/s.
- **Consecuencias y trade-offs:** un solo nodo escritor (RIESGOS R-07); el módulo es reciente en Node. Mitigado con el patrón repositorio (D-07) y SQL estándar portable a PostgreSQL.
- **Dónde se ve:** `server/src/db/conexion.ts`.

### D-06 La preferencia como bitácora append-only de eventos
- **Tema:** datos
- **Contexto:** la SIC pidió demostrar *cuándo y cómo* 1.200 contactos autorizaron SMS y la agencia no pudo. El Decreto 1377 exige conservar la prueba: fecha, medio y versión de la política.
- **Alternativas consideradas:**
  - *Tabla de estado actual con UPDATE:* simple, pero borra la historia; es lo que impide responder a la SIC.
  - *Estado actual + tabla de auditoría aparte:* dos fuentes que pueden divergir si alguien olvida escribir la auditoría.
  - *Event sourcing completo:* potente, pero excesivo para una entidad.
  - *Bitácora append-only como fuente única:* el estado actual es el último evento por canal.
- **Decisión:** la tabla `preferencia` solo admite INSERT; cada fila es un evento con `registrado_en`, `origen` y `version_politica`.
- **Por qué:** la evidencia y el estado no pueden divergir porque son la misma tabla, y el caso de la SIC se responde con una consulta.
- **Consecuencias y trade-offs:** la tabla crece con el tiempo (unas filas por contacto al año: despreciable); el estado actual exige una subconsulta (D-08).
- **Dónde se ve:** `server/src/db/conexion.ts` (migración v1), `PreferenciasRepositorio.historial()`.

### D-07 Patrón repositorio + servicio de dominio + rutas delgadas
- **Tema:** arquitectura
- **Contexto:** otra persona debe extender el corte y llevarlo a 13 marcas, posiblemente con otra base de datos.
- **Alternativas consideradas:**
  - *Todo en el handler de la ruta:* rápido, pero mezcla HTTP, reglas y SQL; no se prueba por partes.
  - *ORM (Prisma, TypeORM):* abstrae la base, pero agrega generación de código y oculta el SQL de una tabla con triggers y una consulta de "último evento".
  - *Capas ligeras:* rutas (HTTP) → servicio (reglas, resultados tipados) → repositorios (SQL preparado).
- **Decisión:** capas ligeras con uniones discriminadas (`{ tipo: 'ok' | 'invalido' | 'vencido' | … }`) entre servicio y HTTP.
- **Por qué:** cada capa tiene una sola razón para cambiar, y el `switch` sobre `tipo` obliga a manejar todos los casos.
- **Consecuencias y trade-offs:** algunos archivos más que en una versión monolítica.
- **Dónde se ve:** `server/src/http/`, `server/src/dominio/preferencias.servicio.ts`, `server/src/repositorios/`.

### D-08 Estado actual = evento con mayor `id` por canal (no por fecha)
- **Tema:** datos
- **Contexto:** hay que leer el estado actual rápido y sin ambigüedad. En la semilla, c-1001 tiene correo y SMS con la **misma marca de tiempo**.
- **Alternativas consideradas:**
  - *Ordenar por `registrado_en`:* los empates de fecha (y el desfase de reloj entre servidores) dejan el resultado indefinido.
  - *Tabla materializada `estado_actual`:* lecturas O(1), pero es otra escritura por cambio y otra fuente de verdad.
  - *MAX(id) con índice `(contacto_id, canal, id)`:* orden total por inserción y resuelto con el índice.
- **Decisión:** `WHERE id IN (SELECT MAX(id) … GROUP BY canal)` con `AUTOINCREMENT` (los ids nunca se reutilizan).
- **Por qué:** es determinista y medido en p95 de 9 ms para el GET.
- **Consecuencias y trade-offs:** la semilla debe insertarse en orden cronológico (lo hace y está documentado).
- **Dónde se ve:** `server/src/repositorios/preferencias.repositorio.ts`, `server/src/db/semilla.ts`.

### D-09 Catálogo de canales como tabla con llave foránea
- **Tema:** datos
- **Contexto:** la base debe rechazar canales inválidos, y agregar push debe ser fácil.
- **Alternativas consideradas:**
  - *`CHECK (canal IN (…))`:* en SQLite no se puede alterar sin recrear la tabla `preferencia` (riesgoso con la evidencia legal dentro).
  - *Sin restricción:* la base acepta basura.
  - *Tabla `canal` + FK:* agregar un canal es un `INSERT` en una migración nueva.
- **Decisión:** tabla `canal` con FK desde `preferencia`.
- **Por qué:** integridad en la base y extensión sin reconstruir tablas (verificado: push son 3 líneas, ver GUIA-EXTENSION.md).
- **Consecuencias y trade-offs:** la lista de canales vive en el código (`CANALES`) y en la base (catálogo); la guía explica mantener ambas, y la FK falla de inmediato si se olvida la migración.
- **Dónde se ve:** `server/src/db/conexion.ts`, `shared/src/canales.ts`.

### D-10 Triggers que impiden modificar o borrar la bitácora
- **Tema:** seguridad
- **Contexto:** la bitácora es prueba legal; un UPDATE accidental (script de soporte, bug) la invalidaría.
- **Alternativas consideradas:**
  - *Confiar en la disciplina del código:* frágil.
  - *Permisos de base de datos por rol:* lo ideal en PostgreSQL; SQLite no tiene roles.
  - *Triggers `RAISE(ABORT)`:* la base misma se protege.
- **Decisión:** triggers `preferencia_sin_actualizar` y `preferencia_sin_borrar`.
- **Por qué:** la garantía vive en el dato, no en cada programa que lo toque.
- **Consecuencias y trade-offs:** la supresión (trámite aparte) necesitará un procedimiento explícito que desactive el trigger con registro y autorización.
- **Dónde se ve:** `server/src/db/conexion.ts`; prueba en `server/test/dominio.test.ts`.

### D-11 Migraciones versionadas con `PRAGMA user_version`
- **Tema:** datos
- **Contexto:** el esquema va a evolucionar (push, políticas por marca) en bases que ya tienen datos.
- **Alternativas consideradas:**
  - *`CREATE TABLE IF NOT EXISTS` sin versiones:* no sirve para alterar.
  - *Herramienta externa (Knex, Flyway):* otra dependencia para una migración.
  - *Arreglo de migraciones + `user_version`:* unas 15 líneas, transaccional e idempotente.
- **Decisión:** `MIGRACIONES[]`; cada una se aplica una vez, en una transacción.
- **Por qué:** es suficiente y lo entiende alguien que recién llega ("agrega, nunca edites").
- **Consecuencias y trade-offs:** no hay migraciones "hacia atrás" (ni deben existir sobre evidencia legal).
- **Dónde se ve:** `server/src/db/conexion.ts`.

### D-12 Token guardado como SHA-256 y buscado por hash
- **Tema:** seguridad
- **Contexto:** el token da acceso sin contraseña a los datos de una persona.
- **Alternativas consideradas:**
  - *Token en claro:* una copia de la base filtrada entrega 420.000 enlaces válidos.
  - *bcrypt/argon2:* pensados para contraseñas de baja entropía; son lentos y no permiten búsqueda indexada.
  - *HMAC con secreto (pepper):* más fuerte si se filtra solo la base, pero exige gestionar un secreto.
  - *SHA-256:* el token tiene unos 119 bits de entropía; no se puede invertir por fuerza bruta y permite el índice único.
- **Decisión:** SHA-256 en `contacto.token_hash` (UNIQUE) y validación de formato antes de consultar.
- **Por qué:** máxima protección práctica sin secretos que administrar en un corte sin servicios externos.
- **Consecuencias y trade-offs:** si algún día los tokens fueran cortos, habría que pasar a HMAC.
- **Dónde se ve:** `server/src/dominio/token.ts`, `ContactosRepositorio.buscarPorTokenHash()`.

### D-13 Enmascarar los datos personales en el servidor y responder con un esquema de lista blanca
- **Tema:** seguridad
- **Contexto:** Ley 1581 (cada respuesta expone solo lo necesario), el 18 % abre correos reenviados y el enlace no exige autenticación.
- **Alternativas consideradas:**
  - *Devolver todo y enmascarar en el cliente:* el dato completo igual viaja y queda en las herramientas de red y en las cachés.
  - *No mostrar nada:* la persona no puede reconocer su suscripción.
  - *Enmascarar en el servidor:* primer nombre, `la***@dominio`, `*******821`.
- **Decisión:** `construirVista()` arma la respuesta campo por campo, y el esquema de respuesta de Fastify tiene `additionalProperties: false`.
- **Por qué:** el dato completo nunca sale del servidor; si mañana alguien agrega un campo a la entidad, el esquema lo descarta.
- **Consecuencias y trade-offs:** el formulario no puede precargar el celular completo para editarlo (se escribe uno nuevo), lo que de paso es más seguro.
- **Dónde se ve:** `server/src/dominio/vista.ts`, `server/src/dominio/enmascarar.ts`, `server/src/http/rutas-preferencias.ts`.

### D-14 Límite de tasa por token, con un techo alto por IP
- **Tema:** seguridad / rendimiento
- **Contexto:** **causa raíz del incidente**: 20/min por IP bloqueó a personas detrás de la misma IP de su operador móvil. Se esperan 900/min, muchas desde IP compartidas.
- **Alternativas consideradas:**
  - *Por IP, como la 2.3:* repite el incidente.
  - *Sin límite:* expone al abuso de un enlace concreto.
  - *`@fastify/rate-limit`:* una sola clave por regla; necesito dos políticas con semántica distinta y respuestas en el formato del contrato.
  - *Solo en el gateway:* el gateway actual no conoce el token; lo recomiendo como evolución.
  - *Por token + techo por IP:* protege cada enlace (20/min deja mucho margen a una persona real) sin castigar a quien comparte IP. El techo de 1.200/min por IP está por encima del pico **total**.
- **Decisión:** dos limitadores: `porToken` 20/min y `porIp` 1.200/min, con `Retry-After`.
- **Por qué:** con los datos del enunciado, la identidad correcta es el enlace, no la red.
- **Consecuencias y trade-offs:** una IP abusiva puede hacer hasta 1.200/min, que el servidor soporta con holgura. Hay prueba de regresión del caso CGNAT.
- **Dónde se ve:** `server/src/http/limitador.ts`, `server/src/http/rutas-preferencias.ts`; `server/test/seguridad.test.ts`.

### D-15 Limitador de ventana fija en memoria, detrás de una interfaz
- **Tema:** patrón
- **Contexto:** "sin servicios externos" y una sola instancia en esta prueba.
- **Alternativas consideradas:**
  - *Redis:* correcto con varias instancias, pero es un servicio externo.
  - *Ventana deslizante o token bucket:* más precisos; más memoria o más lógica.
  - *Ventana fija:* O(1), con purga perezosa y sin timers.
- **Decisión:** `LimitadorVentanaFija` que implementa la interfaz `Limitador`.
- **Por qué:** la precisión extra no aporta para frenar abuso; la interfaz deja el cambio a Redis sin tocar las rutas.
- **Consecuencias y trade-offs:** ráfagas de hasta 2× en el borde de la ventana (R-12); con varias instancias el límite es por instancia (R-06).
- **Dónde se ve:** `server/src/http/limitador.ts`.

### D-16 Registros estructurados sin datos personales, IP ni token
- **Tema:** seguridad / operación
- **Contexto:** "Los registros no contienen datos personales ni el token". Fastify registra por defecto la URL, que contiene el token.
- **Alternativas consideradas:**
  - *Registro por defecto con `redact`:* la URL completa es un string; enmascarar partes es frágil.
  - *Registrar la IP con hash:* en Colombia la IP puede ser dato personal, y no hace falta para operar.
  - *Una línea controlada por solicitud:* `metodo`, `ruta` como **patrón** (`/:token`), `estado`, `duracion_ms`, `tok` (8 hexadecimales del hash).
- **Decisión:** desactivar el registro automático (`LogController`), serializadores `req`/`res` vacíos y eventos de negocio explícitos (`preferencias_registradas`, `solicitud_invalida`, `limite_excedido`).
- **Por qué:** lo que no se escribe no se puede filtrar; los eventos de negocio solo salen cuando el hecho ocurre (lección del incidente).
- **Consecuencias y trade-offs:** sin IP, investigar abuso exige los conteos del gateway; es aceptable.
- **Dónde se ve:** `server/src/app.ts`; prueba "ninguna línea contiene…" en `server/test/seguridad.test.ts`.

### D-17 Cabeceras de seguridad propias y CSP estricta
- **Tema:** seguridad
- **Contexto:** la página muestra datos personales y maneja un token en la URL.
- **Alternativas consideradas:**
  - *`@fastify/helmet`:* cómodo, pero sus valores por defecto no son los que quiero (CSP con `'unsafe-inline'` en estilos, por ejemplo) y es otra dependencia.
  - *Sin cabeceras:* expone a clickjacking, filtración por Referer y XSS.
  - *Hook propio, revisable en un archivo.*
- **Decisión:** CSP `default-src 'none'` con `'self'` para script, estilo y conexión, `frame-ancestors 'none'`, `Referrer-Policy: no-referrer`, `nosniff`, `X-Robots-Tag: noindex`, y `Cache-Control: no-store` en el API.
- **Por qué:** `no-referrer` evita que el token salga a terceros. La CSP mantiene el criterio que bloqueó el widget de chat el 3 de diciembre (L16): ningún tercero ejecuta código junto a datos personales.
- **Consecuencias y trade-offs:** no se pueden agregar widgets de terceros sin una decisión explícita; no hay estilos en línea.
- **Dónde se ve:** `server/src/http/seguridad.ts`, `client/index.html`.

### D-18 Errores del framework traducidos al contrato
- **Tema:** diseño
- **Contexto:** "Errores con cuerpo `{ codigo, mensaje }`, sin detalles internos".
- **Alternativas consideradas:**
  - *Errores por defecto de Fastify:* exponen `code` interno y mensajes en inglés.
  - *Manejador central:* 400 → `{ errores }`, 413/415/503 → `{ codigo, mensaje }`, y cualquier otro error → 500 genérico, registrando el stack sin datos personales.
- **Decisión:** `setErrorHandler` + `setNotFoundHandler`; se quita el parser `text/plain` para que todo lo que no sea JSON sea 415. Protección contra *prototype pollution* activa (por defecto en Fastify), con su prueba.
- **Por qué:** el cliente decide la vista por `codigo` estable, y nunca se filtra SQL ni stack.
- **Consecuencias y trade-offs:** ninguna relevante.
- **Dónde se ve:** `server/src/app.ts`, `server/src/http/errores.ts`.

### D-19 El cliente envía el estado completo y el servidor calcula la diferencia (POST idempotente)
- **Tema:** diseño
- **Contexto:** "Si la solicitud no cambia el estado de un canal, no se registra nada", y el cliente debe poder reintentar ante 429 o cortes de red.
- **Alternativas consideradas:**
  - *El cliente envía solo lo que cambió:* depende de que el cliente sepa el estado real (puede estar desactualizado) y un reintento podría aplicar dos veces.
  - *PATCH por canal:* más llamadas y no cabe en el contrato.
  - *Estado completo + diferencia en el servidor dentro de una transacción.*
- **Decisión:** el formulario siempre envía los 3 canales. El servicio lee el estado dentro de `BEGIN IMMEDIATE` y registra solo los cambios.
- **Por qué:** el servidor es la autoridad, y repetir la solicitud es seguro (idempotente), lo que habilita los reintentos (D-25).
- **Consecuencias y trade-offs:** el cuerpo pesa unos bytes más.
- **Dónde se ve:** `PreferenciasServicio.actualizar()`, `FormularioPreferencias.tsx`; prueba "es idempotente".

### D-20 La regla del celular se evalúa sobre el estado final y la revocatoria nunca exige datos
- **Tema:** diseño
- **Contexto:** "SMS y WhatsApp solo pueden **quedar** activos con celular válido" y "darse de baja debe ser tan fácil como autorizar".
- **Alternativas consideradas:**
  - *Deshabilitar las casillas sin celular:* los controles deshabilitados no se descubren con lector de pantalla y no dicen por qué.
  - *Exigir celular siempre que el contacto tenga SMS:* bloquearía bajas.
  - *Validar solo las activaciones contra "celular nuevo o ya registrado".*
- **Decisión:** error en `celular` si se pide `sms` o `whatsapp: true` sin celular válido. La baja de todo ignora el celular escrito.
- **Por qué:** cumple la regla sin poner obstáculos a la revocatoria.
- **Consecuencias y trade-offs:** ninguna.
- **Dónde se ve:** `shared/src/validacion.ts`; prueba "darse de baja ignora un celular mal escrito".

### D-21 Mismo origen: el servidor sirve el cliente compilado
- **Tema:** arquitectura
- **Contexto:** CSP estricta y pocas piezas móviles.
- **Alternativas consideradas:**
  - *Cliente en otro host o CDN + CORS:* más configuración, más superficie y `connect-src` hacia otro origen.
  - *SSR (Next.js):* innecesario para una pantalla, y suma un servidor de render.
  - *Fastify sirve `client/dist`:* un proceso, un puerto, `'self'` en todas partes.
- **Decisión:** `@fastify/static`, con caché inmutable para `/assets/*` (nombres con hash) y `no-cache` para `index.html`.
- **Por qué:** sin CORS y con despliegues que se reflejan de inmediato.
- **Consecuencias y trade-offs:** en producción conviene un CDN delante; el diseño de caché ya lo soporta.
- **Dónde se ve:** `server/src/app.ts`.

### D-22 React 19 + Vite para el cliente
- **Tema:** stack
- **Contexto:** una pantalla con varios estados, que otra persona debe extender, y un 70 % de uso desde el celular.
- **Alternativas consideradas:**
  - *TypeScript sin framework:* el bundle más liviano, pero el manejo de estados y foco a mano es más frágil y menos familiar.
  - *Preact:* unos 4 KB, compatible con React; buena opción si el peso resulta crítico (R-11).
  - *Angular:* demasiado para una pantalla.
  - *React + Vite:* el ecosistema más conocido, con Testing Library y build rápido.
- **Decisión:** React 19 + Vite 8.
- **Por qué:** facilita que cualquiera del equipo extienda la pantalla.
- **Consecuencias y trade-offs:** 73 KB gzip de JavaScript (medido); queda la vía a Preact sin reescribir.
- **Dónde se ve:** `client/`.

### D-23 Estados de pantalla como unión discriminada (máquina de estados)
- **Tema:** patrón
- **Contexto:** la pantalla pasa por cargando, enlace inválido, vencido, error y listo, y el formulario por guardando, errores y confirmación.
- **Alternativas consideradas:**
  - *Varios booleanos (`isLoading`, `isError`…):* permiten estados imposibles.
  - *React Query o SWR:* caché y revalidación que esta pantalla no necesita; otra dependencia.
  - *Unión `{ fase: … }`:* TypeScript obliga a manejar cada fase.
- **Decisión:** `EstadoPantalla` en `usePreferencias`.
- **Por qué:** hace imposible "cargando y con error a la vez".
- **Consecuencias y trade-offs:** ninguna relevante.
- **Dónde se ve:** `client/src/hooks/usePreferencias.ts`, `client/src/App.tsx`.

### D-24 Solo un 201 produce confirmación, con el estado devuelto por el servidor
- **Tema:** diseño
- **Contexto:** **causa contribuyente del incidente**: la 2.3 emitía "guardadas" con 429 y 400.
- **Alternativas consideradas:**
  - *Mostrar éxito con base en lo que el formulario envió:* es una mentira posible.
  - *Resultado explícito por código y confirmación con los datos de la respuesta.*
- **Decisión:** `ResultadoApi` (ok, validacion, no_encontrado, vencido, limite, error). Una respuesta 200 que no es JSON también es error.
- **Por qué:** es imposible mostrar "listo" sin que el servidor lo haya registrado.
- **Consecuencias y trade-offs:** ninguna.
- **Dónde se ve:** `client/src/api/clientePreferencias.ts`; pruebas "regresión del incidente".

### D-25 Reintentos automáticos ante 429, 503 y fallo de red, respetando `Retry-After` hasta 5 s
- **Tema:** diseño
- **Contexto:** muchas conexiones móviles inestables y picos tras los envíos.
- **Alternativas consideradas:**
  - *Sin reintentos:* la persona ve un error que se habría resuelto solo.
  - *Reintentos infinitos:* "guardando…" eterno.
  - *Dos reintentos con `Retry-After` o backoff exponencial; si piden esperar más de 5 s, avisar de inmediato.*
- **Decisión:** la última opción, solo porque el POST es idempotente (D-19).
- **Por qué:** recupera los fallos transitorios sin engañar a la persona.
- **Consecuencias y trade-offs:** la peor espera son ~10 s más el tiempo máximo por intento.
- **Dónde se ve:** `client/src/api/clientePreferencias.ts`.

### D-26 Token: se quita de la URL y se guarda en `sessionStorage`
- **Tema:** seguridad
- **Contexto:** el token en la barra de direcciones se copia, se reenvía y queda en capturas.
- **Alternativas consideradas:**
  - *Dejarlo en la URL:* recargar funciona, pero queda expuesto.
  - *`localStorage`:* persiste indefinidamente en dispositivos compartidos.
  - *Cookie fijada por el servidor tras redirigir:* robusto, pero exige un endpoint más y manejo de CSRF.
  - *Quitarlo de la URL + `sessionStorage`:* vive solo en la pestaña y recargar funciona.
- **Decisión:** `history.replaceState` + `sessionStorage`.
- **Por qué:** reduce la exposición sin endpoints nuevos ("no se esperan más endpoints").
- **Consecuencias y trade-offs:** un XSS podría leerlo; mitigado con la CSP estricta y sin scripts de terceros.
- **Dónde se ve:** `client/src/lib/token.ts`.

### D-27 "Darme de baja de todo" sin diálogo de confirmación
- **Tema:** diseño
- **Contexto:** "la revocatoria debe ser tan fácil como autorizar".
- **Alternativas consideradas:**
  - *Modal "¿seguro?":* un paso más que autorizar; es un patrón oscuro ante la ley.
  - *Botón directo, confirmación posterior y posibilidad de reactivar.*
- **Decisión:** una sola acción. El mensaje dice "puedes volver a activarlos aquí" y el formulario sigue disponible.
- **Por qué:** es un requisito legal, no una preferencia de UX.
- **Consecuencias y trade-offs:** una baja por error se corrige reactivando, lo que queda como otro evento con su política.
- **Dónde se ve:** `FormularioPreferencias.tsx`.

### D-28 Accesibilidad: controles nativos, resumen de errores, foco gestionado y `aria-disabled`
- **Tema:** diseño
- **Contexto:** WCAG 2.2 AA, 360 px, y Chrome, Edge y Firefox.
- **Alternativas consideradas:**
  - *Interruptores personalizados (`div role=switch`):* más trabajo, más riesgo y teclado a mano.
  - *`disabled` durante el envío:* el botón pierde el foco y el lector de pantalla pierde el contexto.
  - *Casillas nativas con `label` + `aria-describedby`, resumen de errores enfocable con enlaces a los campos, foco al título al cambiar de vista y a la confirmación al guardar, `aria-disabled` + candado contra doble envío, `role=status` para el éxito y `role=alert` para el error, `autocomplete="tel-national"` (1.3.5), áreas de 44 px (2.5.8), foco visible (2.4.7/2.4.11), sin bloquear el zoom.*
- **Decisión:** la última opción.
- **Por qué:** lo nativo es accesible por defecto en los tres navegadores.
- **Consecuencias y trade-offs:** ninguna.
- **Dónde se ve:** `client/src/componentes/*`, `client/src/estilos.css`.

### D-29 Pruebas del servidor con `inject()` y SQLite en memoria; reloj inyectado
- **Tema:** pruebas
- **Contexto:** las pruebas deben ser rápidas, deterministas y con un solo comando. Hay reglas que dependen del tiempo (30 días, ventanas).
- **Alternativas consideradas:**
  - *Supertest contra un puerto real:* más lento y con puertos que pueden chocar.
  - *Fake timers globales:* frágiles con código asíncrono.
  - *`app.inject()` + base `:memory:` por prueba + `RelojManual`.*
- **Decisión:** la última opción; 73 pruebas en unos 0,4 s.
- **Por qué:** cada prueba es independiente y el vencimiento se prueba "al milisegundo".
- **Consecuencias y trade-offs:** `inject()` no pasa por la pila TCP; eso lo cubre la medición de rendimiento con conexiones reales.
- **Dónde se ve:** `server/test/`, `server/src/reloj.ts`.

### D-30 Pruebas del cliente: Testing Library + `fetch` simulado a nivel global
- **Tema:** pruebas
- **Contexto:** probar la pantalla como la usa una persona, incluido el cliente HTTP real.
- **Alternativas consideradas:**
  - *MSW:* simula a nivel de red con elegancia, pero es otra dependencia y configuración.
  - *Simular el módulo del cliente HTTP:* deja sin probar la traducción de códigos.
  - *Stub de `fetch` con colas de respuestas, consultando por rol y nombre accesible.*
- **Decisión:** la última opción; las esperas de reintento se inyectan como instantáneas.
- **Por qué:** prueba de punta a punta del cliente sin red, y las consultas por rol validan de paso la accesibilidad.
- **Consecuencias y trade-offs:** no corre en un navegador real (ver "Qué no probé").
- **Dónde se ve:** `client/src/test/`.

### D-31 Revisión automática de accesibilidad con axe-core en jsdom
- **Tema:** pruebas
- **Contexto:** la sección 7 pide una revisión automática de la pantalla.
- **Alternativas consideradas:**
  - *Playwright + `@axe-core/playwright`:* navegador real (incluye contraste), pero descarga navegadores de cientos de MB.
  - *Lighthouse CI o pa11y:* necesitan Chrome y un servidor levantado.
  - *axe-core sobre jsdom* en cada estado (cargando, listo, errores, confirmación, error, vencido), con las etiquetas WCAG 2.0/2.1/2.2 A/AA + best-practice, usando el `lang` y el `<title>` del `index.html` real.
- **Decisión:** axe-core en jsdom, dentro de `npm test` (y aparte con `npm run a11y`).
- **Por qué:** corre en segundos con el mismo comando, sin descargas.
- **Consecuencias y trade-offs:** jsdom no calcula el contraste; lo verifiqué a mano y queda como pendiente (R-10).
- **Dónde se ve:** `client/src/test/accesibilidad.test.tsx`.

### D-32 Medición de rendimiento con un generador propio que calcula el p95 exacto
- **Tema:** pruebas / rendimiento
- **Contexto:** hay que demostrar p95 ≤ 250 ms (POST) y ≤ 150 ms (GET) con 50 concurrentes.
- **Alternativas consideradas:**
  - *autocannon:* muy bueno, pero reporta p97,5 y p99, **no p95**.
  - *k6 o JMeter:* binarios externos.
  - *Generador en Node con 50 trabajadores y fetch keep-alive.*
- **Decisión:** `server/perf/carga.ts` con la app real, SQLite **en disco**, 6.000 contactos sintéticos y POST que **siempre escriben** (peor caso). Falla si no cumple.
- **Por qué:** mide exactamente lo que se pide.
- **Consecuencias y trade-offs:** el generador corre en el mismo proceso, lo que hace la medición conservadora. Resultado en dos corridas: GET p95 de 9–16 ms y POST p95 de 21–37 ms (varía con la carga del equipo); en ambos casos muy por debajo de 150 y 250 ms. El techo por IP se levanta en la medición porque todo sale de 127.0.0.1; el limitador igual se ejecuta.
- **Dónde se ve:** `server/perf/carga.ts`, `npm run perf`.

### D-33 Configuración por variables de entorno con valores seguros por defecto
- **Tema:** operación
- **Contexto:** debe correr sin configurar nada y replicarse en 13 marcas.
- **Alternativas consideradas:**
  - *Valores fijos en el código:* obliga a tocar código por marca.
  - *Archivo de configuración por marca:* lo correcto a mediano plazo.
  - *Variables de entorno tipadas en un solo módulo.*
- **Decisión:** `cargarConfiguracion(entorno)`, inyectable en pruebas.
- **Por qué:** es lo mínimo que permite variar marca, límites y base sin tocar código.
- **Consecuencias y trade-offs:** la política vigente sigue fija en el código (M-02).
- **Dónde se ve:** `server/src/config.ts`.

### D-34 El servidor se ejecuta con `tsx` (sin paso de compilación)
- **Tema:** operación
- **Contexto:** que `npm start` funcione en cualquier equipo con el menor número de pasos.
- **Alternativas consideradas:**
  - *Compilar con `tsc` a `dist/`:* lo correcto en producción; un paso más y resolución de módulos ESM más estricta.
  - *TypeScript nativo de Node (type stripping):* no procesa código dentro de `node_modules`, y el paquete `shared` llega por ahí.
  - *tsx.*
- **Decisión:** tsx, con typecheck aparte (`npm run typecheck`).
- **Por qué:** simplicidad para la prueba.
- **Consecuencias y trade-offs:** deuda registrada (R-15): para producción, compilar con esbuild.
- **Dónde se ve:** `server/package.json`.

### D-35 Versiones actuales de las dependencias
- **Tema:** stack
- **Contexto:** hoy (diciembre de 2026) las versiones estables son Node 26, TypeScript 7, Vite 8, Vitest 5, React 19.3 y Fastify 5.12.
- **Alternativas consideradas:**
  - *Fijar versiones antiguas conocidas:* más historia, pero con deprecaciones y parches pendientes.
  - *Usar las actuales y resolver sus deprecaciones* (p. ej. reemplacé `disableRequestLogging` por `LogController`).
- **Decisión:** las actuales, con `package-lock.json`.
- **Por qué:** es un proyecto nuevo que será la base de 14 marcas.
- **Consecuencias y trade-offs:** R-14.
- **Dónde se ve:** `package.json` de cada paquete.

### D-36 Commits pequeños por capa y por tipo
- **Tema:** proceso
- **Contexto:** "la historia de commits se revisa".
- **Alternativas consideradas:**
  - *Un commit grande al final:* imposible de revisar.
  - *Commits por capa con prefijos convencionales (`feat`, `test`, `perf`, `docs`).*
- **Decisión:** la segunda; cada commit deja el repositorio compilando.
- **Por qué:** se puede seguir el razonamiento en orden.
- **Consecuencias y trade-offs:** ninguna.
- **Dónde se ve:** `git log`.

### D-37 Verifiqué la guía de extensión aplicándola
- **Tema:** proceso
- **Contexto:** "GUIA-EXTENSION.md permite extender el corte sin ayuda".
- **Alternativas consideradas:**
  - *Escribirla sin probarla:* puede omitir pasos.
  - *Aplicar los pasos en un worktree temporal y comparar.*
- **Decisión:** la apliqué. Agregar push son **3 líneas de producción**, el typecheck pasa, axe sigue en 0 y fallan exactamente las 7 pruebas que esperaban 3 canales, todas listadas en la guía.
- **Por qué:** una guía que no se probó no es evidencia.
- **Consecuencias y trade-offs:** ninguna; el worktree se descartó.
- **Dónde se ve:** GUIA-EXTENSION.md §5.

### D-38 Lo que decidí NO hacer
- **Tema:** otro
- **Contexto:** el enunciado pide un solo corte vertical, sin endpoints extra, sin autenticación real y sin nube.
- **Alternativas consideradas:** construir cada uno de estos puntos frente a dejarlo documentado.
- **Decisión:** **no** construí:
  - endpoint para reenviar un enlace vencido;
  - verificación OTP del celular;
  - endpoint de salud;
  - Docker;
  - CI;
  - ESLint y Prettier;
  - internacionalización;
  - telemetría RUM;
  - tema por marca;
  - historial de celulares.
- **Por qué:** cada uno es un endpoint, servicio o pantalla adicional, o no cambia la evaluación del corte. Quedan en RIESGOS.md con su plan.
- **Consecuencias y trade-offs:** ver "Si tuviera más tiempo".
- **Dónde se ve:** RIESGOS.md.

## Qué probé, qué no y por qué

**Probé (automatizado, `npm test`, 148 pruebas):**

- **Reglas de negocio** (servidor): registro con fecha, origen y versión; no registrar sin cambio; baja de todo; SMS/WhatsApp con celular; política vigente para activar y libre para revocar; atomicidad (un celular inválido no deja cambios a medias); idempotencia; historial conservado.
- **Contrato:** 200/201/400/404/410/413/415/429/500 con sus cuerpos exactos; 3 canales siempre en orden; enmascarado; aislamiento entre marcas; vencimiento exacto a los 30 días.
- **Seguridad:** cabeceras, ningún registro contiene token, nombre, correo, celular ni IP; *prototype pollution*; token guardado como hash; bitácora inmodificable; la base rechaza canales y celulares inválidos.
- **Incidente (regresión):** muchas personas desde una misma IP no se bloquean entre sí; el cliente reintenta los 429 y **nunca** confirma sin 201.
- **Cliente:** estados de carga, inválido, vencido, error y reintento; validación idéntica a la del servidor; cuerpo enviado; foco; doble toque; token retirado de la URL.
- **No funcional:** **accesibilidad** con axe-core en 6 estados (0 violaciones) y **rendimiento** con `npm run perf` (p95 GET 9–16 ms y POST 21–37 ms en dos corridas).
- **Manual:** arranqué `npm start` y verifiqué por HTTP real el HTML con su CSP, los assets con caché inmutable, GET, POST y 410, y que los registros salen sin datos personales.

**No probé (y por qué):**

- **Contraste de color y render en Chrome, Edge y Firefox reales a 360 px:** jsdom no tiene motor de render. Los contrastes están calculados a mano en `estilos.css`. Siguiente paso: Playwright + axe en los tres navegadores (R-10).
- **Lector de pantalla real** (NVDA, TalkBack): requiere prueba manual con dispositivos.
- **Varias instancias o procesos escribiendo a la vez:** fuera del alcance (una instancia); el diseño usa `BEGIN IMMEDIATE` y `busy_timeout` para ese caso.
- **Carga sostenida de 900/min durante horas o picos de 14 marcas:** la medición demuestra ~4.300 POST/s en ráfaga, muy por encima de 15/s, pero no es una prueba de resistencia.
- **Integración con `sms-sync`:** no existe en este repositorio.

## Lo que dejé fuera y por qué

- **Reenvío de enlace vencido y `List-Unsubscribe`:** requieren un endpoint nuevo y la plataforma de correo (R-03).
- **OTP para el celular nuevo:** requiere un proveedor de SMS (servicio externo) (R-01).
- **Historial de cambios de celular** (R-02): decidí priorizar la bitácora de preferencias, que es lo que pidió la SIC.
- **Políticas, canales y tema por marca** (M-02, M-03, M-04): el enunciado pide una sola marca; dejé los puntos de extensión.
- **Docker, CI, ESLint y Prettier:** no cambian la solución y el tiempo era limitado; el typecheck estricto cubre buena parte de lo que aportaría el lint.

## Si tuviera más tiempo

1. **Playwright** con axe en Chrome, Edge y Firefox, a 360 px y con zoom al 200 %, en CI.
2. **Outbox de revocatorias** hacia `sms-sync` y verificación de la lista de supresión justo antes de cada envío: es la recomendación principal del incidente.
3. Endpoint "envíenme un enlace nuevo" y cabecera `List-Unsubscribe` de un clic.
4. **PostgreSQL** con el mismo esquema y permisos por rol en lugar de triggers; limitador en Redis o en el gateway por token.
5. Configuración multi-marca (marca por dominio, políticas y canales por marca, tema con contraste validado en CI).
6. Exportación de evidencia para la SIC por marca y lista de contactos.
7. Compilar el servidor con esbuild, imagen Docker, CI con `npm run verificar`, `npm audit` y Dependabot.
8. Telemetría RUM con eventos `preferencias_guardadas` y `preferencias_no_guardadas`, y alerta sobre la proporción de 429.
