# Guía: agregar un cuarto canal (notificaciones push) sin romper lo existente

**Autor:** Georgio · **Para:** alguien que acaba de llegar al equipo · **Tiempo estimado:** 1 a 2 horas con las pruebas.

Esta guía es una receta. Sigue los pasos **en orden**: cada uno deja el proyecto compilando y sabrás si vas bien porque el compilador y las pruebas te lo dicen.

---

## 0. Antes de empezar (10 minutos)

1. Instala y verifica que todo pasa **antes** de tocar nada:
   ```bash
   npm install
   npm run verificar      # typecheck + todas las pruebas + medición de rendimiento
   ```
   Si algo falla aquí, no es culpa tuya: avísale al equipo antes de seguir.
2. Crea una rama: `git checkout -b feat/canal-push`.
3. Lee estos tres archivos (son cortos y están comentados):
   - `shared/src/canales.ts`: la **única** lista de canales.
   - `shared/src/validacion.ts`: las reglas que comparten cliente y servidor.
   - `server/src/db/conexion.ts`: el esquema y las migraciones.

### Cómo está pensado el diseño (para que entiendas por qué los pasos son pocos)

- La lista `CANALES` en `shared` es la **fuente única**. El servidor la recorre para responder "todos los canales" y el cliente para pintar las casillas.
- En la base, `canal` es una **tabla catálogo** (con llave foránea), no un `CHECK`. Agregar un canal es **insertar una fila**, no reconstruir tablas.
- El cliente tiene un `Record<Canal, …>` de etiquetas: si agregas el canal y olvidas la etiqueta, **TypeScript no compila**. El compilador te avisa.

---

## 1. Decide la regla de negocio del canal (antes de escribir código)

SMS y WhatsApp **solo pueden quedar activos con un celular válido**. Pregúntate lo mismo para push:

> ¿Push puede activarse siempre, o solo si el contacto tiene un **dispositivo registrado** (una suscripción push del navegador o de la app)?

- **Caso A, sin requisito** (como el correo): sigue los pasos 2 a 6.
- **Caso B, requiere dispositivo:** sigue los pasos 2 a 6 **y además** el paso 7.

Si no lo sabes, **pregunta a negocio y anota la respuesta en DECISIONES.md**. Es una regla legal, no técnica: activar push sin un dispositivo no tiene sentido y no se debe "adivinar".

---

## 2. Agrega el canal al catálogo compartido

**Archivo:** `shared/src/canales.ts`

```ts
export const CANALES = ['correo', 'sms', 'whatsapp', 'push'] as const;
//                                                  ^^^^^^ SIEMPRE AL FINAL
```

⚠️ **Agrégalo al final, nunca en medio.** El orden de esta lista es el orden de la respuesta del API y de la pantalla. El cliente también traduce los errores `canales[i]` a la casilla `CANALES[i]`. Insertarlo en medio desplaza los índices.

Ahora ejecuta `npm run typecheck`. **Debe fallar** en `client/src/textos.ts`: es lo esperado y te dice qué sigue.

## 3. Agrega la etiqueta en la interfaz

**Archivo:** `client/src/textos.ts`

```ts
export const ETIQUETAS_CANAL = {
  correo: { … },
  sms: { … },
  whatsapp: { … },
  push: { nombre: 'Notificaciones push', enLista: 'notificaciones push' },
};
```

`npm run typecheck` debe pasar.

## 4. Agrega el canal a la base con una migración NUEVA

**Archivo:** `server/src/db/conexion.ts`, arreglo `MIGRACIONES`

```ts
const MIGRACIONES: readonly string[] = [
  /* v1: esquema inicial */ `…NO TOCAR…`,
  /* v2: canal push */ `INSERT INTO canal (codigo) VALUES ('push');`,
];
```

⚠️ **Nunca edites la migración v1.** Las bases que ya existen están en `user_version = 1` y solo aplican las migraciones de índice mayor. Si editas v1, tu cambio **nunca llega** a esas bases y además tu entorno local queda distinto al de producción.

## 5. Actualiza y agrega pruebas

Corre `npm test`. Van a fallar **exactamente 7 pruebas**, las que **esperaban tres canales**. Es correcto que fallen: el contrato cambió ("siempre vienen los tres" pasa a "siempre vienen todos"). Esta guía se probó aplicando los pasos 2 a 4 sobre el repositorio: el typecheck pasa, la revisión de accesibilidad sigue en 0 violaciones y estas son las únicas fallas:

| Archivo | Prueba que falla | Qué cambiar |
|---|---|---|
| `server/test/dominio.test.ts` | *las migraciones son idempotentes* | `user_version` esperado: `1` → `2` |
| `server/test/preferencias.get.test.ts` | *200: devuelve el contacto enmascarado…* y *200: un canal nunca registrado…* | Agrega `{ canal: 'push', activo: false, actualizado_en: null }` al final de los arreglos esperados |
| `server/test/preferencias.post.test.ts` | *deja inactivos los tres canales…* | El arreglo esperado pasa a `[false, false, false, false]` |
| `client/src/test/pantalla.test.tsx` | *con un celular válido…*, *envía TODOS los canales…*, *darse de baja de todo…* | Los cuerpos esperados del POST incluyen `{ canal: 'push', activo: false }` al final |

