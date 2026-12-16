/**
 * Configuración del servicio, leída de variables de entorno con valores por defecto seguros.
 *
 * Se centraliza aquí (en vez de leer process.env por todo el código) para que:
 *  - las pruebas construyan una configuración explícita sin tocar el entorno global;
 *  - llevar el corte a otra marca sea cambiar configuración, no código.
 *
 * @author Georgio
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Límite de solicitudes en una ventana de tiempo fija. */
export interface LimiteVentana {
  maximo: number;
  ventanaMs: number;
}

export interface Configuracion {
  host: string;
  puerto: number;
  /** Ruta del archivo SQLite; ':memory:' para pruebas y mediciones. */
  rutaBaseDatos: string;
  nivelRegistro: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  /** Marca a la que pertenece este despliegue (preparado para las otras 13 marcas). */
  marca: string;
  /** Versión vigente de la política de tratamiento de datos (v3 desde el 1 de septiembre de 2026). */
  politicaVigente: string;
  /** Versiones que existen; una solicitud con otra versión se rechaza. */
  versionesPolitica: readonly string[];
  /** El token vence a los 30 días de emitido. */
  vigenciaTokenMs: number;
  limites: {
    /** Límite por enlace (token): protege a cada contacto sin castigar a quienes comparten IP. */
    porToken: LimiteVentana;
    /** Límite por IP: alto a propósito, por la IP compartida de los operadores móviles (CGNAT). */
    porIp: LimiteVentana;
  };
  /** true solo si hay un proxy/gateway de confianza delante que fija X-Forwarded-For. */
  confiarEnProxy: boolean;
  /** Carpeta con el build del cliente para servirlo en el mismo origen; null para no servirlo. */
  directorioCliente: string | null;
  /** Cargar los datos de la sección 4.1 si la base está vacía. */
  sembrarDatosIniciales: boolean;
  /** Tamaño máximo del cuerpo de una solicitud. El POST legítimo pesa ~200 bytes. */
  limiteCuerpoBytes: number;
}

const UN_MINUTO_MS = 60_000;
const UN_DIA_MS = 24 * 60 * 60 * 1000;

/** Carpeta de este archivo, para calcular rutas relativas al paquete y no al directorio de trabajo. */
const DIRECTORIO_SRC = path.dirname(fileURLToPath(import.meta.url));

/** Lee un entero positivo del entorno; si es inválido, usa el valor por defecto (y no revienta en el arranque). */
function enteroPositivo(valor: string | undefined, porDefecto: number): number {
  const numero = Number(valor);
  return Number.isInteger(numero) && numero > 0 ? numero : porDefecto;
}

const NIVELES = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/** Construye la configuración a partir de un objeto de entorno (inyectable en pruebas). */
export function cargarConfiguracion(entorno: NodeJS.ProcessEnv = process.env): Configuracion {
  const nivel = entorno['NIVEL_REGISTRO'];
  return {
    host: entorno['HOST'] ?? '127.0.0.1',
    puerto: enteroPositivo(entorno['PUERTO'], 3000),
    rutaBaseDatos: entorno['RUTA_BD'] ?? path.resolve(DIRECTORIO_SRC, '..', 'data', 'preferencias.db'),
    nivelRegistro: NIVELES.find((n) => n === nivel) ?? 'info',
    marca: entorno['MARCA'] ?? 'cafe-montana-alta',
    politicaVigente: 'v3',
    versionesPolitica: ['v1', 'v2', 'v3'],
    vigenciaTokenMs: 30 * UN_DIA_MS,
    limites: {
      porToken: { maximo: enteroPositivo(entorno['LIMITE_POR_TOKEN'], 20), ventanaMs: UN_MINUTO_MS },
      // 1.200/min por IP: por encima del pico TOTAL esperado (900/min), así ni siquiera
      // el caso extremo "todo el tráfico sale por una sola IP de operador" se bloquea.
      porIp: { maximo: enteroPositivo(entorno['LIMITE_POR_IP'], 1200), ventanaMs: UN_MINUTO_MS },
    },
    confiarEnProxy: entorno['CONFIAR_EN_PROXY'] === 'true',
    directorioCliente: entorno['DIRECTORIO_CLIENTE'] ?? path.resolve(DIRECTORIO_SRC, '..', '..', 'client', 'dist'),
    sembrarDatosIniciales: entorno['SEMBRAR'] !== 'false',
    limiteCuerpoBytes: 4 * 1024,
  };
}
