/**
 * Validación de la solicitud de cambio de preferencias.
 *
 * Esta función corre en el NAVEGADOR (para dar retroalimentación inmediata y accesible)
 * y en el SERVIDOR (que es la autoridad: nunca confía en el cliente). Al ser el mismo código,
 * cliente y servidor no pueden dar respuestas distintas ante la misma entrada.
 *
 * Es una función pura: no hace E/S ni lee el reloj. El contexto que depende de la base de
 * datos (si el contacto ya tiene celular, qué política está vigente) se recibe por parámetro.
 *
 * @author Georgio
 */
import { CANALES, esCanal, requiereCelular, type Canal } from './canales';
import { esCelularValido, normalizarCelular } from './celular';
import type { ErrorCampoDto } from './contrato';

/** Formato de versión de política: v1, v2, v3... */
export const PATRON_VERSION_POLITICA = /^v[1-9]\d*$/;

/** Mensajes visibles para el contacto. Centralizados para que cliente y servidor digan lo mismo. */
export const MENSAJES = {
  cuerpoInvalido: 'La solicitud no tiene el formato esperado.',
  canalesRequeridos: 'Elige al menos un canal.',
  canalDesconocido: 'Este canal no existe.',
  canalDuplicado: 'Este canal aparece más de una vez.',
  activoInvalido: 'Indica si quieres recibir comunicaciones por este canal.',
  celularInvalido: 'Escribe un celular de 10 dígitos que empiece por 3.',
  celularRequerido: 'Para recibir SMS o WhatsApp registra un celular de 10 dígitos que empiece por 3.',
  politicaRequerida: 'Falta la versión de la política de tratamiento de datos.',
  politicaDesactualizada:
    'La política de tratamiento de datos cambió. Recarga la página para revisar la versión vigente antes de activar canales.',
} as const;

/** Información de contexto que la función no puede deducir del cuerpo. */
export interface ContextoValidacion {
  /** ¿El contacto ya tiene un celular válido registrado? (El cliente lo sabe porque el GET trae el celular enmascarado o null.) */
  tieneCelularRegistrado: boolean;
  /** Versión vigente de la política (hoy v3). */
  politicaVigente: string;
  /**
   * Versiones de política que existen. Opcional: solo el servidor la conoce;
   * el cliente siempre envía la vigente, así que no la necesita.
   */
  versionesConocidas?: readonly string[];
}

/** Solicitud ya validada y normalizada, lista para el dominio. */
export interface SolicitudValida {
  /** Estado pedido por canal (Map para preservar el orden y evitar duplicados por construcción). */
  canales: ReadonlyMap<Canal, boolean>;
  /** Celular normalizado (solo dígitos) o null si no se envió. */
  celular: string | null;
  versionPolitica: string;
}

export type ResultadoValidacion =
  | { ok: true; solicitud: SolicitudValida }
  | { ok: false; errores: ErrorCampoDto[] };

/** Objeto plano (no null, no arreglo). */
function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

/**
 * Valida el cuerpo de POST /api/v1/preferencias/{token}.
 *
 * Orden de las reglas:
 *  1. Forma (tipos, campos requeridos, canales conocidos y sin duplicados).
 *  2. Reglas de negocio que dependen de la forma ya válida:
 *     - SMS/WhatsApp solo pueden quedar activos con celular válido.
 *     - Activar un canal exige haber visto la política vigente (consentimiento informado).
 *       Revocar NUNCA se bloquea por la política: la revocatoria debe ser tan fácil como autorizar.
 *
 * Se acumulan todos los errores de forma (en vez de cortar en el primero) para que el
 * formulario los muestre juntos en el resumen de errores.
 */
