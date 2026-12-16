/**
 * Formato de fechas y listas para personas en Colombia.
 * Los formateadores Intl se crean una sola vez (crearlos en cada render es costoso).
 * @author Georgio
 */
const formatoFecha = new Intl.DateTimeFormat('es-CO', { dateStyle: 'long', timeZone: 'America/Bogota' });
const formatoLista = new Intl.ListFormat('es', { style: 'long', type: 'conjunction' });

/** "2026-11-21T00:41:03.000Z" → "20 de noviembre de 2026" (hora de Colombia). */
export function formatearFecha(iso: string): string {
  return formatoFecha.format(new Date(iso));
}

/** ["correo", "SMS"] → "correo y SMS". */
export function formatearLista(elementos: readonly string[]): string {
  return formatoLista.format(elementos);
}

/** "*******821" → "821": para leer el celular enmascarado de forma comprensible en lectores de pantalla. */
export function ultimosDigitos(enmascarado: string): string {
  return enmascarado.match(/\d+$/)?.[0] ?? '';
}
