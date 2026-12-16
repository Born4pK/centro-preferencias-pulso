/**
 * Manejo del token opaco del enlace del correo.
 *
 * Decisiones de seguridad:
 *  - En la base se guarda SHA-256(token), nunca el token: si alguien obtiene una copia de la base,
 *    no obtiene enlaces utilizables. Como el token tiene ~119 bits de entropía, un hash rápido sin sal
 *    es suficiente (no es una contraseña que se pueda adivinar por diccionario).
 *  - Buscar por hash en un índice evita comparar el token en claro carácter a carácter (timing).
 *  - Los registros solo llevan un RESUMEN corto del hash, igual que "tok=#a91f" en la versión 2.3,
 *    para correlacionar líneas sin exponer el token.
 *
 * @author Georgio
 */
import { createHash } from 'node:crypto';

/** Formato esperado: prefijo tp_ + alfanuméricos. Se acepta un rango de longitud por si cambia el emisor. */
const PATRON_TOKEN = /^tp_[A-Za-z0-9]{16,64}$/;

/** Validación barata ANTES de tocar la base: un token mal formado es un 404 sin consulta. */
export function tieneFormatoDeToken(token: string): boolean {
  return PATRON_TOKEN.test(token);
}

/** SHA-256 en hexadecimal. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Resumen apto para registros: 8 caracteres hex del hash (32 bits, suficiente para correlacionar). */
export function resumenToken(hash: string): string {
  return `#${hash.slice(0, 8)}`;
}

/** El token vence a los 30 días de emitido: vencido si ahora >= emitido + vigencia. */
export function tokenVencido(emitidoEn: Date, ahora: Date, vigenciaMs: number): boolean {
  return ahora.getTime() >= emitidoEn.getTime() + vigenciaMs;
}