Para que los datos de prueba reflejen el contrato nuevo, agrega también `push` en `DATOS_LAURA` y `DATOS_SIN_CELULAR` (`client/src/test/ayudantes.tsx`) y un cuarto parámetro a `todos(...)` (`server/test/ayudantes.ts`).

**Pruebas nuevas** (cópialas de las existentes de SMS o correo y ajústalas):

- `server/test/preferencias.post.test.ts`
  - Activar push registra un evento con `origen: 'centro-preferencias'` y `version_politica`.
  - "Darse de baja de todo" deja **cuatro** canales inactivos.
  - Repetir la misma solicitud no duplica registros (idempotencia).
- `server/test/dominio.test.ts`: la base acepta `canal = 'push'` en `preferencia`.
- `client/src/test/pantalla.test.tsx`: aparece la casilla "Notificaciones push" y su estado se envía al guardar.
- `client/src/test/accesibilidad.test.tsx`: **no hay que tocarlo**; vuelve a revisar la pantalla con la casilla nueva. Debe seguir en 0 violaciones.

## 6. Verifica todo

```bash
npm run verificar          # typecheck + pruebas + rendimiento (p95)
npm start                  # abre http://127.0.0.1:3000/?t=tp_7Kq2mX9vB3nR8sL1wZ4c
```

Revisión manual (5 minutos):

- [ ] Se ven 4 casillas; push aparece "Nunca lo has activado".
- [ ] Activar push y guardar muestra "Recibirás comunicaciones por correo electrónico, SMS y notificaciones push".
- [ ] "Darme de baja de todo" desmarca las 4.
- [ ] Con zoom al 200 % y ancho de 360 px no aparece scroll horizontal.
- [ ] Con solo el teclado (Tab, Espacio, Enter) se puede marcar push y guardar.

Haz commits pequeños: `feat(shared): canal push en el catálogo`, `feat(server): migración v2 con canal push`, `test: …`.

---

## 7. Solo si push requiere dispositivo registrado (caso B)

Sigue el mismo patrón que el celular para SMS y WhatsApp:

1. **`shared/src/canales.ts`**: agrega `requiereDispositivo(canal)` (como `requiereCelular`).
2. **`shared/src/validacion.ts`**:
   - Agrega `tieneDispositivoRegistrado: boolean` a `ContextoValidacion`.
   - Agrega un mensaje en `MENSAJES`, por ejemplo `dispositivoRequerido`.
   - Agrega la regla junto a la del celular: si se pide `push: true` y no hay dispositivo, error en el campo `canales[i].activo`.
   - Prueba la regla en `shared/src/validacion.test.ts`.
3. **Servidor:** el dato de "tiene dispositivo" debe salir de la base (una tabla `dispositivo_push` nueva, en **otra migración**). `PreferenciasServicio.actualizar` lo pasa en el contexto, igual que hoy pasa `tieneCelularRegistrado`.
4. **Contrato:** el cliente necesita saber si hay dispositivo para validar igual que el servidor. Agrega un campo **nuevo y opcional** a la respuesta del GET (p. ej. `contacto.tiene_dispositivo_push: boolean`):
   - en `shared/src/contrato.ts`;
   - en el esquema de respuesta de `server/src/http/rutas-preferencias.ts` (si no lo agregas ahí, **Fastify lo elimina** de la respuesta: es una lista blanca a propósito);
   - y en `server/src/dominio/vista.ts`.
5. **Cliente:** pasa el dato al contexto de `validarSolicitudPreferencias` en `FormularioPreferencias.tsx` y muestra en el detalle de la casilla "Requiere activar las notificaciones en tu dispositivo".

---

## Qué NO cambiar (y por qué)

| No cambies… | Porque… |
|---|---|
| La migración v1 ni ninguna migración ya publicada | Las bases existentes no la volverían a ejecutar (paso 4) |
| El orden de los canales existentes | Cambia el orden del API y desalinea `canales[i]` con las casillas |
| Los triggers `preferencia_sin_actualizar` / `preferencia_sin_borrar` | La bitácora append-only es la **prueba de autorización** ante la SIC (Decreto 1377 de 2013) |
| El origen `'centro-preferencias'` | Lo usan los reportes de evidencia y los tableros |
| Los nombres de campo del contrato (`canales`, `activo`, `actualizado_en`, `version_politica`) | Rompería al cliente y a los consumidores (`sms-sync`) |
| La regla "revocar nunca se bloquea" (ni por política ni por datos faltantes) | Exigencia legal: revocar debe ser tan fácil como autorizar |
| El enmascarado de `server/src/dominio/vista.ts` | Principio de circulación restringida (Ley 1581) y el 18 % de correos reenviados |
| Los límites de tasa por IP (no los bajes) | Fue la causa raíz del incidente del 3 de diciembre (INCIDENTE.md) |
| `validarSolicitudPreferencias` duplicándola en cliente o servidor | Se perdería la coherencia entre capas; modifica la función compartida |

## Impacto fuera de este repositorio (coordínalo antes de desplegar)

- **`sms-sync` y otros consumidores** del API leen `canales`. Con push la respuesta trae 4 elementos. Confirma con sus dueños que **ignoran canales que no conocen**; si alguno asume exactamente 3, coordinad el despliegue o publicad `/api/v2`.
- **Plantillas de correo y campañas:** el proceso que envía push debe consultar el estado de `push` antes de cada envío, igual que SMS.
- **DECISIONES.md:** registra la decisión del paso 1 (con o sin requisito de dispositivo) y por qué.
