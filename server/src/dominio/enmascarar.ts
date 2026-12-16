/**
 * Minimización de datos personales en las respuestas (Ley 1581: principio de acceso y circulación restringida).
 *
 * El 18 % de las aperturas ocurre en un dispositivo distinto al del destinatario (correos reenviados)
 * y abrir el enlace no exige autenticación. Por eso la respuesta expone solo lo necesario para que el
 * titular reconozca SU suscripción, no el dato completo:
 *   nombre  → solo el primer nombre (basta para saludar)
 *   correo  → "la***@correo-ejemplo.co"
 *   celular → "*******821"
 * El enmascarado se hace en el SERVIDOR: el dato completo nunca viaja al navegador.
 *
 * @author Georgio
 */

/** Primer nombre para el saludo: "María Fernanda Ospina" → "María". */
export function primerNombre(nombreCompleto: string): string {
  return nombreCompleto.trim().split(/\s+/)[0] ?? '';
}

/**
 * Deja visibles los 2 primeros caracteres del usuario y el dominio completo
 * (el dominio ayuda a reconocer qué cuenta es sin identificar a la persona).
 */
export function enmascararCorreo(correo: string): string {
  const arroba = correo.lastIndexOf('@');
  if (arroba <= 0) return '***';
  const usuario = correo.slice(0, arroba);
  const dominio = correo.slice(arroba + 1);
  const visibles = usuario.length > 2 ? 2 : 1;
  return `${usuario.slice(0, visibles)}***@${dominio}`;
}

/** Deja visibles los 3 últimos dígitos. */
export function enmascararCelular(celular: string): string {
  const visibles = 3;
  return '*'.repeat(Math.max(celular.length - visibles, 0)) + celular.slice(-visibles);
}
