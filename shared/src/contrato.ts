/**
 * Tipos del contrato HTTP (sección 4.2 del enunciado).
 *
 * Los nombres de campo van en snake_case porque así los define el contrato público;
 * internamente el código usa camelCase y se mapea en la frontera (servidor: dominio/vista.ts).
 *
 * @author Georgio
 */
import type { Canal } from './canales';

/** Estado de un canal tal como lo ve el contacto. */
export interface EstadoCanalDto {
  canal: Canal;
  activo: boolean;
  /** ISO 8601 (UTC) del último cambio; null si nunca se registró una preferencia para ese canal. */
  actualizado_en: string | null;
}

/**
 * Respuesta de GET y de POST (201).
 * correo y celular llegan ENMASCARADOS: alcanzan para que el contacto reconozca su suscripción
 * sin exponer el dato completo a quien abra un correo reenviado (principio de circulación restringida).
 */
export interface PreferenciasDto {
  contacto: {
    nombre: string;
    correo: string;
    celular: string | null;
  };
  canales: EstadoCanalDto[];
  politica_vigente: string;
}

/** Un canal con el estado elegido por el contacto. */
export interface CambioCanalDto {
  canal: Canal;
  activo: boolean;
}

/** Cuerpo de POST /api/v1/preferencias/{token}. */
export interface SolicitudPreferenciasDto {
  canales: CambioCanalDto[];
  /** Opcional: nuevo celular del contacto. */
  celular?: string;
  /** Versión de la política que el contacto tenía a la vista al guardar. */
  version_politica: string;
}

/** Error de validación de un campo (400). */
export interface ErrorCampoDto {
  campo: string;
  mensaje: string;
}

/** Cuerpo de la respuesta 400. */
export interface ErroresValidacionDto {
  errores: ErrorCampoDto[];
}

/** Cuerpo del resto de errores (404, 410, 429, 500...): sin detalles internos. */
export interface ErrorDto {
  codigo: string;
  mensaje: string;
}
