/**
 * Composición de la aplicación (composition root).
 *
 * Aquí, y solo aquí, se crean y conectan las piezas: base de datos → servicio → limitadores → rutas.
 * server.ts (producción), las pruebas y la medición de rendimiento usan esta misma función, así lo que
 * se prueba es exactamente lo que se ejecuta.
 *
 * @author Georgio
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import fastifyStatic from '@fastify/static';
import Fastify, { LogController, type FastifyError, type FastifyInstance } from 'fastify';
import { MENSAJES, type ErroresValidacionDto } from '@pulso/shared';
import type { Configuracion } from './config';
import { abrirBaseDatos } from './db/conexion';
import { sembrarDatosIniciales } from './db/semilla';
import { PreferenciasServicio } from './dominio/preferencias.servicio';
import { ERRORES } from './http/errores';
import { LimitadorVentanaFija } from './http/limitador';
import { rutasPreferencias } from './http/rutas-preferencias';
import { registrarCabecerasSeguridad } from './http/seguridad';
import { relojSistema, type Reloj } from './reloj';

// Propiedad que agregamos a cada solicitud: resumen del token para correlacionar registros.
declare module 'fastify' {
  interface FastifyRequest {
    resumenToken: string | null;
  }
}

/** Destino de registros (pino DestinationStream mínimo); en pruebas se captura para verificar que no haya datos personales. */
export interface DestinoRegistros {
  write(linea: string): void;
}

export interface OpcionesAplicacion {
  configuracion: Configuracion;
  reloj?: Reloj;
  destinoRegistros?: DestinoRegistros;
}

export interface Aplicacion {
  app: FastifyInstance;
  db: DatabaseSync;
  servicio: PreferenciasServicio;
}

export async function crearAplicacion(opciones: OpcionesAplicacion): Promise<Aplicacion> {
  const { configuracion } = opciones;
  const reloj = opciones.reloj ?? relojSistema;

  // --- Persistencia ---
  const db = abrirBaseDatos(configuracion.rutaBaseDatos);
  if (configuracion.sembrarDatosIniciales) sembrarDatosIniciales(db, reloj, configuracion.marca);
  const servicio = new PreferenciasServicio({ db, reloj, configuracion });

  // --- Servidor HTTP ---
  const app = Fastify({
    logger: {
      level: configuracion.nivelRegistro,
      ...(opciones.destinoRegistros ? { stream: opciones.destinoRegistros } : {}),
      // Fastify agrega por defecto `req`/`res` con la URL completa, que incluye el TOKEN.
      // Se reemplazan por serializadores que nunca exponen URL, IP ni cabeceras.
      serializers: {
        req: () => ({}),
        res: () => ({}),
      },
    },
    // Se desactiva el registro automático ("incoming request"/"request completed") y se emite
    // una sola línea por solicitud en onResponse, con campos controlados (ver más abajo).
    logController: new LogController({ disableRequestLogging: true }),
    bodyLimit: configuracion.limiteCuerpoBytes,
    trustProxy: configuracion.confiarEnProxy,
    // Rechazo temprano de rutas con parámetros absurdamente largos.
    routerOptions: { maxParamLength: 100 },
  });

  // Fastify acepta text/plain por defecto; el API solo habla JSON → todo lo demás es 415.
  app.removeContentTypeParser('text/plain');

  app.decorateRequest('resumenToken', null);
  registrarCabecerasSeguridad(app);

  // Una línea por solicitud: método, ruta COMO PATRÓN (/api/v1/preferencias/:token), estado y duración.
  // Equivale a lo que en la 2.3 aportaban gateway + api, pero sin IP ni token.
  app.addHook('onResponse', async (request, reply) => {
    request.log.info(
      {
        evento: 'solicitud',
        metodo: request.method,
        ruta: request.routeOptions.url ?? 'sin_ruta',
        estado: reply.statusCode,
        duracion_ms: Math.round(reply.elapsedTime),
        tok: request.resumenToken,
      },
      'solicitud',
    );
  });

  // Traduce los errores del framework (JSON mal formado, cuerpo grande, content-type) al contrato,
  // y cualquier excepción no prevista a un 500 genérico sin detalles internos.
  app.setErrorHandler((error: FastifyError, request, reply) => {
    reply.header('cache-control', 'no-store');
    const estado = error.statusCode ?? 500;

    if (estado === 400) {
      // JSON inválido, cuerpo vacío, parámetros fuera de esquema: el contrato define 400 como { errores }.
      const cuerpo: ErroresValidacionDto = { errores: [{ campo: 'cuerpo', mensaje: MENSAJES.cuerpoInvalido }] };
      return reply.code(400).send(cuerpo);
    }
    if (estado === 413) return reply.code(413).send(ERRORES.cuerpoDemasiadoGrande);
    if (estado === 415) return reply.code(415).send(ERRORES.tipoContenidoNoSoportado);
    if (estado === 503) return reply.code(503).send(ERRORES.servicioNoDisponible);

    // Error inesperado: se registra el mensaje y el stack (no contienen datos personales: el SQL usa
    // parámetros enlazados) y al cliente solo le llega el mensaje genérico.
    request.log.error({ evento: 'error_no_controlado', err: error, tok: request.resumenToken }, 'error_no_controlado');
    return reply.code(500).send(ERRORES.errorInterno);
  });

  app.setNotFoundHandler((_request, reply) => {
    reply.header('cache-control', 'no-store');
    return reply.code(404).send(ERRORES.recursoNoEncontrado);
  });

  // --- Rutas del API ---
  await app.register(rutasPreferencias, {
    servicio,
    limitadorPorToken: new LimitadorVentanaFija(configuracion.limites.porToken, reloj),
    limitadorPorIp: new LimitadorVentanaFija(configuracion.limites.porIp, reloj),
  });

  // --- Cliente compilado, servido desde el MISMO origen ---
  // Mismo origen = sin CORS que configurar y CSP 'self' suficiente. Si no hay build, el API funciona igual.
  const directorio = configuracion.directorioCliente;
  if (directorio && existsSync(path.join(directorio, 'index.html'))) {
    await app.register(fastifyStatic, {
      root: directorio,
      prefix: '/',
      index: ['index.html'],
      setHeaders: (res, rutaArchivo) => {
        // Los archivos de /assets llevan hash en el nombre (Vite): se pueden cachear "para siempre".
        // index.html no: debe revalidarse para que un despliegue nuevo llegue de inmediato.
        const esActivoConHash = rutaArchivo.includes(`${path.sep}assets${path.sep}`);
        res.header('cache-control', esActivoConHash ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    });
  }

  app.addHook('onClose', async () => {
    db.close();
  });

  return { app, db, servicio };
}
