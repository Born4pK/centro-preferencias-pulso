# Centro de preferencias · Pulso Comunicaciones (corte vertical: Café Montaña Alta)

**Autor:** Georgio · **Prueba:** DS-FS-20261215-u3m4

Corte vertical del nuevo centro de preferencias: **API + persistencia + pantalla**. Una persona llega desde el enlace del correo (`/?t={token}`), ve a quién corresponde la suscripción (con los datos enmascarados) y puede activar o desactivar correo, SMS y WhatsApp, actualizar su celular o darse de baja de todo. Cada cambio queda en una bitácora append-only con fecha, origen y versión de la política: es la prueba de autorización que pide el Decreto 1377 de 2013.

| Documento | Contenido |
|---|---|
| [DECISIONES.md](DECISIONES.md) | Supuestos, cada decisión con sus alternativas, qué se probó y qué no, horas |
| [INCIDENTE.md](INCIDENTE.md) | Análisis del incidente del 3 de diciembre: cronología, hipótesis, causa raíz, impacto, remediación |
| [RIESGOS.md](RIESGOS.md) | Riesgos del corte y de llevarlo a las otras 13 marcas |
| [GUIA-EXTENSION.md](GUIA-EXTENSION.md) | Cómo agregar el canal push paso a paso (verificada) |

---

## Requisitos

- **Node.js 22.13 o superior** (probado con **Node 26.15**). Se usa el módulo nativo `node:sqlite`, así que no hay que compilar nada ni levantar bases de datos.
- npm 10 o superior (viene con Node).
- Sin servicios externos, sin Docker, sin variables de entorno obligatorias.

## Instalar

```bash
npm install
```

## Ejecutar

```bash
npm start
```

Compila el cliente y levanta el servidor en **http://127.0.0.1:3000**, que sirve la API y la pantalla desde el mismo origen. Al arrancar se crea `server/data/preferencias.db` y se cargan los datos de la sección 4.1 (solo si la base está vacía; para empezar de cero, borra esa carpeta).

Enlaces de prueba (los tokens de la sección 4.1):

| Contacto | Enlace | Qué se ve |
|---|---|---|
| c-1001 Laura (vigente, con celular) | http://127.0.0.1:3000/?t=tp_7Kq2mX9vB3nR8sL1wZ4c | Formulario: correo ✔, SMS ✔, WhatsApp ✘ |
| c-1003 María Fernanda (vigente, con celular) | http://127.0.0.1:3000/?t=tp_Z9xC8vB7nM6aS5dF4gH3 | Formulario: correo ✔, SMS ✘, WhatsApp ✔ |
| c-1002 Andrés (emitido hace 45 días) | http://127.0.0.1:3000/?t=tp_Q4wE6rT8yU1iO3pA5sD7 | Vista "Este enlace venció" |
| Token inexistente | http://127.0.0.1:3000/?t=tp_NoExisteNoExiste0000 | Vista "No encontramos este enlace" |

### Modo desarrollo (recarga en caliente)

En dos terminales:

```bash
npm run dev:server   # API en :3000 (tsx watch)
npm run dev:client   # Vite en :5173, que redirige /api al :3000
```

Y abre http://localhost:5173/?t=tp_7Kq2mX9vB3nR8sL1wZ4c

## Probar

| Comando | Qué hace |
|---|---|
| **`npm test`** | **Todas las pruebas automatizadas** (shared + servidor + cliente) con un solo comando |
| `npm run perf` | Medición de rendimiento: p95 de GET y POST con 50 solicitudes concurrentes; falla si no cumple |
| `npm run a11y` | Solo la revisión automática de accesibilidad (axe-core, WCAG 2.2 A/AA) |
| `npm run typecheck` | Verificación de tipos de los tres paquetes |
| `npm run verificar` | Todo lo anterior en secuencia (typecheck + pruebas + rendimiento) |

Resultados en mi equipo (Windows 11, Node 26.15). El p95 varía entre corridas según la carga del equipo: en otra corrida dio GET 15,6 ms y POST 36,9 ms, igual muy por debajo de los umbrales.

```
Pruebas:  shared 33 ✔ · servidor 73 ✔ · cliente 42 ✔  (148 en total)

Rendimiento (50 concurrentes, SQLite en disco, cada POST escribe un evento):
┌──────────┬─────────────┬──────────┬───────┬────────┬────────┬────────┬────────────┐
│ endpoint │ solicitudes │ fallidas │ req/s │ p50 ms │ p95 ms │ p99 ms │ umbral p95 │
├──────────┼─────────────┼──────────┼───────┼────────┼────────┼────────┼────────────┤
│ GET      │ 5000        │ 0        │ 8273  │ 5.3    │ 9.2    │ 13.6   │ 150 ms     │
│ POST     │ 5000        │ 0        │ 4323  │ 9.8    │ 21.0   │ 32.0   │ 250 ms     │
└──────────┴─────────────┴──────────┴───────┴────────┴────────┴────────┴────────────┘
```

