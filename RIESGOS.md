# Registro de riesgos técnicos

**Autor:** Georgio · **Alcance:** el corte vertical entregado y su réplica en las otras 13 marcas de Pulso Comunicaciones.

**Escala.**
- **Probabilidad:** Alta (es esperable que ocurra) · Media (puede ocurrir) · Baja (poco probable).
- **Impacto:** Alto (exposición legal, fuga de datos o pérdida de revocatorias) · Medio (degradación o retrabajo importante) · Bajo (molestia menor).
- **Estado:** ✅ mitigado en el corte · 🟡 mitigado en parte · ⏳ pendiente (con plan).

## A. Riesgos del corte

| ID | Riesgo | Prob. | Impacto | Mitigación | Estado |
|---|---|---|---|---|---|
| R-01 | **Enlace reenviado (18 % de las aperturas):** un tercero ve la suscripción y puede cambiar preferencias o el celular del titular | Alta | Medio | ✅ Datos **enmascarados en el servidor** (primer nombre, `la***@…`, `*******821`). ✅ Aviso "Si no eres Laura, no cambies nada". ✅ Token que vence a los 30 días. ⏳ Verificar el **celular nuevo con un código (OTP)** antes de activar SMS/WhatsApp, y avisar al titular por correo de cada cambio | 🟡 |
| R-02 | **El celular cambia sin historial:** se actualiza en el lugar, así que no queda registro de qué número estaba autorizado en cada momento | Media | Medio | ⏳ Agregar la tabla `contacto_celular_historial` (append-only como `preferencia`) o una copia del número en cada evento de SMS/WhatsApp | ⏳ |
| R-03 | **El token vencido impide revocar:** quien abre un correo de hace más de 30 días ve "enlace vencido" y no puede darse de baja desde ahí. La revocatoria debe ser tan fácil como autorizar | Media | Alto | ✅ La vista de enlace vencido explica qué hacer. ⏳ Botón "envíenme un enlace nuevo" (endpoint nuevo, fuera del alcance) y cabecera `List-Unsubscribe` de un clic (RFC 8058) en cada correo, para dar de baja sin depender del token | 🟡 |
| R-04 | **El token viaja en la URL** y puede filtrarse por el historial, la cabecera Referer, los registros de proxies o capturas de pantalla | Media | Medio | ✅ `Referrer-Policy: no-referrer` (cabecera y meta). ✅ El cliente lo **retira de la barra de direcciones** y lo guarda solo en `sessionStorage`. ✅ No aparece en registros (solo un resumen de 8 hexadecimales). ✅ En la base se guarda **SHA-256**, nunca en claro. ✅ El GET no modifica nada, así que los escáneres de enlaces de los correos (que abren el link) no pueden cambiar preferencias | ✅ |
| R-05 | **Revocatorias que no llegan a tiempo a SMS:** `sms-sync` exporta por lotes. Una baja registrada después de la exportación pero antes del envío no se respeta | Alta | Alto | ⏳ Fuera del corte, y es la lección del incidente: patrón outbox o eventos para revocatorias + verificación de la lista de supresión justo antes de cada envío. El API ya deja cada cambio como evento con fecha, listo para publicarse | ⏳ |
| R-06 | **Limitador en memoria:** con varias instancias, cada una cuenta por separado y el límite real se multiplica; un reinicio lo pone en cero | Alta (al escalar) | Bajo | ✅ La interfaz `Limitador` permite cambiar a un almacén compartido sin tocar las rutas. ⏳ Al pasar a varias instancias: Redis o mover el límite **por token** al gateway. **Nunca volver a un límite bajo por IP** (INCIDENTE.md) | 🟡 |
| R-07 | **SQLite en un solo nodo:** un solo escritor, sin alta disponibilidad ni réplicas | Media | Alto | ✅ WAL + `busy_timeout` + transacciones cortas. Medido: **≈4.300 POST/s** con p95 de 21 ms frente a 15/s de pico. ✅ Patrón repositorio y migraciones versionadas: pasar a PostgreSQL es reimplementar 2 repositorios con el mismo esquema | 🟡 |
| R-08 | **Cambio de política (v3 → v4)** con la página abierta: la persona intenta activar y recibe un error | Baja | Bajo | ✅ Mensaje claro ("La política cambió. Recarga la página"). ✅ La revocatoria nunca se bloquea por la versión | ✅ |
| R-09 | **Validación distinta en cliente y servidor** con el tiempo, si alguien duplica reglas | Media | Medio | ✅ Una sola función en `@pulso/shared` que usan ambos, con 33 pruebas propias | ✅ |
| R-10 | **Contraste de color sin verificación automática:** axe en jsdom no calcula el contraste | Media | Medio | ✅ Contrastes calculados y anotados en `estilos.css` (todos ≥ 4,5:1 para texto y ≥ 3:1 para bordes). ⏳ Playwright + `@axe-core/playwright` en Chrome, Edge y Firefox reales, a 360 px | 🟡 |
| R-11 | **Peso del JavaScript en móviles con mala señal:** 73 KB gzip (React) | Media | Bajo | ✅ Una sola petición de JS y CSS con caché inmutable; `index.html` revalida. ⏳ Si las métricas reales lo piden: Preact (unos 4 KB) sin cambiar los componentes | 🟡 |
| R-12 | **Ventana fija del limitador:** permite hasta 2× el máximo justo en el borde entre ventanas | Baja | Bajo | Aceptado: el objetivo es frenar abuso, no medir con precisión. La alternativa es una ventana deslizante si hiciera falta | ✅ |
| R-13 | **Suposición de zona horaria** en las fechas de la sección 4.1 (UTC-5) | Baja | Medio | ✅ Documentado (S-01). Si es falso, solo cambia la función `horaColombia` de la semilla; los eventos nuevos se guardan en UTC | ✅ |
| R-14 | **Dependencias recientes** (Node 26, TypeScript 7, Vite 8, Vitest 5) con poca historia en producción | Media | Medio | ✅ `package-lock.json` versionado. ⏳ `npm audit` y Dependabot en CI; para producción, fijar Node LTS en `.nvmrc` y en la imagen | 🟡 |
| R-15 | **El servidor ejecuta TypeScript con `tsx`** en vez de JavaScript compilado | Media | Bajo | ⏳ Para producción: compilar con esbuild/tsc a `dist/` y ejecutar `node dist/server.js` (el typecheck ya corre limpio) | ⏳ |

