# Prueba técnica — Desarrollador de Software (Full-Stack) — DS-FS-20261215-u3m4

## 1. Antes de empezar

- Tienes 120 minutos desde que abres este documento. Registra en DECISIONES.md la hora de inicio, la hora en que terminaste la Parte 1 y la hora de fin.
- Lee todo el enunciado antes de empezar. Las tres partes son obligatorias.
- Tiempo sugerido: Parte 1 30 min · Parte 2 25 min · Parte 3 20 min · DECISIONES.md 12 min.
- Si el tiempo no alcanza, trabaja en este orden: Parte 1, Parte 2, Parte 3. Entrega lo que tengas y explica en DECISIONES.md qué faltó y cómo lo resolverías.
- No se espera: más de un corte vertical; diseño visual propio de alta fidelidad; despliegue en la nube; integración con proveedores reales de autenticación; más endpoints, pantallas o entidades de los indicados.
- Si algo es ambiguo, no preguntes: decide, documenta el supuesto en DECISIONES.md y sigue.
- Se valora la solución más adecuada para el contexto descrito: rendimiento, seguridad, mantenibilidad y buenas prácticas. Que funcione no basta.

## 2. Contexto de negocio

Pulso Comunicaciones, agencia de marketing de Medellín, envía campañas por correo, SMS y WhatsApp para 14 marcas. Cada correo lleva un enlace al centro de preferencias, donde el contacto elige por qué canales sigue recibiendo comunicaciones o se da de baja. El centro actual (versión 2.3) tiene cuatro años y se va a reemplazar.

El 70 % de los contactos abre el enlace desde el celular y el 18 % de las aperturas ocurre en un dispositivo distinto al del destinatario, porque las promociones se reenvían. Abrir el enlace no exige usuario ni contraseña.

En octubre, la Superintendencia de Industria y Comercio pidió a otra marca de la agencia demostrar cuándo y cómo 1.200 contactos autorizaron recibir SMS, y la agencia no respondió dentro del plazo de 15 días hábiles.

El 3 de diciembre a las 10:00, la campaña navideña de Café Montaña Alta salió a 420.000 correos. Ese día hubo quejas de personas que se dieron de baja del SMS y siguieron recibiendo mensajes.

## 3. Objetivo

Construir un corte vertical del nuevo centro de preferencias para Café Montaña Alta, servicio y pantalla, que la agencia usará como base para las otras 13 marcas y que otra persona del equipo pueda extender.

## 4. Datos iniciales y glosario

Estos son los únicos insumos de la prueba. No necesitas buscar información externa.

### 4.1 Datos de ejemplo

Contactos de Café Montaña Alta para cargar al iniciar el servicio. La fecha de emisión del token es relativa al momento de la carga.

| id | nombre | correo | celular | token | token emitido |
|---|---|---|---|---|---|
| c-1001 | Laura Restrepo Gil | laura.restrepo@correo-ejemplo.co | 3104567821 | tp_7Kq2mX9vB3nR8sL1wZ4c | hace 2 días |
| c-1002 | Andrés Mejía Toro | amejia@correo-ejemplo.co | (sin celular) | tp_Q4wE6rT8yU1iO3pA5sD7 | hace 45 días |
| c-1003 | María Fernanda Ospina | mafe.ospina@correo-ejemplo.co | 3157788990 | tp_Z9xC8vB7nM6aS5dF4gH3 | hace 5 días |

Preferencias registradas de esos contactos:

| contacto | canal | activo | fecha y hora | origen | política |
|---|---|---|---|---|---|
| c-1001 | correo | sí | 2025-03-14 16:20:11 | landing-feria-cafe | v2 |
| c-1001 | sms | sí | 2025-03-14 16:20:11 | landing-feria-cafe | v2 |
| c-1001 | sms | no | 2026-06-02 08:05:47 | centro-preferencias | v2 |
| c-1001 | sms | sí | 2026-11-20 19:41:03 | landing-navidad | v3 |
| c-1002 | correo | sí | 2024-08-01 10:00:00 | importacion-crm | v1 |
| c-1003 | correo | sí | 2026-01-10 12:30:00 | landing-cafe-origen | v2 |
| c-1003 | whatsapp | sí | 2026-01-10 12:30:00 | landing-cafe-origen | v2 |

Registros del centro de preferencias en producción (versión 2.3) del 3 de diciembre, tal como quedaron en el agregador. En los registros, tok es un resumen del token, no el token.