## API (contrato 4.2)

```bash
# Consultar (en PowerShell usa curl.exe en vez de curl)
curl -i http://127.0.0.1:3000/api/v1/preferencias/tp_7Kq2mX9vB3nR8sL1wZ4c

# Desactivar SMS
curl -i -X POST http://127.0.0.1:3000/api/v1/preferencias/tp_7Kq2mX9vB3nR8sL1wZ4c \
  -H "content-type: application/json" \
  -d '{"canales":[{"canal":"sms","activo":false}],"version_politica":"v3"}'

# Darse de baja de todo
curl -i -X POST http://127.0.0.1:3000/api/v1/preferencias/tp_7Kq2mX9vB3nR8sL1wZ4c \
  -H "content-type: application/json" \
  -d '{"canales":[{"canal":"correo","activo":false},{"canal":"sms","activo":false},{"canal":"whatsapp","activo":false}],"version_politica":"v3"}'
```

| Código | Cuándo | Cuerpo |
|---|---|---|
| 200 / 201 | GET correcto / POST aplicado (aunque no cambie nada: es idempotente) | `{ contacto, canales, politica_vigente }`, con correo y celular **enmascarados** |
| 400 | Validación (mismas reglas que el cliente) o JSON mal formado | `{ errores: [{ campo, mensaje }] }` |
| 404 | El token no existe (o es de otra marca) | `{ codigo, mensaje }` |
| 410 | El token venció (30 días) | `{ codigo, mensaje }` |
| 413 / 415 | Cuerpo de más de 4 KB / no es JSON | `{ codigo, mensaje }` |
| 429 | Más de 20 solicitudes por minuto **para el mismo enlace** (o 1.200/min por IP); incluye `Retry-After` | `{ codigo, mensaje }` |
| 500 | Error inesperado, sin detalles internos | `{ codigo, mensaje }` |

## Configuración (opcional)

| Variable | Por defecto | Para qué |
|---|---|---|
| `PUERTO` / `HOST` | `3000` / `127.0.0.1` | Dónde escucha el servidor |
| `RUTA_BD` | `server/data/preferencias.db` | Archivo SQLite (`:memory:` para no persistir) |
| `NIVEL_REGISTRO` | `info` | `silent`, `error`, `warn`, `info`, `debug` |
| `MARCA` | `cafe-montana-alta` | Marca del despliegue (los tokens se buscan dentro de su marca) |
| `LIMITE_POR_TOKEN` / `LIMITE_POR_IP` | `20` / `1200` (por minuto) | Límites de tasa |
| `CONFIAR_EN_PROXY` | `false` | `true` solo detrás de un gateway de confianza que fije `X-Forwarded-For` |
| `SEMBRAR` | `true` | `false` para no cargar los datos de la sección 4.1 |

## Estructura

```
shared/   Contrato y reglas de validación, compartidas por cliente y servidor (fuente única de verdad)
  src/canales.ts        Catálogo de canales (la lista que se extiende para agregar push)
  src/celular.ts        Normalización y validación del celular (10 dígitos, empieza por 3)
  src/validacion.ts     validarSolicitudPreferencias(): la MISMA función en navegador y API
  src/contrato.ts       Tipos del contrato HTTP
server/   API Fastify + SQLite (node:sqlite)
  src/app.ts            Composición: base → servicio → limitadores → rutas (lo usan server, pruebas y perf)
  src/db/               Conexión, migraciones versionadas, semilla 4.1
  src/repositorios/     Acceso a datos (SQL preparado, sin SELECT *)
  src/dominio/          Reglas de negocio, token (SHA-256), enmascarado, vista pública
  src/http/             Rutas, limitador por token, cabeceras de seguridad, errores
  test/                 Contrato, reglas, seguridad, registros sin datos personales, regresión CGNAT
  perf/carga.ts         Medición de p95 con 50 concurrentes
client/   React 19 + Vite
  src/api/              Cliente HTTP: resultados explícitos y reintentos (solo 201 = guardado)
  src/componentes/      Formulario, resumen de errores, vistas de estado
  src/hooks/            Máquina de estados de la pantalla, manejo del foco
  src/test/             Flujo completo, unidades y accesibilidad (axe-core)
```
