/**
 * POST /api/v1/preferencias/{token} — reglas de negocio de la Parte 1.
 * @author Georgio
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MENSAJES } from '@pulso/shared';
import { AHORA, canal, crearContexto, ruta, todos, TOKENS } from './ayudantes';

describe('POST /api/v1/preferencias/:token', () => {
  let ctx: Awaited<ReturnType<typeof crearContexto>>;
  beforeEach(async () => {
    ctx = await crearContexto();
  });
  afterEach(() => ctx.cerrar());

  const post = (token: string, payload: unknown) =>
    ctx.app.inject({ method: 'POST', url: ruta(token), payload: payload as object });

  describe('registro de cambios (prueba de autorización)', () => {
    it('201: desactivar SMS registra un evento con fecha, origen centro-preferencias y versión de política', async () => {
      const antes = ctx.historial('c-1001').length;
      const r = await post(TOKENS.laura, { canales: [{ canal: 'sms', activo: false }], version_politica: 'v3' });

      expect(r.statusCode).toBe(201);
      expect(canal(r.json(), 'sms')).toEqual({ canal: 'sms', activo: false, actualizado_en: AHORA.toISOString() });

      const historial = ctx.historial('c-1001');
      expect(historial).toHaveLength(antes + 1);
      expect(historial.at(-1)).toEqual({
        contactoId: 'c-1001',
        canal: 'sms',
        activo: false,
        registradoEn: AHORA,
        origen: 'centro-preferencias',
        versionPolitica: 'v3',
      });
    });

    it('201: la respuesta tiene el mismo formato del GET con el estado resultante', async () => {
      const r = await post(TOKENS.laura, { canales: todos(true, false, false), version_politica: 'v3' });
      const get = await ctx.app.inject({ method: 'GET', url: ruta(TOKENS.laura) });
      expect(r.json()).toEqual(get.json());
    });

    it('si la solicitud no cambia el estado de un canal, no registra nada para ese canal', async () => {
      const antes = ctx.historial('c-1001');
      // Estado actual de Laura: correo sí, sms sí, whatsapp nunca registrado (= no).
      const r = await post(TOKENS.laura, { canales: todos(true, true, false), version_politica: 'v3' });

      expect(r.statusCode).toBe(201);
      expect(ctx.historial('c-1001')).toEqual(antes);
      // Las fechas siguen siendo las de los eventos originales.
      expect(canal(r.json(), 'correo')?.actualizado_en).toBe('2025-03-14T21:20:11.000Z');
    });

    it('solo registra los canales que cambian cuando llegan varios', async () => {
      const antes = ctx.historial('c-1003').length;
      // c-1003: correo sí, sms nunca, whatsapp sí. Pide: correo sí (igual), sms no (igual), whatsapp no (cambia).
      await post(TOKENS.mafe, { canales: todos(true, false, false), version_politica: 'v3' });
      const nuevos = ctx.historial('c-1003').slice(antes);
      expect(nuevos.map((e) => [e.canal, e.activo])).toEqual([['whatsapp', false]]);
    });

    it('es idempotente: repetir la misma solicitud (p. ej. un reintento tras un corte) no duplica registros', async () => {
      const cuerpo = { canales: [{ canal: 'sms', activo: false }], version_politica: 'v3' };
      await post(TOKENS.laura, cuerpo);
      const despuesDelPrimero = ctx.historial('c-1001').length;
      const segundo = await post(TOKENS.laura, cuerpo);
      expect(segundo.statusCode).toBe(201);
      expect(ctx.historial('c-1001')).toHaveLength(despuesDelPrimero);
    });

    it('conserva el historial: desactivar y reactivar deja dos eventos nuevos, no reemplaza', async () => {
      const antes = ctx.historial('c-1001').length;
      await post(TOKENS.laura, { canales: [{ canal: 'sms', activo: false }], version_politica: 'v3' });
      ctx.reloj.avanzar(60_000);
      await post(TOKENS.laura, { canales: [{ canal: 'sms', activo: true }], version_politica: 'v3' });
      expect(ctx.historial('c-1001')).toHaveLength(antes + 2);
    });
  });

  describe('darse de baja de todo', () => {
    it('deja inactivos los tres canales y registra solo los que estaban activos', async () => {
      const antes = ctx.historial('c-1001').length;
      const r = await post(TOKENS.laura, { canales: todos(false, false, false), version_politica: 'v3' });

      expect(r.statusCode).toBe(201);
      expect(r.json().canales.map((c: { activo: boolean }) => c.activo)).toEqual([false, false, false]);
      // correo y sms estaban activos → 2 eventos; whatsapp nunca estuvo activo → 0 eventos.
      const nuevos = ctx.historial('c-1001').slice(antes);
      expect(nuevos.map((e) => e.canal)).toEqual(['correo', 'sms']);
    });

    it('funciona para un contacto sin celular (revocar nunca exige datos)', async () => {
      const r = await post(TOKENS.sinCelular, { canales: todos(false, false, false), version_politica: 'v3' });
      expect(r.statusCode).toBe(201);
    });

    it('funciona aunque el contacto haya visto una política anterior (revocar no se condiciona)', async () => {
      const r = await post(TOKENS.laura, { canales: todos(false, false, false), version_politica: 'v2' });
      expect(r.statusCode).toBe(201);
      expect(ctx.historial('c-1001').at(-1)?.versionPolitica).toBe('v2');
    });
  });

  describe('SMS y WhatsApp requieren celular válido', () => {
    it.each(['sms', 'whatsapp'])('400: no se puede activar %s si el contacto no tiene celular', async (nombre) => {
      const r = await post(TOKENS.sinCelular, { canales: [{ canal: nombre, activo: true }], version_politica: 'v3' });
      expect(r.statusCode).toBe(400);
      expect(r.json()).toEqual({ errores: [{ campo: 'celular', mensaje: MENSAJES.celularRequerido }] });
      expect(ctx.historial('c-9001')).toHaveLength(0);
    });

    it('201: se puede activar SMS enviando un celular válido en la misma solicitud', async () => {
      const r = await post(TOKENS.sinCelular, {
        canales: [{ canal: 'sms', activo: true }],
        celular: '300 123 4567',
        version_politica: 'v3',
      });
      expect(r.statusCode).toBe(201);
      expect(r.json().contacto.celular).toBe('*******567');
      expect(canal(r.json(), 'sms')?.activo).toBe(true);
      expect(ctx.celularEnBase('c-9001')).toBe('3001234567');
    });

    it.each(['2104567821', '310456782', '31045678901', 'abc'])('400: celular inválido (%s) y no se guarda nada', async (celular) => {
      const antes = ctx.historial('c-1001').length;
      const r = await post(TOKENS.laura, { canales: [{ canal: 'sms', activo: false }], celular, version_politica: 'v3' });
      expect(r.statusCode).toBe(400);
      expect(r.json()).toEqual({ errores: [{ campo: 'celular', mensaje: MENSAJES.celularInvalido }] });
      // Atomicidad: aunque el cambio de SMS era válido, no se registró por el error del celular.
      expect(ctx.historial('c-1001')).toHaveLength(antes);
      expect(ctx.celularEnBase('c-1001')).toBe('3104567821');
    });

    it('actualizar el celular sin cambiar canales no crea eventos de preferencia', async () => {
      const antes = ctx.historial('c-1001').length;
      const r = await post(TOKENS.laura, { canales: todos(true, true, false), celular: '3209998877', version_politica: 'v3' });
      expect(r.statusCode).toBe(201);
      expect(ctx.celularEnBase('c-1001')).toBe('3209998877');
      expect(ctx.historial('c-1001')).toHaveLength(antes);
    });
  });

  describe('versión de la política', () => {
    it('400: activar un canal con una política desactualizada', async () => {
      const r = await post(TOKENS.mafe, { canales: [{ canal: 'sms', activo: true }], version_politica: 'v2' });
      expect(r.statusCode).toBe(400);
      expect(r.json().errores).toEqual([{ campo: 'version_politica', mensaje: MENSAJES.politicaDesactualizada }]);
    });

    it.each([undefined, 'v9', 'tres'])('400: versión ausente o inexistente (%s)', async (version_politica) => {
      const r = await post(TOKENS.laura, { canales: [{ canal: 'sms', activo: false }], version_politica });
      expect(r.statusCode).toBe(400);
      expect(r.json().errores[0].campo).toBe('version_politica');
    });
  });

  describe('validación de forma', () => {
    it.each([
      [{ canales: [], version_politica: 'v3' }, 'canales'],
      [{ version_politica: 'v3' }, 'canales'],
      [{ canales: [{ canal: 'fax', activo: true }], version_politica: 'v3' }, 'canales[0].canal'],
      [{ canales: [{ canal: 'sms', activo: 'no' }], version_politica: 'v3' }, 'canales[0].activo'],
      [{ canales: [{ canal: 'sms', activo: false }, { canal: 'sms', activo: true }], version_politica: 'v3' }, 'canales[1].canal'],
    ])('400 con el campo señalado: %j', async (cuerpo, campo) => {
      const r = await post(TOKENS.laura, cuerpo);
      expect(r.statusCode).toBe(400);
      expect(r.json().errores.map((e: { campo: string }) => e.campo)).toContain(campo);
    });

    it('400: JSON mal formado responde con el formato del contrato', async () => {
      const r = await ctx.app.inject({
        method: 'POST',
        url: ruta(TOKENS.laura),
        headers: { 'content-type': 'application/json' },
        payload: '{"canales": [',
      });
      expect(r.statusCode).toBe(400);
      expect(r.json()).toEqual({ errores: [{ campo: 'cuerpo', mensaje: MENSAJES.cuerpoInvalido }] });
    });

    it('400: intento de prototype pollution', async () => {
      const r = await ctx.app.inject({
        method: 'POST',
        url: ruta(TOKENS.laura),
        headers: { 'content-type': 'application/json' },
        payload: '{"__proto__": {"admin": true}, "canales": [{"canal":"sms","activo":false}], "version_politica":"v3"}',
      });
      expect(r.statusCode).toBe(400);
    });

    it('415: content-type distinto de JSON', async () => {
      const r = await ctx.app.inject({
        method: 'POST',
        url: ruta(TOKENS.laura),
        headers: { 'content-type': 'text/plain' },
        payload: 'hola',
      });
      expect(r.statusCode).toBe(415);
      expect(r.json().codigo).toBe('tipo_contenido_no_soportado');
    });

    it('413: cuerpo demasiado grande', async () => {
      const r = await post(TOKENS.laura, { relleno: 'x'.repeat(10_000) });
      expect(r.statusCode).toBe(413);
      expect(r.json().codigo).toBe('cuerpo_demasiado_grande');
    });
  });

  describe('token', () => {
    it('404: token inexistente', async () => {
      const r = await post('tp_NoExisteNoExiste0000', { canales: todos(false, false, false), version_politica: 'v3' });
      expect(r.statusCode).toBe(404);
    });

    it('410: token vencido, y no registra nada', async () => {
      const antes = ctx.historial('c-1002').length;
      const r = await post(TOKENS.andres, { canales: todos(false, false, false), version_politica: 'v3' });
      expect(r.statusCode).toBe(410);
      expect(ctx.historial('c-1002')).toHaveLength(antes);
    });

    it('el token se valida antes que el cuerpo: un token vencido con cuerpo inválido responde 410', async () => {
      const r = await post(TOKENS.andres, { basura: true });
      expect(r.statusCode).toBe(410);
    });
  });
});