```text
2026-12-03 10:00:02 [campanas] envio_iniciado campana=navidad-2026 canal=correo destinatarios=420000
2026-12-03 10:03:41 [gateway] GET /api/v1/preferencias/{token} 200 31ms ip=191.95.12.40 tok=#a91f
2026-12-03 10:03:44 [web-rum] vista=centro_preferencias version=2.3 carga_ms=820 navegador="Chrome Android" tok=#a91f
2026-12-03 10:03:58 [gateway] POST /api/v1/preferencias/{token} 201 44ms ip=191.95.12.40 tok=#a91f
2026-12-03 10:03:58 [web-rum] evento=preferencias_guardadas estado_http=201 tok=#a91f
2026-12-03 10:03:58 [api] preferencias_registradas tok=#a91f cambios=sms:false
2026-12-03 10:04:12 [gateway] GET /api/v1/preferencias/{token} 200 29ms ip=191.95.12.40 tok=#3c07
2026-12-03 10:04:19 [gateway] POST /api/v1/preferencias/{token} 429 2ms ip=191.95.12.40 tok=#3c07 regla=limite_ip_20_por_min
2026-12-03 10:04:19 [web-rum] evento=preferencias_guardadas estado_http=429 tok=#3c07
2026-12-03 10:04:25 [api] db_pool activos=6/20 p95_consulta_ms=12
2026-12-03 10:04:31 [gateway] POST /api/v1/preferencias/{token} 201 47ms ip=200.118.4.9 tok=#77e2
2026-12-03 10:04:31 [web-rum] evento=preferencias_guardadas estado_http=201 tok=#77e2
2026-12-03 10:04:31 [api] preferencias_registradas tok=#77e2 cambios=correo:false,sms:false,whatsapp:false
2026-12-03 10:05:02 [gateway] POST /api/v1/preferencias/{token} 429 1ms ip=191.95.12.40 tok=#b410 regla=limite_ip_20_por_min
2026-12-03 10:05:02 [web-rum] evento=preferencias_guardadas estado_http=429 tok=#b410
2026-12-03 10:05:07 [web-rum] error_consola="Refused to load the script 'https://cdn.widgets-chat.example/w.js' because it violates the Content Security Policy" tok=#b410
2026-12-03 10:05:40 [gateway] GET /api/v1/preferencias/{token} 410 3ms ip=186.29.77.150 tok=#0d5a
2026-12-03 10:05:41 [web-rum] vista=enlace_vencido version=2.3 tok=#0d5a
2026-12-03 10:06:15 [gateway] POST /api/v1/preferencias/{token} 429 2ms ip=191.95.12.40 tok=#5e9c regla=limite_ip_20_por_min
2026-12-03 10:06:15 [web-rum] evento=preferencias_guardadas estado_http=429 tok=#5e9c
2026-12-03 10:06:50 [api] db_pool activos=7/20 p95_consulta_ms=14
2026-12-03 10:07:03 [gateway] POST /api/v1/preferencias/{token} 429 2ms ip=181.49.200.17 tok=#c2d8 regla=limite_ip_20_por_min
2026-12-03 10:07:03 [web-rum] evento=preferencias_guardadas estado_http=429 tok=#c2d8
2026-12-03 10:08:12 [gateway] POST /api/v1/preferencias/{token} 400 6ms ip=200.118.4.9 tok=#e611
2026-12-03 10:08:12 [web-rum] evento=preferencias_guardadas estado_http=400 tok=#e611
2026-12-03 10:09:30 [gateway] POST /api/v1/preferencias/{token} 429 2ms ip=191.95.12.40 tok=#9a4b regla=limite_ip_20_por_min
2026-12-03 10:09:30 [web-rum] evento=preferencias_guardadas estado_http=429 tok=#9a4b
2026-12-03 11:00:00 [sms-sync] exportacion_lista campana=navidad-2026-sms fuente=api_preferencias contactos_activos=61250
2026-12-03 11:00:01 [sms-sync] sincronizacion_ok revocatorias_desde_ultima=1874
2026-12-03 14:22:10 [soporte] tickets_abiertos motivo="sms despues de darse de baja" total=37
```

### 4.2 Contrato de API o sistema bajo prueba

El enlace del correo tiene la forma https://preferencias.pulso.example/?t={token}. El token es opaco, identifica a un contacto y vence a los 30 días de emitido.

GET /api/v1/preferencias/{token}

- 200: { contacto: { nombre, correo, celular }, canales: [ { canal, activo, actualizado_en } ], politica_vigente }
  - nombre: nombre del contacto para saludarlo.
  - correo y celular: datos de la suscripción, para que el contacto la reconozca. celular puede ser null.
  - canal: correo, sms o whatsapp. Siempre vienen los tres.
  - actualizado_en: fecha y hora del último cambio de ese canal; null si nunca se registró.
  - politica_vigente: versión vigente de la política de tratamiento de datos (hoy v3).
