/**
 * Utilidades de prueba: arman una aplicación aislada (SQLite en memoria, reloj manual y
 * registros capturados) para que cada prueba sea determinista e independiente.
 * @author Georgio
 */
import type { PreferenciasDto } from '@pulso/shared';
import { crearAplicacion } from '../src/app';
import { cargarConfiguracion, type Configuracion } from '../src/config';
import { hashToken } from '../src/dominio/token';
import { RelojManual } from '../src/reloj';
import { ContactosRepositorio } from '../src/repositorios/contactos.repositorio';
import { PreferenciasRepositorio } from '../src/repositorios/preferencias.repositorio';

/** Tokens de la sección 4.1. */
export const TOKENS = {
  laura: 'tp_7Kq2mX9vB3nR8sL1wZ4c', // c-1001, emitido hace 2 días, con celular
  andres: 'tp_Q4wE6rT8yU1iO3pA5sD7', // c-1002, emitido hace 45 días → vencido
  mafe: 'tp_Z9xC8vB7nM6aS5dF4gH3', // c-1003, emitido hace 5 días, con celular
  /** Contacto extra creado en las pruebas: vigente y SIN celular. */
  sinCelular: 'tp_SinCelularValido0001',
} as const;

/** "Ahora" fijo para todas las pruebas. */
export const AHORA = new Date('2026-12-16T15:00:00.000Z');

export const UN_DIA_MS = 24 * 60 * 60 * 1000;

export const ruta = (token: string) => `/api/v1/preferencias/${token}`;

export async function crearContexto(parcial: Partial<Configuracion> = {}) {
  const configuracion: Configuracion = {
    ...cargarConfiguracion({}),
    rutaBaseDatos: ':memory:',
    nivelRegistro: 'info', // se capturan para verificar que no contengan datos personales
    directorioCliente: null,
    ...parcial,
  };
  const reloj = new RelojManual(AHORA);
  const lineas: string[] = [];
  const { app, db } = await crearAplicacion({
    configuracion,
    reloj,
    destinoRegistros: { write: (linea) => void lineas.push(linea) },
  });

  // Contacto vigente sin celular, para probar la regla de SMS/WhatsApp.
  new ContactosRepositorio(db).insertar(
    {
      id: 'c-9001',
      marca: configuracion.marca,
      nombre: 'Contacto Sin Celular',
      correo: 'sin.celular@correo-ejemplo.co',
      celular: null,
      tokenHash: hashToken(TOKENS.sinCelular),
      tokenEmitidoEn: new Date(AHORA.getTime() - UN_DIA_MS),
    },
    AHORA,
  );

  const preferencias = new PreferenciasRepositorio(db);
  return {
    app,
    db,
    reloj,
    lineas,
    historial: (contactoId: string) => preferencias.historial(contactoId),
    /** Celular en claro tal como quedó en la base (la API nunca lo devuelve completo). */
    celularEnBase: (contactoId: string) =>
      (db.prepare('SELECT celular FROM contacto WHERE id = ?').get(contactoId) as { celular: string | null }).celular,
    cerrar: () => app.close(),
  };
}

/** Atajo para leer el estado de un canal en una respuesta. */
export function canal(dto: PreferenciasDto, nombre: string) {
  return dto.canales.find((c) => c.canal === nombre);
}

/** Cuerpo con los tres canales en el estado indicado. */
export function todos(correo: boolean, sms: boolean, whatsapp: boolean) {
  return [
    { canal: 'correo', activo: correo },
    { canal: 'sms', activo: sms },
    { canal: 'whatsapp', activo: whatsapp },
  ];
}
