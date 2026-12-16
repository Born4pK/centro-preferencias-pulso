/**
 * Pruebas unitarias del dominio y la persistencia (sin HTTP).
 * @author Georgio
 */
import { describe, expect, it } from 'vitest';
import { abrirBaseDatos, migrar } from '../src/db/conexion';
import { sembrarDatosIniciales } from '../src/db/semilla';
import { enmascararCelular, enmascararCorreo, primerNombre } from '../src/dominio/enmascarar';
import { hashToken, resumenToken, tieneFormatoDeToken, tokenVencido } from '../src/dominio/token';
import { LimitadorVentanaFija } from '../src/http/limitador';
import { RelojManual } from '../src/reloj';
import { PreferenciasRepositorio } from '../src/repositorios/preferencias.repositorio';
import { AHORA, TOKENS, UN_DIA_MS } from './ayudantes';

describe('enmascarado', () => {
  it.each([
    ['Laura Restrepo Gil', 'Laura'],
    ['  María Fernanda Ospina ', 'María'],
    ['Andrés', 'Andrés'],
  ])('primerNombre(%s) = %s', (entrada, esperado) => expect(primerNombre(entrada)).toBe(esperado));

  it.each([
    ['laura.restrepo@correo-ejemplo.co', 'la***@correo-ejemplo.co'],
    ['ab@x.co', 'a***@x.co'],
    ['a@x.co', 'a***@x.co'],
    ['sin-arroba', '***'],
  ])('enmascararCorreo(%s) = %s', (entrada, esperado) => expect(enmascararCorreo(entrada)).toBe(esperado));

  it('enmascararCelular deja solo los 3 últimos dígitos', () => {
    expect(enmascararCelular('3104567821')).toBe('*******821');
  });
});

describe('token', () => {
  it('reconoce el formato de los tokens de la semilla', () => {
    for (const t of [TOKENS.laura, TOKENS.andres, TOKENS.mafe]) expect(tieneFormatoDeToken(t)).toBe(true);
    expect(tieneFormatoDeToken('tp_corto')).toBe(false);
    expect(tieneFormatoDeToken('xx_7Kq2mX9vB3nR8sL1wZ4c')).toBe(false);
  });

  it('el hash es estable y el resumen no permite reconstruir el token', () => {
    const hash = hashToken(TOKENS.laura);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(TOKENS.laura)).toBe(hash);
    expect(resumenToken(hash)).toMatch(/^#[0-9a-f]{8}$/);
    expect(resumenToken(hash)).not.toContain(TOKENS.laura.slice(3, 7));
  });

  it('vence a los 30 días exactos', () => {
    const emitido = new Date('2026-11-16T15:00:00.000Z');
    const treintaDias = 30 * UN_DIA_MS;
    expect(tokenVencido(emitido, new Date(emitido.getTime() + treintaDias - 1), treintaDias)).toBe(false);
    expect(tokenVencido(emitido, new Date(emitido.getTime() + treintaDias), treintaDias)).toBe(true);
  });
});

describe('persistencia', () => {
  it('las migraciones son idempotentes', () => {
    const db = abrirBaseDatos(':memory:');
    migrar(db);
    migrar(db);
    expect((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(1);
    db.close();
  });

  it('la semilla carga los datos de la sección 4.1 una sola vez', () => {
    const db = abrirBaseDatos(':memory:');
    const reloj = new RelojManual(AHORA);
    expect(sembrarDatosIniciales(db, reloj, 'cafe-montana-alta')).toBe(true);
    expect(sembrarDatosIniciales(db, reloj, 'cafe-montana-alta')).toBe(false);
    const historial = new PreferenciasRepositorio(db).historial('c-1001');
    expect(historial.map((e) => `${e.canal}:${e.activo}:${e.origen}:${e.versionPolitica}`)).toEqual([
      'correo:true:landing-feria-cafe:v2',
      'sms:true:landing-feria-cafe:v2',
      'sms:false:centro-preferencias:v2',
      'sms:true:landing-navidad:v3',
    ]);
    db.close();
  });

  it('el token no se guarda en claro', () => {
    const db = abrirBaseDatos(':memory:');
    sembrarDatosIniciales(db, new RelojManual(AHORA), 'cafe-montana-alta');
    const volcado = JSON.stringify(db.prepare('SELECT * FROM contacto').all());
    expect(volcado).not.toContain(TOKENS.laura);
    expect(volcado).toContain(hashToken(TOKENS.laura));
    db.close();
  });

  it('la bitácora de preferencias es append-only (no admite UPDATE ni DELETE)', () => {
    const db = abrirBaseDatos(':memory:');
    sembrarDatosIniciales(db, new RelojManual(AHORA), 'cafe-montana-alta');
    expect(() => db.exec('UPDATE preferencia SET activo = 0')).toThrow(/append-only/);
    expect(() => db.exec('DELETE FROM preferencia')).toThrow(/append-only/);
    db.close();
  });

  it('la base rechaza un canal que no está en el catálogo y un celular inválido', () => {
    const db = abrirBaseDatos(':memory:');
    sembrarDatosIniciales(db, new RelojManual(AHORA), 'cafe-montana-alta');
    expect(() =>
      db.exec(`INSERT INTO preferencia (contacto_id, canal, activo, registrado_en, origen, version_politica)
               VALUES ('c-1001', 'fax', 1, '2026-01-01T00:00:00Z', 'x', 'v3')`),
    ).toThrow();
    expect(() => db.exec(`UPDATE contacto SET celular = '2104567821' WHERE id = 'c-1001'`)).toThrow();
    db.close();
  });
});

describe('LimitadorVentanaFija', () => {
  it('permite hasta el máximo por clave y reinicia al cambiar de ventana', () => {
    const reloj = new RelojManual(AHORA);
    const limitador = new LimitadorVentanaFija({ maximo: 2, ventanaMs: 1000 }, reloj);
    expect(limitador.consumir('a').permitido).toBe(true);
    expect(limitador.consumir('a').permitido).toBe(true);
    const tercero = limitador.consumir('a');
    expect(tercero.permitido).toBe(false);
    expect(tercero.reintentarEnMs).toBe(1000);
    expect(limitador.consumir('b').permitido).toBe(true); // claves independientes
    reloj.avanzar(1000);
    expect(limitador.consumir('a').permitido).toBe(true);
  });

  it('purga las ventanas vencidas para no crecer sin límite', () => {
    const reloj = new RelojManual(AHORA);
    const limitador = new LimitadorVentanaFija({ maximo: 1, ventanaMs: 1000 }, reloj);
    for (let i = 0; i < 100; i++) limitador.consumir(`clave-${i}`);
    expect(limitador.tamano).toBe(100);
    reloj.avanzar(1000);
    limitador.consumir('nueva');
    expect(limitador.tamano).toBe(1);
  });
});