## B. Riesgos de llevar el corte a las otras 13 marcas

| ID | Riesgo | Prob. | Impacto | Mitigación | Estado |
|---|---|---|---|---|---|
| M-01 | **Fuga entre marcas:** un token de la marca A muestra o modifica datos de la marca B | Baja | Alto | ✅ La búsqueda por token **filtra por marca** y está probada. ⏳ Derivar la marca del dominio (`preferencias.marca.example`) y no de una variable de entorno; pruebas de aislamiento por cada marca nueva | 🟡 |
| M-02 | **Políticas distintas por marca:** cada marca tiene su versión vigente y su fecha | Alta | Alto | ⏳ Tabla `politica (marca, version, vigente_desde, url)`. Hoy `politicaVigente` es configuración global. La validación ya recibe la versión vigente por contexto, así que no cambia | ⏳ |
| M-03 | **Canales distintos por marca** (p. ej. una marca sin WhatsApp) | Media | Medio | ⏳ Configuración de canales habilitados por marca. El catálogo ya es una tabla y una lista central (GUIA-EXTENSION.md) | ⏳ |
| M-04 | **Identidad visual por marca que rompe el contraste AA** al cambiar colores | Alta | Medio | ⏳ Variables CSS de marca (ya centralizadas en `:root`) + validación automática del contraste de cada paleta en CI (R-10) | ⏳ |
| M-05 | **Migrar el historial desde la v2.3** sin perder la prueba de autorización | Alta | Alto | ⏳ Importación con origen `importacion-v2.3`, en orden cronológico, conciliando conteos por canal y por contacto antes y después. La bitácora append-only impide "corregir" datos importados sin dejar rastro | ⏳ |
| M-06 | **Picos simultáneos** si varias marcas envían a la misma hora (hasta 14 × 900/min ≈ 210/s) | Media | Medio | ✅ La capacidad medida (≈4.300 POST/s) cubre ese escenario con margen. ⏳ Base compartida en PostgreSQL (R-07) y escalar horizontalmente con un limitador compartido (R-06) | 🟡 |
| M-07 | **Solicitudes de la SIC por marca:** hay que entregar la prueba de autorización de N contactos en plazo | Alta | Alto | ✅ La bitácora tiene todo lo necesario (fecha, origen, versión). ⏳ Reporte o exportación de evidencia por marca y lista de contactos (CSV/PDF) para responder en horas | 🟡 |
| M-08 | **Roles legales:** cada marca es "Responsable" y Pulso "Encargado" del tratamiento | Media | Alto | ⏳ Contratos de transmisión de datos y separación lógica de datos por marca (no técnico, pero condiciona el diseño multi-marca) | ⏳ |
| M-09 | **Conocimiento concentrado:** otra persona del equipo tiene que extender el corte | Media | Medio | ✅ Código comentado, DECISIONES.md, GUIA-EXTENSION.md con pasos y pruebas, y una suite que falla si se rompe el contrato | ✅ |
