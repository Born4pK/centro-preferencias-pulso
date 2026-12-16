/**
 * Seguridad y operación: cabeceras, registros sin datos personales, límites de tasa y errores.
 * @author Georgio
 */
import { afterEach, describe, expect, it } from 'vitest';
import { crearContexto, ruta, todos, TOKENS } from './ayudantes';

describe('cabeceras de seguridad', () => {
  let ctx: Awaited<ReturnType<typeof crearContexto>>;
  afterEach(() => ctx.cerrar());

  it('las respuestas del API no se cachean y traen CSP estricta, no-referrer y nosniff', async () => {
    ctx = await crearContexto();
    const r = await ctx.app.inject({ method: 'GET', url: ruta(TOKENS.laura) });
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.headers['content-security-policy']).toContain("default-src 'none'");
    expect(r.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(r.headers['referrer-policy']).toBe('no-referrer');
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['x-robots-tag']).toContain('noindex');
  });

  it('los errores también llevan cabeceras de seguridad y no-store', async () => {
    ctx = await crearContexto();
    const r = await ctx.app.inject({ method: 'GET', url: ruta(TOKENS.andres) });
    expect(r.statusCode).toBe(410);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.headers['referrer-policy']).toBe('no-referrer');
  });

  it('una ruta inexistente responde 404 con { codigo, mensaje }', async () => {
    ctx = await crearContexto();
    const r = await ctx.app.inject({ method: 'GET', url: '/api/v1/otra-cosa' });
    expect(r.statusCode).toBe(404);
    expect(r.json()).toEqual({ codigo: 'recurso_no_encontrado', mensaje: expect.any(String) });
  });

  it('un error inesperado responde 500 genérico, sin detalles internos', async () => {
    ctx = await crearContexto();
    ctx.db.exec('DROP TRIGGER preferencia_sin_actualizar; DROP TABLE preferencia;'); // provoca un fallo de SQL
    const r = await ctx.app.inject({ method: 'GET', url: ruta(TOKENS.laura) });
    expect(r.statusCode).toBe(500);
    expect(r.json()).toEqual({ codigo: 'error_interno', mensaje: expect.any(String) });
    expect(r.body).not.toMatch(/sqlite|preferencia|stack/i);
  });
});

