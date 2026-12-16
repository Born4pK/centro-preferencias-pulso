/**
 * Medición de rendimiento (verificación no funcional, sección 7 del enunciado).
 *
 * Objetivo (sección 6): con 50 solicitudes concurrentes, p95 del POST ≤ 250 ms y del GET ≤ 150 ms.
 *
 * Cómo mide:
 *  - Levanta la aplicación REAL (crearAplicacion) sobre un archivo SQLite temporal en disco (WAL),
 *    no en memoria, para que el POST pague la escritura real.
 *  - Siembra 6.000 contactos sintéticos para que cada POST use un token distinto y obligue a escribir
 *    (cada POST desactiva un SMS activo → 1 evento nuevo por solicitud: el peor caso).
 *  - 50 "trabajadores" concurrentes con fetch (keep-alive) consumen una cola compartida.
 *  - Calcula p50/p95/p99 exactos sobre todas las muestras (autocannon no reporta p95).
 *  - Los registros se generan a nivel info (costo real de serializar) pero se descartan.
 *
 * Medición conservadora: el generador de carga corre en el MISMO proceso y hilo que el servidor, así
 * que compite con él por la CPU. Las latencias reales con el generador en otra máquina serían menores.
 *
 * Uso: npm run perf   (sale con código 1 si no se cumplen los umbrales)
 *
 * @author Georgio
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { crearAplicacion } from '../src/app';
import { cargarConfiguracion } from '../src/config';
import { enTransaccion } from '../src/db/conexion';
import { hashToken } from '../src/dominio/token';
import { ContactosRepositorio } from '../src/repositorios/contactos.repositorio';
import { PreferenciasRepositorio } from '../src/repositorios/preferencias.repositorio';

const CONCURRENCIA = 50;
const CONTACTOS_SINTETICOS = 6000;
const TOTAL_GET = 5000;
const TOTAL_POST = 5000;
const CALENTAMIENTO = 300;
const UMBRAL_P95_MS = { GET: 150, POST: 250 } as const;

interface Resultado {
  nombre: string;
  total: number;
  fallidas: number;
  duracionS: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
}

/** Percentil por el método "nearest rank" sobre muestras ordenadas. */
function percentil(ordenadas: number[], p: number): number {
  const indice = Math.min(ordenadas.length - 1, Math.max(0, Math.ceil((p / 100) * ordenadas.length) - 1));
  return ordenadas[indice]!;
}

/** Token sintético con el formato real (tp_ + alfanuméricos). */
const tokenSintetico = (i: number) => `tp_perf${String(i).padStart(15, '0')}`;

async function ejecutar(
  nombre: string,
  total: number,
  crear: (i: number) => { url: string; init?: RequestInit },
  esperado: number,
): Promise<Resultado> {
  const latencias: number[] = [];
  let siguiente = 0;
  let fallidas = 0;
  const inicio = performance.now();

  // Cada trabajador toma el siguiente índice libre: siempre hay exactamente CONCURRENCIA solicitudes en vuelo.
  const trabajador = async () => {
    for (;;) {
      const i = siguiente++;
      if (i >= total) return;
      const { url, init } = crear(i);
      const t0 = performance.now();
      const respuesta = await fetch(url, init);
      await respuesta.arrayBuffer(); // se mide hasta recibir el cuerpo completo, no solo las cabeceras
      latencias.push(performance.now() - t0);
      if (respuesta.status !== esperado) fallidas++;
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCIA }, trabajador));

  const duracionS = (performance.now() - inicio) / 1000;
  latencias.sort((a, b) => a - b);
  return {
    nombre,
    total,
    fallidas,
    duracionS,
    p50: percentil(latencias, 50),
    p95: percentil(latencias, 95),
    p99: percentil(latencias, 99),
    max: latencias.at(-1)!,
  };
}

