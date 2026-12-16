/**
 * Pruebas unitarias de las reglas compartidas. Como cliente y servidor usan este mismo código,
 * estas pruebas garantizan la coherencia de la validación en ambas capas.
 * @author Georgio
 */
import { describe, expect, it } from 'vitest';
import { esCelularValido, normalizarCelular } from './celular';
import { MENSAJES, validarSolicitudPreferencias, type ContextoValidacion } from './validacion';

const contexto: ContextoValidacion = {
  tieneCelularRegistrado: false,
  politicaVigente: 'v3',
  versionesConocidas: ['v1', 'v2', 'v3'],
};

describe('celular', () => {
  it.each([
    ['3104567821', '3104567821'],
    ['310 456 7821', '3104567821'],
    ['310-456-7821', '3104567821'],
    ['(310) 456.7821', '3104567821'],
    ['+57 310 456 7821', '3104567821'],
    ['573104567821', '3104567821'],
  ])('normaliza %s → %s', (entrada, esperado) => {
    expect(normalizarCelular(entrada)).toBe(esperado);
  });

  it.each(['3104567821', '3000000000', '3999999999'])('acepta %s', (valor) => {
    expect(esCelularValido(valor)).toBe(true);
  });

  it.each(['2104567821', '310456782', '31045678211', '310456782a', '', '+573104567821'])(
    'rechaza %s',
    (valor) => {
      expect(esCelularValido(valor)).toBe(false);
    },
  );
});

describe('validarSolicitudPreferencias', () => {
  it('acepta una solicitud mínima válida y normaliza el celular', () => {
    const r = validarSolicitudPreferencias(
      { canales: [{ canal: 'sms', activo: true }], celular: '310 456 7821', version_politica: 'v3' },
      contexto,
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.solicitud.celular).toBe('3104567821');
      expect([...r.solicitud.canales]).toEqual([['sms', true]]);
    }
  });

  it.each([null, [], 'texto', 42])('rechaza un cuerpo que no es objeto (%s)', (cuerpo) => {
    const r = validarSolicitudPreferencias(cuerpo, contexto);
    expect(r).toEqual({ ok: false, errores: [{ campo: 'cuerpo', mensaje: MENSAJES.cuerpoInvalido }] });
  });

  it('exige uno o más canales', () => {
    const r = validarSolicitudPreferencias({ canales: [], version_politica: 'v3' }, contexto);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores).toContainEqual({ campo: 'canales', mensaje: MENSAJES.canalesRequeridos });
  });

  it('rechaza canales desconocidos, duplicados y activo no booleano, señalando cada campo', () => {
    const r = validarSolicitudPreferencias(
      {
        canales: [
          { canal: 'fax', activo: true },
          { canal: 'correo', activo: 'false' },
          { canal: 'sms', activo: false },
        ],
        version_politica: 'v3',
      },
      contexto,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errores).toEqual([
        { campo: 'canales[0].canal', mensaje: MENSAJES.canalDesconocido },
        { campo: 'canales[1].activo', mensaje: MENSAJES.activoInvalido },
      ]);
    }
  });

  it('rechaza un canal repetido', () => {
    const r = validarSolicitudPreferencias(
      { canales: [{ canal: 'sms', activo: false }, { canal: 'sms', activo: true }], version_politica: 'v3' },
      contexto,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores).toEqual([{ campo: 'canales[1].canal', mensaje: MENSAJES.canalDuplicado }]);
  });

  it('corta temprano si llegan más elementos que canales existentes', () => {
    const canales = Array.from({ length: 1000 }, () => ({ canal: 'correo', activo: true }));
    const r = validarSolicitudPreferencias({ canales, version_politica: 'v3' }, contexto);
    expect(r.ok).toBe(false);
  });

  it('rechaza un celular inválido aunque no se activen canales que lo usen', () => {
    const r = validarSolicitudPreferencias(
      { canales: [{ canal: 'correo', activo: true }], celular: '2104567821', version_politica: 'v3' },
      contexto,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores).toEqual([{ campo: 'celular', mensaje: MENSAJES.celularInvalido }]);
  });

  it('trata el celular vacío como no enviado', () => {
    const r = validarSolicitudPreferencias(
      { canales: [{ canal: 'correo', activo: true }], celular: '   ', version_politica: 'v3' },
      contexto,
    );
    expect(r.ok && r.solicitud.celular).toBeNull();
  });

  it.each(['sms', 'whatsapp'])('no permite activar %s sin celular', (canal) => {
    const r = validarSolicitudPreferencias({ canales: [{ canal, activo: true }], version_politica: 'v3' }, contexto);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores).toEqual([{ campo: 'celular', mensaje: MENSAJES.celularRequerido }]);
  });

  it('permite activar SMS si el contacto ya tiene celular registrado', () => {
    const r = validarSolicitudPreferencias(
      { canales: [{ canal: 'sms', activo: true }], version_politica: 'v3' },
      { ...contexto, tieneCelularRegistrado: true },
    );
    expect(r.ok).toBe(true);
  });

  it('permite desactivar SMS sin celular (revocar nunca exige datos)', () => {
    const r = validarSolicitudPreferencias({ canales: [{ canal: 'sms', activo: false }], version_politica: 'v3' }, contexto);
    expect(r.ok).toBe(true);
  });

  it('exige version_politica con formato válido y existente', () => {
    for (const version of [undefined, '', '3', 'v0', 'v9', 3]) {
      const r = validarSolicitudPreferencias({ canales: [{ canal: 'correo', activo: false }], version_politica: version }, contexto);
      expect(r.ok, `versión ${String(version)}`).toBe(false);
    }
  });

  it('no permite ACTIVAR con una política desactualizada', () => {
    const r = validarSolicitudPreferencias({ canales: [{ canal: 'correo', activo: true }], version_politica: 'v2' }, contexto);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores).toEqual([{ campo: 'version_politica', mensaje: MENSAJES.politicaDesactualizada }]);
  });

  it('sí permite REVOCAR con una política desactualizada', () => {
    const r = validarSolicitudPreferencias(
      {
        canales: [
          { canal: 'correo', activo: false },
          { canal: 'sms', activo: false },
          { canal: 'whatsapp', activo: false },
        ],
        version_politica: 'v2',
      },
      contexto,
    );
    expect(r.ok).toBe(true);
  });
});
