/**
 * Reglas del número de celular colombiano.
 *
 * Regla de negocio: un celular válido tiene 10 dígitos y empieza por 3.
 * La normalización es tolerante con lo que la gente escribe en un celular
 * ("310 456 7821", "310-456-7821", "+57 310 456 7821") para no rechazar datos
 * correctos por formato; la validación, en cambio, es estricta.
 *
 * @author Georgio
 */

/** 10 dígitos, el primero es 3. Anclada al inicio y al final para no aceptar sufijos. */
export const PATRON_CELULAR = /^3\d{9}$/;

/** Caracteres de formato que se permiten al escribir y se descartan al normalizar. */
const SEPARADORES = /[\s\-().]/g;

/**
 * Convierte la entrada del usuario a solo dígitos nacionales.
 * - Quita espacios, guiones, puntos y paréntesis.
 * - Quita el indicativo de Colombia (+57 o 57) solo cuando lo que queda tiene 10 dígitos,
 *   para no mutilar números que legítimamente empiezan por 57.
 */
export function normalizarCelular(entrada: string): string {
  const limpio = entrada.replace(SEPARADORES, '');
  if (limpio.startsWith('+57') && limpio.length === 13) return limpio.slice(3);
  if (limpio.startsWith('57') && limpio.length === 12) return limpio.slice(2);
  return limpio;
}

/** true si el valor (ya normalizado) cumple la regla de negocio. */
export function esCelularValido(valor: string): boolean {
  return PATRON_CELULAR.test(valor);
}