async function principal(): Promise<void> {
  const directorio = mkdtempSync(path.join(tmpdir(), 'pulso-perf-'));
  const configuracion = {
    ...cargarConfiguracion({}),
    rutaBaseDatos: path.join(directorio, 'perf.db'),
    nivelRegistro: 'info' as const,
    directorioCliente: null,
    // Todas las solicitudes de la medición salen de 127.0.0.1: se levanta el techo por IP para medir el
    // endpoint y no el limitador (que igual se ejecuta en cada solicitud). El límite por token queda en 20/min.
    limites: { ...cargarConfiguracion({}).limites, porIp: { maximo: Number.MAX_SAFE_INTEGER, ventanaMs: 60_000 } },
  };

  const { app, db } = await crearAplicacion({ configuracion, destinoRegistros: { write: () => {} } });

  try {
    // --- Datos sintéticos: correo y SMS activos para cada contacto ---
    const contactos = new ContactosRepositorio(db);
    const preferencias = new PreferenciasRepositorio(db);
    const ahora = new Date();
    enTransaccion(db, () => {
      for (let i = 0; i < CONTACTOS_SINTETICOS; i++) {
        const id = `perf-${i}`;
        contactos.insertar(
          {
            id,
            marca: configuracion.marca,
            nombre: `Contacto ${i}`,
            correo: `contacto${i}@correo-ejemplo.co`,
            celular: `3${String(i).padStart(9, '0')}`,
            tokenHash: hashToken(tokenSintetico(i)),
            tokenEmitidoEn: ahora,
          },
          ahora,
        );
        for (const canal of ['correo', 'sms'] as const) {
          preferencias.registrar({ contactoId: id, canal, activo: true, registradoEn: ahora, origen: 'perf', versionPolitica: 'v3' });
        }
      }
    });

    const direccion = await app.listen({ host: '127.0.0.1', port: 0 });
    const url = (i: number) => `${direccion}/api/v1/preferencias/${tokenSintetico(i % CONTACTOS_SINTETICOS)}`;

    // Calentamiento: JIT, caché de sentencias y conexiones keep-alive (no se mide). Usa los últimos tokens.
    await ejecutar('calentamiento', CALENTAMIENTO, (i) => ({ url: url(CONTACTOS_SINTETICOS - 1 - i) }), 200);

    const get = await ejecutar('GET', TOTAL_GET, (i) => ({ url: url(i) }), 200);
    const post = await ejecutar(
      'POST',
      TOTAL_POST,
      (i) => ({
        url: url(i),
        init: {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          // Desactivar SMS (estaba activo) → cada POST escribe un evento: peor caso.
          body: JSON.stringify({ canales: [{ canal: 'sms', activo: false }], version_politica: 'v3' }),
        },
      }),
      201,
    );

    // --- Reporte ---
    const fila = (r: Resultado) => ({
      endpoint: r.nombre,
      solicitudes: r.total,
      fallidas: r.fallidas,
      'req/s': Math.round(r.total / r.duracionS),
      'p50 ms': r.p50.toFixed(1),
      'p95 ms': r.p95.toFixed(1),
      'p99 ms': r.p99.toFixed(1),
      'max ms': r.max.toFixed(1),
      'umbral p95': `${UMBRAL_P95_MS[r.nombre as 'GET' | 'POST']} ms`,
    });
    console.log(`\nMedición con ${CONCURRENCIA} solicitudes concurrentes (Node ${process.version}, ${process.platform})`);
    console.table([fila(get), fila(post)]);

    const fallos: string[] = [];
    for (const r of [get, post]) {
      const umbral = UMBRAL_P95_MS[r.nombre as 'GET' | 'POST'];
      if (r.p95 > umbral) fallos.push(`${r.nombre}: p95 ${r.p95.toFixed(1)} ms > ${umbral} ms`);
      if (r.fallidas > 0) fallos.push(`${r.nombre}: ${r.fallidas} respuestas con código inesperado`);
    }
    if (fallos.length > 0) {
      console.error(`\nNO CUMPLE:\n - ${fallos.join('\n - ')}`);
      process.exitCode = 1;
    } else {
      console.log('\nCUMPLE: p95 dentro de los umbrales y 0 respuestas fallidas.');
    }
  } finally {
    await app.close();
    rmSync(directorio, { recursive: true, force: true });
  }
}

await principal();
