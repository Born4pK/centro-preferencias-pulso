/**
 * Pruebas unitarias de piezas del cliente: token, formato y cliente HTTP.
 * @author Georgio
 */
import { describe, expect, it } from 'vitest';
import { crearClientePreferencias } from '../api/clientePreferencias';
import { formatearFecha, formatearLista, ultimosDigitos } from '../lib/formato';
import { obtenerToken } from '../lib/token';
import { DATOS_LAURA, respuesta, simularApi, TOKEN } from './ayudantes';

describe('obtenerToken', () => {
  it('lee ?t=, lo guarda solo en sessionStorage y lo quita de la URL conservando otros parámetros', () => {
    window.history.replaceState(null, '', `/?utm=correo&t=${TOKEN}#inicio`);
    expect(obtenerToken()).toBe(TOKEN);
    expect(window.location.search).toBe('?utm=correo');
    expect(window.location.hash).toBe('#inicio');
    expect(sessionStorage.length).toBe(1);
    expect(localStorage.length).toBe(0);
  });

  it('al recargar (sin ?t=) recupera el token de la sesión de la pestaña', () => {
    window.history.replaceState(null, '', `/?t=${TOKEN}`);
    obtenerToken();
    expect(obtenerToken()).toBe(TOKEN);
  });

  it('sin token devuelve null', () => {
    expect(obtenerToken()).toBeNull();
  });
});

describe('formato', () => {
  it('fecha en hora de Colombia', () => {
    // 00:41 UTC del 21 de noviembre = 19:41 del 20 de noviembre en Bogotá.
    expect(formatearFecha('2026-11-21T00:41:03.000Z')).toBe('20 de noviembre de 2026');
  });
  it('lista en español', () => {
    expect(formatearLista(['correo electrónico', 'SMS', 'WhatsApp'])).toBe('correo electrónico, SMS y WhatsApp');
  });
  it('últimos dígitos del celular enmascarado', () => {
    expect(ultimosDigitos('*******821')).toBe('821');
  });
});

describe('clientePreferencias', () => {
  const cliente = crearClientePreferencias({ esperar: async () => {} });

  it('codifica el token en la URL', async () => {
    const api = simularApi();
    await cliente.obtener('tp_a/b?c');
    expect(api.llamadas[0]?.url).toBe('/api/v1/preferencias/tp_a%2Fb%3Fc');
  });

  it.each([
    [200, { tipo: 'ok', datos: DATOS_LAURA }, DATOS_LAURA],
    [404, { tipo: 'no_encontrado' }, { codigo: 'x', mensaje: 'y' }],
    [410, { tipo: 'vencido' }, { codigo: 'x', mensaje: 'y' }],
    [500, { tipo: 'error' }, { codigo: 'x', mensaje: 'y' }],
  ])('traduce %i a un resultado explícito', async (estado, esperado, cuerpo) => {
    simularApi({ get: [respuesta(estado, cuerpo)] });
    expect(await cliente.obtener(TOKEN)).toEqual(esperado);
  });

  it('un 400 sin el formato esperado no se interpreta como éxito', async () => {
    simularApi({ post: [respuesta(400, { otra: 'cosa' })] });
    expect(await cliente.guardar(TOKEN, { canales: [], version_politica: 'v3' })).toEqual({ tipo: 'error' });
  });

  it('una respuesta 200 que no es JSON (p. ej. página de un proxy) es error, no éxito', async () => {
    simularApi({ get: [() => new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } })] });
    expect(await cliente.obtener(TOKEN)).toEqual({ tipo: 'error' });
  });

  it('reintenta ante 503 y fallo de red', async () => {
    const api = simularApi({ get: [respuesta(503), respuesta(200, DATOS_LAURA)] });
    expect((await cliente.obtener(TOKEN)).tipo).toBe('ok');
    expect(api.llamadas).toHaveLength(2);
  });
});