describe('registros sin datos personales ni token', () => {
  it('ninguna línea contiene el token, el nombre, el correo, el celular ni la IP', async () => {
    const ctx = await crearContexto();
    try {
      await ctx.app.inject({ method: 'GET', url: ruta(TOKENS.laura), remoteAddress: '191.95.12.40' });
      await ctx.app.inject({
        method: 'POST',
        url: ruta(TOKENS.laura),
        remoteAddress: '191.95.12.40',
        payload: { canales: [{ canal: 'sms', activo: false }], celular: '3001112233', version_politica: 'v3' },
      });
      await ctx.app.inject({
        method: 'POST',
        url: ruta(TOKENS.laura),
        payload: { canales: [{ canal: 'sms', activo: true }], celular: '2001112233', version_politica: 'v3' },
      });

      const todo = ctx.lineas.join('\n');
      expect(ctx.lineas.length).toBeGreaterThan(0);
      for (const prohibido of [TOKENS.laura, 'Laura', 'Restrepo', 'laura.restrepo', '3104567821', '3001112233', '2001112233', '191.95.12.40']) {
        expect(todo, `los registros contienen "${prohibido}"`).not.toContain(prohibido);
      }
    } finally {
      await ctx.cerrar();
    }
  });

  it('registra el evento de negocio con el resumen del token y los canales cambiados', async () => {
    const ctx = await crearContexto();
    try {
      await ctx.app.inject({ method: 'POST', url: ruta(TOKENS.laura), payload: { canales: [{ canal: 'sms', activo: false }], version_politica: 'v3' } });
      const evento = ctx.lineas.map((l) => JSON.parse(l)).find((l) => l.evento === 'preferencias_registradas');
      expect(evento).toMatchObject({ cambios: 'sms:false', celular_actualizado: false, tok: expect.stringMatching(/^#[0-9a-f]{8}$/) });

      const solicitud = ctx.lineas.map((l) => JSON.parse(l)).find((l) => l.evento === 'solicitud');
      expect(solicitud).toMatchObject({ metodo: 'POST', ruta: '/api/v1/preferencias/:token', estado: 201 });
    } finally {
      await ctx.cerrar();
    }
  });
});

describe('límites de tasa', () => {
  it('429 con Retry-After cuando UN enlace supera su límite, y se recupera al pasar la ventana', async () => {
    const ctx = await crearContexto({ limites: { porToken: { maximo: 3, ventanaMs: 60_000 }, porIp: { maximo: 1000, ventanaMs: 60_000 } } });
    try {
      for (let i = 0; i < 3; i++) {
        expect((await ctx.app.inject({ method: 'GET', url: ruta(TOKENS.laura) })).statusCode).toBe(200);
      }
      const bloqueada = await ctx.app.inject({ method: 'GET', url: ruta(TOKENS.laura) });
      expect(bloqueada.statusCode).toBe(429);
      expect(bloqueada.json()).toEqual({ codigo: 'demasiadas_solicitudes', mensaje: expect.any(String) });
      expect(Number(bloqueada.headers['retry-after'])).toBeGreaterThan(0);

      ctx.reloj.avanzar(60_000);
      expect((await ctx.app.inject({ method: 'GET', url: ruta(TOKENS.laura) })).statusCode).toBe(200);
    } finally {
      await ctx.cerrar();
    }
  });

  it('regresión del incidente: muchas personas detrás de la MISMA IP (CGNAT) no se bloquean entre sí', async () => {
    // Configuración por defecto de producción: 20/min por token, 1.200/min por IP.
    const ctx = await crearContexto();
    const ipOperador = '191.95.12.40';
    try {
      // En la 2.3, con límite de 20/min por IP, la solicitud 21 de esa IP ya recibía 429.
      // Aquí 3 contactos distintos hacen 25 POST en total desde la misma IP: todos deben pasar.
      const tokens = [TOKENS.laura, TOKENS.mafe, TOKENS.sinCelular];
      const estados: number[] = [];
      for (let i = 0; i < 25; i++) {
        const token = tokens[i % tokens.length]!;
        const activo = i % 2 === 0;
        const r = await ctx.app.inject({
          method: 'POST',
          url: ruta(token),
          remoteAddress: ipOperador,
          payload: { canales: [{ canal: 'correo', activo }], version_politica: 'v3' },
        });
        estados.push(r.statusCode);
      }
      expect(estados.every((e) => e === 201)).toBe(true);
    } finally {
      await ctx.cerrar();
    }
  });

  it('el techo por IP sigue protegiendo contra abuso desde una sola IP', async () => {
    const ctx = await crearContexto({ limites: { porToken: { maximo: 1000, ventanaMs: 60_000 }, porIp: { maximo: 5, ventanaMs: 60_000 } } });
    try {
      const estados: number[] = [];
      for (let i = 0; i < 6; i++) {
        estados.push((await ctx.app.inject({ method: 'GET', url: ruta(TOKENS.laura), remoteAddress: '10.0.0.1' })).statusCode);
      }
      expect(estados).toEqual([200, 200, 200, 200, 200, 429]);
      // Otra IP no se ve afectada.
      expect((await ctx.app.inject({ method: 'GET', url: ruta(TOKENS.laura), remoteAddress: '10.0.0.2' })).statusCode).toBe(200);
    } finally {
      await ctx.cerrar();
    }
  });

  it('un 429 nunca registra cambios', async () => {
    const ctx = await crearContexto({ limites: { porToken: { maximo: 1, ventanaMs: 60_000 }, porIp: { maximo: 1000, ventanaMs: 60_000 } } });
    try {
      await ctx.app.inject({ method: 'GET', url: ruta(TOKENS.laura) });
      const antes = ctx.historial('c-1001').length;
      const r = await ctx.app.inject({ method: 'POST', url: ruta(TOKENS.laura), payload: { canales: todos(false, false, false), version_politica: 'v3' } });
      expect(r.statusCode).toBe(429);
      expect(ctx.historial('c-1001')).toHaveLength(antes);
    } finally {
      await ctx.cerrar();
    }
  });
});
