/**
 * Rutas del contrato 4.2:
 *   GET  /api/v1/preferencias/:token
 *   POST /api/v1/preferencias/:token
 *
 * Responsabilidad de esta capa: traducir HTTP ⇄ dominio (códigos, cabeceras, registros).
 * Las reglas de negocio viven en PreferenciasServicio.
 *
 * @author Georgio
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ErroresValidacionDto } from '@pulso/shared';
import type { CambioAplicado, PreferenciasServicio } from '../dominio/preferencias.servicio';
import { hashToken, resumenToken } from '../dominio/token';
import { ERRORES } from './errores';
import type { Limitador, ResultadoLimite } from './limitador';

interface ParamsToken {
  token: string;
}

export interface DependenciasRutas {
  servicio: PreferenciasServicio;
  limitadorPorToken: Limitador;
  limitadorPorIp: Limitador;
}

/**
 * Esquema de respuesta 200/201. Fastify lo compila con fast-json-stringify, lo que:
 *  1. serializa más rápido que JSON.stringify (ayuda al p95), y
 *  2. actúa como LISTA BLANCA: additionalProperties:false descarta cualquier campo que no esté aquí,
 *     así un dato personal nuevo nunca sale por accidente.
 */
const esquemaPreferencias = {
  type: 'object',
  additionalProperties: false,
  required: ['contacto', 'canales', 'politica_vigente'],
  properties: {
    contacto: {
      type: 'object',
      additionalProperties: false,
      required: ['nombre', 'correo', 'celular'],
      properties: {
        nombre: { type: 'string' },
        correo: { type: 'string' },
        celular: { type: ['string', 'null'] },
      },
    },
    canales: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['canal', 'activo', 'actualizado_en'],
        properties: {
          canal: { type: 'string' },
          activo: { type: 'boolean' },
          actualizado_en: { type: ['string', 'null'] },
        },
      },
    },
    politica_vigente: { type: 'string' },
  },
} as const;

/** "sms:false,correo:true" — mismo formato de la 2.3 para no romper tableros existentes. Sin datos personales. */
function describirCambios(cambios: readonly CambioAplicado[]): string {
  return cambios.length === 0 ? 'ninguno' : cambios.map((c) => `${c.canal}:${c.activo}`).join(',');
}

/** Responde 429 con Retry-After (segundos, redondeado hacia arriba) para que el cliente sepa cuándo reintentar. */
function responderLimite(
  request: FastifyRequest,
  reply: FastifyReply,
  resultado: ResultadoLimite,
  regla: 'por_token' | 'por_ip',
): FastifyReply {
  request.log.warn({ evento: 'limite_excedido', regla, tok: request.resumenToken }, 'limite_excedido');
  return reply
    .code(429)
    .header('retry-after', String(Math.max(1, Math.ceil(resultado.reintentarEnMs / 1000))))
    .send(ERRORES.demasiadasSolicitudes);
}

export async function rutasPreferencias(app: FastifyInstance, deps: DependenciasRutas): Promise<void> {
  const { servicio, limitadorPorToken, limitadorPorIp } = deps;

  // Las respuestas del API llevan datos personales: ningún caché (navegador, proxy, CDN) debe guardarlas.
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('cache-control', 'no-store');
  });

  // Antes de cualquier trabajo: resumen del token para los registros y límites de tasa.
  app.addHook<{ Params: ParamsToken }>('preHandler', async (request, reply) => {
    const tokenHash = hashToken(request.params.token);
    request.resumenToken = resumenToken(tokenHash);

    // 1. Techo por IP (anti-abuso). La IP solo se usa como clave en memoria; no se registra.
    const porIp = limitadorPorIp.consumir(`ip:${request.ip}`);
    if (!porIp.permitido) return responderLimite(request, reply, porIp, 'por_ip');

    // 2. Límite por enlace: un contacto real hace un GET y uno o dos POST; 20/min deja margen de sobra.
    const porToken = limitadorPorToken.consumir(`tok:${tokenHash}`);
    if (!porToken.permitido) return responderLimite(request, reply, porToken, 'por_token');
  });

  app.get<{ Params: ParamsToken }>(
    '/api/v1/preferencias/:token',
    { schema: { response: { 200: esquemaPreferencias } } },
    async (request, reply) => {
      const resultado = servicio.consultar(request.params.token);
      switch (resultado.tipo) {
        case 'ok':
          return reply.code(200).send(resultado.vista);
        case 'no_encontrado':
          return reply.code(404).send(ERRORES.enlaceNoEncontrado);
        case 'vencido':
          return reply.code(410).send(ERRORES.enlaceVencido);
      }
    },
  );

  app.post<{ Params: ParamsToken }>(
    '/api/v1/preferencias/:token',
    { schema: { response: { 201: esquemaPreferencias } } },
    async (request, reply) => {
      const resultado = servicio.actualizar(request.params.token, request.body);
      switch (resultado.tipo) {
        case 'ok':
          // Evento de negocio: qué canales cambiaron (nunca valores personales como el celular).
          request.log.info(
            {
              evento: 'preferencias_registradas',
              tok: request.resumenToken,
              cambios: describirCambios(resultado.cambios),
              celular_actualizado: resultado.celularActualizado,
            },
            'preferencias_registradas',
          );
          return reply.code(201).send(resultado.vista);
        case 'invalido': {
          // Se registran los CAMPOS con error, no los valores enviados (podrían ser un celular).
          request.log.info(
            { evento: 'solicitud_invalida', tok: request.resumenToken, campos: resultado.errores.map((e) => e.campo) },
            'solicitud_invalida',
          );
          const cuerpo: ErroresValidacionDto = { errores: resultado.errores };
          return reply.code(400).send(cuerpo);
        }
        case 'no_encontrado':
          return reply.code(404).send(ERRORES.enlaceNoEncontrado);
        case 'vencido':
          return reply.code(410).send(ERRORES.enlaceVencido);
      }
    },
  );
}
