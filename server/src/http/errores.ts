/**
 * Catálogo de errores públicos del API.
 *
 * Contrato: "Errores con cuerpo { codigo, mensaje }, sin detalles internos" (y 400 con { errores }).
 * El `codigo` es estable para que el cliente decida qué vista mostrar; el `mensaje` es para personas.
 * Nunca se devuelve el stack, el SQL ni el mensaje original de una excepción.
 *
 * @author Georgio
 */
import type { ErrorDto } from '@pulso/shared';

export const ERRORES = {
  enlaceNoEncontrado: {
    codigo: 'enlace_no_encontrado',
    mensaje: 'Este enlace no es válido. Revisa que lo hayas copiado completo desde el correo.',
  },
  enlaceVencido: {
    codigo: 'enlace_vencido',
    mensaje: 'Este enlace venció. Usa el enlace del correo más reciente que te enviamos.',
  },
  demasiadasSolicitudes: {
    codigo: 'demasiadas_solicitudes',
    mensaje: 'Recibimos muchas solicitudes seguidas. Intenta de nuevo en unos segundos.',
  },
  tipoContenidoNoSoportado: {
    codigo: 'tipo_contenido_no_soportado',
    mensaje: 'El cuerpo de la solicitud debe enviarse como application/json.',
  },
  cuerpoDemasiadoGrande: {
    codigo: 'cuerpo_demasiado_grande',
    mensaje: 'La solicitud es demasiado grande.',
  },
  recursoNoEncontrado: {
    codigo: 'recurso_no_encontrado',
    mensaje: 'El recurso solicitado no existe.',
  },
  servicioNoDisponible: {
    codigo: 'servicio_no_disponible',
    mensaje: 'El servicio no está disponible en este momento. Intenta de nuevo en unos minutos.',
  },
  errorInterno: {
    codigo: 'error_interno',
    mensaje: 'Ocurrió un error inesperado. Tus cambios no se guardaron; intenta de nuevo más tarde.',
  },
} as const satisfies Record<string, ErrorDto>;