- 404: el token no existe. 410: el token venció.

POST /api/v1/preferencias/{token}

- Cuerpo: { canales: [ { canal, activo } ], celular, version_politica }
  - canales: uno o más canales con el estado que el contacto eligió.
  - celular: opcional; nuevo celular del contacto.
  - version_politica: versión de la política que el contacto tenía a la vista al guardar.
- 201: el mismo cuerpo de respuesta del GET, con el estado resultante.
- 400: { errores: [ { campo, mensaje } ] }. 404 y 410: igual que en el GET.

Errores con cuerpo { codigo, mensaje }, sin detalles internos.

### 4.3 Glosario del dominio

- Contacto: persona que recibe comunicaciones de una marca. Es el titular de sus datos personales.
- Canal: medio por el que se envían comunicaciones: correo, SMS o WhatsApp. SMS y WhatsApp usan el celular del contacto.
- Preferencia: decisión del contacto de recibir o no comunicaciones por un canal.
- Autorización: consentimiento previo, expreso e informado del titular para el tratamiento de sus datos con una finalidad (Ley 1581 de 2012). Según el Decreto 1377 de 2013, el responsable debe conservar prueba de la autorización y ponerla a disposición del titular y de la Superintendencia cuando la soliciten: cuándo se otorgó, por qué medio y bajo qué versión de la política.
- Revocatoria: decisión del titular de dejar de recibir comunicaciones por un canal. Puede hacerla en cualquier momento y debe ser tan fácil como autorizar.
- Supresión: eliminación de los datos del titular de las bases de la marca. Es un trámite distinto de la baja, se atiende por otro medio y no hace parte de este reto.
- Origen: dónde ocurrió el cambio de preferencia: una landing, el centro de preferencias, una importación del CRM.
- Política de tratamiento: documento versionado (v1, v2, v3) que explica la finalidad del uso de los datos. La v3 rige desde el 1 de septiembre de 2026.
- Darse de baja de todo: revocar los tres canales en una sola acción.


## 5. Lo que debes resolver

### 5.1 Parte 1: Corte vertical: API y persistencia (30 min)

Construir desde cero los 2 endpoints y las 2 entidades descritos, con sus reglas de negocio y pruebas.

El contrato está en la sección 4.2; las entidades son el contacto y su preferencia por canal. Reglas:

- SMS y WhatsApp solo pueden quedar activos si el contacto tiene un celular válido: 10 dígitos que empiezan por 3.
- Cada cambio de preferencia guarda la fecha y hora, el origen (centro-preferencias) y la versión de la política aceptada.
- Si la solicitud no cambia el estado de un canal, no se registra nada para ese canal.
- Darse de baja de todo deja inactivos los tres canales.

Carga los datos de la sección 4.1 al iniciar. La persistencia es libre.

Entregables de esta parte: código del servidor, pruebas del servidor, README.md.

### 5.2 Parte 2: Corte vertical: interfaz (25 min)

Construir la pantalla y el formulario que consumen tu API, con validación coherente en cliente y servidor, accesibilidad WCAG 2.2 AA y protección de los datos sensibles en ambas capas.

La pantalla es a la que llega el contacto desde el enlace del correo: muestra a quién corresponde la suscripción y el estado de cada canal, y su formulario permite activar o desactivar canales, actualizar el celular y darse de baja de todo, con estados de carga, error, enlace vencido y confirmación.

Entregables de esta parte: código del cliente, pruebas del cliente.

### 5.3 Parte 3: Incidente, riesgos y extensión (20 min)

Analizar el incidente descrito, que cruza cliente y servidor, registrar los riesgos técnicos y dejar una guía para que un desarrollador junior extienda el corte.

El incidente son las 30 líneas del final de la sección 4.1, del día de las quejas. No hay otros registros ni el código de la versión 2.3.

- INCIDENTE.md: cronología, hipótesis descartadas con su línea, causa raíz y su capa, impacto, remediación de los afectados y cómo tu corte evita que se repita.
- RIESGOS.md: riesgos de tu corte y de llevarlo a las otras 13 marcas, con probabilidad, impacto y mitigación.
- GUIA-EXTENSION.md: cómo alguien recién llegado agrega un cuarto canal (notificaciones push) sin romper lo existente: archivos, orden, pruebas y qué no cambiar.

