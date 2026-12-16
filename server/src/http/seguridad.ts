/**
 * Cabeceras de seguridad para TODAS las respuestas (API y archivos del cliente).
 *
 * Se implementan a mano en vez de agregar @fastify/helmet porque son pocas, quedan explícitas y
 * revisables en un solo lugar, y evitan una dependencia más.
 *
 * @author Georgio
 */
import type { FastifyInstance } from 'fastify';

/**
 * CSP estricta: solo recursos del mismo origen, sin scripts ni estilos en línea, sin iframes.
 * Nota del incidente: el 3 de diciembre la CSP de la 2.3 bloqueó un widget de chat de terceros
 * (línea 71). Eso fue correcto: un tercero no debe ejecutar código en una página que muestra
 * datos personales y el token. Esta política mantiene ese criterio.
 */
const POLITICA_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const CABECERAS: Readonly<Record<string, string>> = {
  'content-security-policy': POLITICA_CSP,
  // El token viaja en la URL (?t=...). Sin Referer, ningún recurso externo ni enlace saliente lo recibe.
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY', // equivalente a frame-ancestors para navegadores antiguos: evita clickjacking
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  // Páginas con datos personales y enlaces personales: que ningún buscador las indexe.
  'x-robots-tag': 'noindex, nofollow',
};

export function registrarCabecerasSeguridad(app: FastifyInstance): void {
  app.addHook('onRequest', async (_request, reply) => {
    reply.headers(CABECERAS);
  });
}