export function validarSolicitudPreferencias(
  cuerpo: unknown,
  contexto: ContextoValidacion,
): ResultadoValidacion {
  if (!esObjeto(cuerpo)) {
    return { ok: false, errores: [{ campo: 'cuerpo', mensaje: MENSAJES.cuerpoInvalido }] };
  }

  const errores: ErrorCampoDto[] = [];
  const canales = new Map<Canal, boolean>();

  // --- 1. canales: arreglo con uno o más elementos {canal, activo} ---
  const canalesEntrada = cuerpo['canales'];
  if (!Array.isArray(canalesEntrada) || canalesEntrada.length === 0) {
    errores.push({ campo: 'canales', mensaje: MENSAJES.canalesRequeridos });
  } else if (canalesEntrada.length > CANALES.length) {
    // Más elementos que canales existentes implica necesariamente duplicados o basura:
    // se corta temprano para no iterar arreglos enormes enviados con mala intención.
    errores.push({ campo: 'canales', mensaje: MENSAJES.canalDuplicado });
  } else {
    canalesEntrada.forEach((item, indice) => {
      const ruta = `canales[${indice}]`;
      if (!esObjeto(item)) {
        errores.push({ campo: ruta, mensaje: MENSAJES.cuerpoInvalido });
        return;
      }
      const { canal, activo } = item;
      if (!esCanal(canal)) {
        errores.push({ campo: `${ruta}.canal`, mensaje: MENSAJES.canalDesconocido });
        return;
      }
      if (canales.has(canal)) {
        errores.push({ campo: `${ruta}.canal`, mensaje: MENSAJES.canalDuplicado });
        return;
      }
      if (typeof activo !== 'boolean') {
        // Se exige booleano estricto: "false" (string) o 0 no se interpretan, para evitar ambigüedad.
        errores.push({ campo: `${ruta}.activo`, mensaje: MENSAJES.activoInvalido });
        return;
      }
      canales.set(canal, activo);
    });
  }

  // --- 2. celular: opcional; si viene, debe ser válido tras normalizar ---
  let celular: string | null = null;
  const celularEntrada = cuerpo['celular'];
  if (celularEntrada !== undefined && celularEntrada !== null) {
    if (typeof celularEntrada !== 'string') {
      errores.push({ campo: 'celular', mensaje: MENSAJES.celularInvalido });
    } else if (celularEntrada.trim() !== '') {
      // Una cadena vacía se trata como "no envió celular" (campo opcional del formulario).
      const normalizado = normalizarCelular(celularEntrada);
      if (esCelularValido(normalizado)) celular = normalizado;
      else errores.push({ campo: 'celular', mensaje: MENSAJES.celularInvalido });
    }
  }

  // --- 3. version_politica: requerida, con formato vN y (si se conoce la lista) existente ---
  const versionEntrada = cuerpo['version_politica'];
  const versionConFormato =
    typeof versionEntrada === 'string' && PATRON_VERSION_POLITICA.test(versionEntrada);
  const versionExiste =
    versionConFormato &&
    (contexto.versionesConocidas === undefined ||
      contexto.versionesConocidas.includes(versionEntrada));
  if (!versionExiste) {
    errores.push({ campo: 'version_politica', mensaje: MENSAJES.politicaRequerida });
  }

  // Si la forma ya falló, no tiene sentido evaluar reglas de negocio sobre datos incompletos.
  if (errores.length > 0) return { ok: false, errores };

  // A partir de aquí TypeScript no puede inferirlo, pero versionEntrada es un string válido.
  const versionPolitica = versionEntrada as string;
  const activaAlguno = [...canales.values()].some(Boolean);

  // --- Regla de negocio: SMS/WhatsApp solo activos con celular válido (nuevo o ya registrado) ---
  const tieneCelular = celular !== null || contexto.tieneCelularRegistrado;
  const pideCanalConCelular = [...canales].some(([canal, activo]) => activo && requiereCelular(canal));
  if (pideCanalConCelular && !tieneCelular) {
    errores.push({ campo: 'celular', mensaje: MENSAJES.celularRequerido });
  }

  // --- Regla de negocio: activar exige la política vigente; revocar no ---
  if (activaAlguno && versionPolitica !== contexto.politicaVigente) {
    errores.push({ campo: 'version_politica', mensaje: MENSAJES.politicaDesactualizada });
  }

  if (errores.length > 0) return { ok: false, errores };
  return { ok: true, solicitud: { canales, celular, versionPolitica } };
}
