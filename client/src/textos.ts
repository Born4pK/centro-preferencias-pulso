/**
 * Textos de la interfaz y configuración de marca.
 *
 * Centralizados para que llevar la pantalla a otra marca o agregar un canal no obligue a buscar
 * cadenas sueltas por los componentes. El tipo Record<Canal, ...> hace que TypeScript exija la
 * etiqueta de cualquier canal nuevo que se agregue a @pulso/shared.
 *
 * @author Georgio
 */
import type { Canal } from '@pulso/shared';

/** Marca del despliegue. En las otras 13 marcas esto vendría de configuración por marca. */
export const MARCA = {
  nombre: 'Café Montaña Alta',
  operador: 'Pulso Comunicaciones',
} as const;

export const ETIQUETAS_CANAL: Readonly<Record<Canal, { nombre: string; enLista: string }>> = {
  correo: { nombre: 'Correo electrónico', enLista: 'correo electrónico' },
  sms: { nombre: 'Mensajes de texto (SMS)', enLista: 'SMS' },
  whatsapp: { nombre: 'WhatsApp', enLista: 'WhatsApp' },
};

export const TEXTOS = {
  titulo: 'Tus preferencias de comunicación',
  cargando: 'Cargando tus preferencias…',
  guardando: 'Guardando…',
  noEsUsted: (nombre: string) =>
    `Si no eres ${nombre}, no cambies nada: es posible que te hayan reenviado este correo.`,
  enlaceInvalidoTitulo: 'No encontramos este enlace',
  enlaceInvalidoTexto:
    'El enlace no es válido o está incompleto. Ábrelo de nuevo desde el último correo que te enviamos, sin modificarlo.',
  enlaceVencidoTitulo: 'Este enlace venció',
  enlaceVencidoTexto:
    'Por tu seguridad, los enlaces del centro de preferencias duran 30 días. Usa el enlace del correo más reciente que te enviamos.',
  errorCargaTitulo: 'No pudimos cargar tus preferencias',
  errorCargaTexto: 'Puede ser un problema de conexión. Revisa tu internet e intenta de nuevo.',
  reintentar: 'Intentar de nuevo',
  errorGuardar: 'No pudimos guardar tus cambios. Revisa tu conexión e intenta de nuevo.',
  errorLimite: 'No pudimos guardar tus cambios porque recibimos muchas solicitudes al mismo tiempo. Espera unos segundos e intenta de nuevo.',
  resumenErrores: (n: number) => (n === 1 ? 'Hay 1 dato por corregir' : `Hay ${n} datos por corregir`),
  exitoBaja: 'Listo, te diste de baja de todos los canales. Si cambias de opinión, puedes volver a activarlos aquí.',
  exitoCanales: (lista: string) => `Listo, guardamos tus preferencias. Recibirás comunicaciones por ${lista}.`,
} as const;