Entregables de esta parte: INCIDENTE.md, RIESGOS.md, GUIA-EXTENSION.md.


## 6. Requisitos no funcionales y restricciones

- Rendimiento: con 50 solicitudes concurrentes en tu equipo, p95 del POST ≤ 250 ms y del GET ≤ 150 ms.
- Picos: tras un envío masivo, hasta 900 solicitudes por minuto, muchas desde la IP pública compartida de los operadores móviles.
- WCAG 2.2 AA; Chrome, Edge y Firefox; pantallas desde 360 px.
- Ley 1581 de 2012 y Decreto 1377 de 2013: por el principio de acceso y circulación restringida, cada respuesta y cada vista expone solo los datos personales necesarios para su finalidad. Los registros no contienen datos personales ni el token.
- En producción, el agregador de registros conserva 1 de cada 50 solicitudes, con todas sus líneas; el API gateway solo conserva conteos por minuto y código de respuesta.
- Stack libre, sin servicios externos.

## 7. Verificación y calidad

Tu entrega debe incluir pruebas automatizadas que se ejecuten con un solo comando documentado en el README, y al menos una verificación no funcional: una medición de rendimiento del endpoint más exigido y una revisión automática de accesibilidad de la pantalla. Indica en DECISIONES.md qué probaste, qué no y por qué.

## 8. Registro de decisiones

DECISIONES.md es obligatorio y se evalúa tanto como la solución. Registra cada decisión que tomes, no solo las grandes: tecnología, arquitectura, patrones, diseño, datos, seguridad, rendimiento, pruebas y lo que decidiste no hacer. Para cada una explica qué alternativas consideraste y por qué elegiste la tuya en este contexto. En la sustentación tendrás que defender cada decisión registrada.

```markdown
# Registro de decisiones — DS-FS-20261215-u3m4
Inicio: <hora> · Fin de la Parte 1: <hora> · Fin: <hora>

## Supuestos
| # | Supuesto | Por qué lo asumí | Qué cambiaría si es falso |
|---|---|---|---|

## Decisiones
### D-01 <Título corto>
- **Tema:** stack | arquitectura | patrón | diseño | datos | seguridad | rendimiento | pruebas | operación | proceso | otro
- **Contexto:** qué problema o restricción obliga a decidir.
- **Alternativas consideradas:** al menos dos, con pros y contras en este contexto.
- **Decisión:** qué elegí.
- **Por qué:** la razón determinante, con datos del enunciado si aplica.
- **Consecuencias y trade-offs:** qué gano, qué sacrifico, qué deuda acepto.
- **Dónde se ve:** archivo, componente, commit o artefacto.

(Una entrada por cada decisión: no solo las grandes. Incluye lo que decidiste no hacer.)

## Lo que dejé fuera y por qué

## Si tuviera más tiempo
```

## 9. Uso de IA

Puedes usar asistentes de IA durante la prueba. No necesitas entregar tus conversaciones con la IA.
Ten presente que la evaluación no termina con la entrega. En una sustentación de 30 minutos, sin asistencia de IA, tendrás que:
- explicar tu solución de memoria y recorrerla sin ayuda;
- defender cada decisión de DECISIONES.md y las alternativas que descartaste;
- adaptar tu solución en vivo a un cambio que se te planteará;
- responder por cualquier parte de lo que entregaste.

Lo que no puedas explicar o defender en la sustentación no cuenta como evidencia, aunque esté en la entrega. Usa la IA como apoyo, pero toma tú cada decisión y asegúrate de entender todo lo que entregas.

## 10. Criterio de completitud

Tu prueba está completa cuando se cumple todo lo siguiente:
- Parte 1: Los endpoints responden según las reglas de negocio y sus pruebas pasan con un solo comando.
- Parte 2: La pantalla y el formulario funcionan contra tu API, la validación es coherente en ambas capas y las pruebas pasan.
- Parte 3: INCIDENTE.md ubica la causa raíz en la capa correcta con evidencia y GUIA-EXTENSION.md permite extender el corte sin ayuda.
- DECISIONES.md registra cada decisión con sus alternativas y las tres horas.

Una parte incompleta se evalúa por lo que muestra; lo que no alcanzaste a hacer se explorará en la sustentación.

## 11. Entrega

Entrega un repositorio Git con commits pequeños y descriptivos (la historia de commits se revisa) y un README con los comandos para instalar, ejecutar y probar.

Archivos obligatorios:
- `README.md`
- `DECISIONES.md`
- `INCIDENTE.md`
- `RIESGOS.md`
- `GUIA-EXTENSION.md`
