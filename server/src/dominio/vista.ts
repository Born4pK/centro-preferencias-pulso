/**
 * Construye la respuesta pública (contrato 4.2) a partir del modelo interno.
 *
 * Es la ÚNICA función que decide qué datos personales salen del servidor: si mañana se agrega un
 * campo al contacto, no se filtra por accidente porque aquí se arma la respuesta campo por campo
 * (lista blanca) en vez de serializar la entidad completa.
 *
 * @author Georgio
 */
import { CANALES, type Canal, type PreferenciasDto } from '@pulso/shared';
import type { Contacto } from '../repositorios/contactos.repositorio';
import type { EstadoCanal } from '../repositorios/preferencias.repositorio';
import { enmascararCelular, enmascararCorreo, primerNombre } from './enmascarar';

export function construirVista(
  contacto: Contacto,
  estado: ReadonlyMap<Canal, EstadoCanal>,
  politicaVigente: string,
): PreferenciasDto {
  return {
    contacto: {
      nombre: primerNombre(contacto.nombre),
      correo: enmascararCorreo(contacto.correo),
      celular: contacto.celular === null ? null : enmascararCelular(contacto.celular),
    },
    // "Siempre vienen los tres": se recorre el catálogo, no lo que haya en la base.
    // Un canal sin eventos se reporta inactivo con actualizado_en null (nunca hubo autorización).
    canales: CANALES.map((canal) => {
      const actual = estado.get(canal);
      return {
        canal,
        activo: actual?.activo ?? false,
        actualizado_en: actual ? actual.registradoEn.toISOString() : null,
      };
    }),
    politica_vigente: politicaVigente,
  };
}
