/**
 * Cliente HTTP del API de preferencias.
 *
 * Lección del incidente del 3 de diciembre (INCIDENTE.md): la versión 2.3 emitía
 * "preferencias_guardadas" aunque el servidor respondiera 429 o 400, y la persona creía que se había
 * dado de baja. Aquí cada respuesta se traduce a un resultado EXPLÍCITO (unión discriminada) y la
 * interfaz solo puede mostrar "guardado" con un { tipo: 'ok' }, que únicamente sale de un 200/201.
 *
 * Reintentos: ante 429, 503 o fallo de red se reintenta con espera (Retry-After o backoff exponencial).
 * Es seguro reintentar el POST porque el servidor es idempotente: enviar dos veces la misma elección no
 * duplica registros.
 *
 * @author Georgio
 */
import type { ErrorCampoDto, PreferenciasDto, SolicitudPreferenciasDto } from '@pulso/shared';

export type ResultadoApi =
  | { tipo: 'ok'; datos: PreferenciasDto }
  | { tipo: 'validacion'; errores: ErrorCampoDto[] }
  | { tipo: 'no_encontrado' }
  | { tipo: 'vencido' }
  | { tipo: 'limite' }
  | { tipo: 'error' };

export interface ClientePreferencias {
  obtener(token: string): Promise<ResultadoApi>;
  guardar(token: string, cuerpo: SolicitudPreferenciasDto): Promise<ResultadoApi>;
}

export interface OpcionesCliente {
  /** Función de espera (inyectable para que las pruebas no esperen de verdad). */
  esperar?: (ms: number) => Promise<void>;
  /** Reintentos adicionales ante 429/503/red. */
  reintentos?: number;
  /** Tiempo máximo por intento. En móviles con mala señal, mejor fallar claro que quedarse colgado. */
  tiempoMaximoMs?: number;
  /** Espera máxima que se acepta hacer de forma automática antes de rendirse y avisar. */
  esperaMaximaMs?: number;
}

const esperarReal = (ms: number) => new Promise<void>((resolver) => setTimeout(resolver, ms));

/** Lee Retry-After (segundos) → milisegundos; null si no viene o no es un número. */
function leerRetryAfter(respuesta: Response): number | null {
  const valor = respuesta.headers.get('retry-after');
  if (valor === null) return null;
  const segundos = Number(valor);
  return Number.isFinite(segundos) && segundos >= 0 ? segundos * 1000 : null;
}

/** Interpreta la respuesta final (no reintentable) según el contrato 4.2. */
async function interpretar(respuesta: Response): Promise<ResultadoApi> {
  try {
    switch (respuesta.status) {
      case 200:
      case 201:
        return { tipo: 'ok', datos: (await respuesta.json()) as PreferenciasDto };
      case 400: {
        const cuerpo = (await respuesta.json()) as { errores?: ErrorCampoDto[] };
        return Array.isArray(cuerpo.errores) ? { tipo: 'validacion', errores: cuerpo.errores } : { tipo: 'error' };
      }
      case 404:
        return { tipo: 'no_encontrado' };
      case 410:
        return { tipo: 'vencido' };
      case 429:
        return { tipo: 'limite' };
      default:
        return { tipo: 'error' };
    }
  } catch {
    // Cuerpo que no es JSON (p. ej. una página de error de un proxy): nunca se asume éxito.
    return { tipo: 'error' };
  }
}

export function crearClientePreferencias(opciones: OpcionesCliente = {}): ClientePreferencias {
  const esperar = opciones.esperar ?? esperarReal;
  const reintentos = opciones.reintentos ?? 2;
  const tiempoMaximoMs = opciones.tiempoMaximoMs ?? 10_000;
  const esperaMaximaMs = opciones.esperaMaximaMs ?? 5_000;

  async function solicitar(token: string, init: RequestInit): Promise<ResultadoApi> {
    // encodeURIComponent: el token es opaco; nunca se concatena sin escapar.
    const url = `/api/v1/preferencias/${encodeURIComponent(token)}`;

    for (let intento = 0; ; intento++) {
      const backoffMs = 400 * 2 ** intento; // 400 ms, 800 ms, ...
      let respuesta: Response;
      try {
        // fetch global se resuelve en cada llamada (no se captura al crear el cliente) para poder simularlo en pruebas.
        respuesta = await fetch(url, {
          ...init,
          headers: { accept: 'application/json', ...(init.body ? { 'content-type': 'application/json' } : {}) },
          credentials: 'same-origin',
          cache: 'no-store',
          signal: AbortSignal.timeout(tiempoMaximoMs),
        });
      } catch {
        // Red caída o tiempo agotado.
        if (intento < reintentos) {
          await esperar(backoffMs);
          continue;
        }
        return { tipo: 'error' };
      }

      if ((respuesta.status === 429 || respuesta.status === 503) && intento < reintentos) {
        const esperaMs = leerRetryAfter(respuesta) ?? backoffMs;
        // Si el servidor pide esperar mucho, no se deja a la persona mirando un "guardando…" eterno:
        // se le avisa con claridad que NO se guardó para que decida.
        if (esperaMs <= esperaMaximaMs) {
          await esperar(esperaMs);
          continue;
        }
      }
      return interpretar(respuesta);
    }
  }

  return {
    obtener: (token) => solicitar(token, { method: 'GET' }),
    guardar: (token, cuerpo) => solicitar(token, { method: 'POST', body: JSON.stringify(cuerpo) }),
  };
}
