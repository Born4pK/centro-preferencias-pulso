/**
 * GET /api/v1/preferencias/{token}
 * @author Georgio
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hashToken } from '../src/dominio/token';
import { ContactosRepositorio } from '../src/repositorios/contactos.repositorio';
import { AHORA, crearContexto, ruta, TOKENS, UN_DIA_MS } from './ayudantes';

describe('GET /api/v1/preferencias/:token', () => {
  let ctx: Awaited<ReturnType<typeof crearContexto>>;
  beforeEach(async () => {
    ctx = await crearContexto();
  });
  afterEach(() => ctx.cerrar());

  it('200: devuelve el contacto enmascarado y el estado actual de los tres canales (último evento por canal)', async () => {
    const r = await ctx.app.inject({ method: 'GET', url: ruta(TOKENS.laura) });

    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({
      contacto: { nombre: 'Laura', correo: 'la***@correo-ejemplo.co', celular: '*******821' },
      canales: [
        { canal: 'correo', activo: true, actualizado_en: '2025-03-14T21:20:11.000Z' },
        // c-1001 tiene 3 eventos de SMS (sí → no → sí): manda el último, 2026-11-20 19:41:03 hora Colombia.
        { canal: 'sms', activo: true, actualizado_en: '2026-11-21T00:41:03.000Z' },
        // Nunca registró WhatsApp: inactivo y sin fecha.
        { canal: 'whatsapp', activo: false, actualizado_en: null },
      ],
      politica_vigente: 'v3',
    });
  });

  it('200: un canal nunca registrado aparece inactivo con actualizado_en null', async () => {
    const r = await ctx.app.inject({ method: 'GET', url: ruta(TOKENS.mafe) });
    expect(r.json().canales).toEqual([
      { canal: 'correo', activo: true, actualizado_en: '2026-01-10T17:30:00.000Z' },
      { canal: 'sms', activo: false, actualizado_en: null },
      { canal: 'whatsapp', activo: true, actualizado_en: '2026-01-10T17:30:00.000Z' },
    ]);
  });

  it('200: celular null cuando el contacto no tiene celular', async () => {
    const r = await ctx.app.inject({ method: 'GET', url: ruta(TOKENS.sinCelular) });
    expect(r.json().contacto.celular).toBeNull();
  });

  it('nunca expone el nombre completo, el correo completo ni el celular completo', async () => {
    const r = await ctx.app.inject({ method: 'GET', url: ruta(TOKENS.laura) });
    expect(r.body).not.toContain('Restrepo');
    expect(r.body).not.toContain('laura.restrepo@');
    expect(r.body).not.toContain('3104567821');
  });

  it('404: token inexistente con formato válido', async () => {
    const r = await ctx.app.inject({ method: 'GET', url: ruta('tp_NoExisteNoExiste0000') });
    expect(r.statusCode).toBe(404);
    expect(r.json()).toEqual({ codigo: 'enlace_no_encontrado', mensaje: expect.any(String) });
  });

  it.each(['abc', 'tp_corto', 'tp_con-guion-medio-123456', "tp_' OR 1=1 --"])('404: token mal formado (%s) sin tocar la base', async (token) => {
    const r = await ctx.app.inject({ method: 'GET', url: ruta(encodeURIComponent(token)) });
    expect(r.statusCode).toBe(404);
  });

  it('410: token vencido (c-1002, emitido hace 45 días)', async () => {
    const r = await ctx.app.inject({ method: 'GET', url: ruta(TOKENS.andres) });
    expect(r.statusCode).toBe(410);
    expect(r.json()).toEqual({ codigo: 'enlace_vencido', mensaje: expect.any(String) });
  });

  it('410: el token vence exactamente a los 30 días de emitido', async () => {
    // Laura recibió el token hace 2 días: le quedan 28.
    ctx.reloj.avanzar(28 * UN_DIA_MS - 1);
    expect((await ctx.app.inject({ method: 'GET', url: ruta(TOKENS.laura) })).statusCode).toBe(200);
    ctx.reloj.avanzar(1);
    expect((await ctx.app.inject({ method: 'GET', url: ruta(TOKENS.laura) })).statusCode).toBe(410);
  });

  it('404: un token válido de OTRA marca no sirve en este despliegue (aislamiento entre las 14 marcas)', async () => {
    const tokenOtraMarca = 'tp_OtraMarcaTokenValido1';
    new ContactosRepositorio(ctx.db).insertar(
      {
        id: 'c-otra-1',
        marca: 'otra-marca',
        nombre: 'Persona De Otra Marca',
        correo: 'otra@correo-ejemplo.co',
        celular: null,
        tokenHash: hashToken(tokenOtraMarca),
        tokenEmitidoEn: AHORA,
      },
      AHORA,
    );
    const r = await ctx.app.inject({ method: 'GET', url: ruta(tokenOtraMarca) });
    expect(r.statusCode).toBe(404);
  });
});
