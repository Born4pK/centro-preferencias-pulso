/**
 * Catálogo de canales de comunicación.
 *
 * Es la ÚNICA lista de canales del sistema: el servidor la usa para armar la respuesta
 * (que "siempre trae todos los canales") y para validar; el cliente la usa para pintar
 * el formulario. Agregar un canal empieza aquí (ver GUIA-EXTENSION.md).
 *
 * @author Georgio
 */

/** Canales soportados, en el orden en que se muestran y se devuelven en el API. */
export const CANALES = ['correo', 'sms', 'whatsapp'] as const;

/** Tipo unión derivado del arreglo: 'correo' | 'sms' | 'whatsapp'. */
export type Canal = (typeof CANALES)[number];

/**
 * Canales que dependen del celular del contacto (glosario: "SMS y WhatsApp usan el celular").
 * Se usa un Set de solo lectura para que la consulta sea O(1) y nadie lo mute en tiempo de ejecución.
 */
const CANALES_CON_CELULAR: ReadonlySet<Canal> = new Set<Canal>(['sms', 'whatsapp']);

/** Type guard: permite validar entradas no confiables (cuerpo HTTP) y estrechar el tipo. */
export function esCanal(valor: unknown): valor is Canal {
  return typeof valor === 'string' && (CANALES as readonly string[]).includes(valor);
}

/** Indica si un canal solo puede quedar activo cuando el contacto tiene celular válido. */
export function requiereCelular(canal: Canal): boolean {
  return CANALES_CON_CELULAR.has(canal);
}
