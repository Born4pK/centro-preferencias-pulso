/**
 * Datos iniciales de la sección 4.1 del enunciado (Café Montaña Alta).
 *
 * - La fecha de emisión del token es RELATIVA al momento de la carga ("hace 2 días").
 * - Las fechas de las preferencias no traen zona horaria: se asume hora de Colombia (UTC-5, sin
 *   horario de verano) y se guardan en UTC. Ver supuesto S-03 en DECISIONES.md.
 * - Los eventos se insertan en orden cronológico porque el estado actual se deriva del mayor id.
 * - Solo se siembra si la base está vacía: reiniciar el servidor no duplica ni pisa datos.
 *
 * @author Georgio
 */
import type { DatabaseSync } from 'node:sqlite';
import type { Canal } from '@pulso/shared';
import { hashToken } from '../dominio/token';
import type { Reloj } from '../reloj';
import { ContactosRepositorio } from '../repositorios/contactos.repositorio';
import { PreferenciasRepositorio } from '../repositorios/preferencias.repositorio';
import { enTransaccion } from './conexion';

const UN_DIA_MS = 24 * 60 * 60 * 1000;

/** Convierte "2025-03-14 16:20:11" (hora Colombia) a Date. */
function horaColombia(fechaHora: string): Date {
  return new Date(`${fechaHora.replace(' ', 'T')}-05:00`);
}

const CONTACTOS = [
  { id: 'c-1001', nombre: 'Laura Restrepo Gil', correo: 'laura.restrepo@correo-ejemplo.co', celular: '3104567821', token: 'tp_7Kq2mX9vB3nR8sL1wZ4c', diasDesdeEmision: 2 },
  { id: 'c-1002', nombre: 'Andrés Mejía Toro', correo: 'amejia@correo-ejemplo.co', celular: null, token: 'tp_Q4wE6rT8yU1iO3pA5sD7', diasDesdeEmision: 45 },
  { id: 'c-1003', nombre: 'María Fernanda Ospina', correo: 'mafe.ospina@correo-ejemplo.co', celular: '3157788990', token: 'tp_Z9xC8vB7nM6aS5dF4gH3', diasDesdeEmision: 5 },
] as const;

const PREFERENCIAS: ReadonlyArray<{
  contactoId: string;
  canal: Canal;
  activo: boolean;
  fechaHora: string;
  origen: string;
  version: string;
}> = [
  { contactoId: 'c-1002', canal: 'correo', activo: true, fechaHora: '2024-08-01 10:00:00', origen: 'importacion-crm', version: 'v1' },
  { contactoId: 'c-1001', canal: 'correo', activo: true, fechaHora: '2025-03-14 16:20:11', origen: 'landing-feria-cafe', version: 'v2' },
  { contactoId: 'c-1001', canal: 'sms', activo: true, fechaHora: '2025-03-14 16:20:11', origen: 'landing-feria-cafe', version: 'v2' },
  { contactoId: 'c-1003', canal: 'correo', activo: true, fechaHora: '2026-01-10 12:30:00', origen: 'landing-cafe-origen', version: 'v2' },
  { contactoId: 'c-1003', canal: 'whatsapp', activo: true, fechaHora: '2026-01-10 12:30:00', origen: 'landing-cafe-origen', version: 'v2' },
  { contactoId: 'c-1001', canal: 'sms', activo: false, fechaHora: '2026-06-02 08:05:47', origen: 'centro-preferencias', version: 'v2' },
  { contactoId: 'c-1001', canal: 'sms', activo: true, fechaHora: '2026-11-20 19:41:03', origen: 'landing-navidad', version: 'v3' },
];

/** Siembra los datos si la base está vacía. Devuelve true si sembró. */
export function sembrarDatosIniciales(db: DatabaseSync, reloj: Reloj, marca: string): boolean {
  const contactos = new ContactosRepositorio(db);
  if (contactos.contar() > 0) return false;

  const preferencias = new PreferenciasRepositorio(db);
  const ahora = reloj.ahora();

  enTransaccion(db, () => {
    for (const c of CONTACTOS) {
      contactos.insertar(
        {
          id: c.id,
          marca,
          nombre: c.nombre,
          correo: c.correo,
          celular: c.celular,
          tokenHash: hashToken(c.token),
          tokenEmitidoEn: new Date(ahora.getTime() - c.diasDesdeEmision * UN_DIA_MS),
        },
        ahora,
      );
    }
    for (const p of PREFERENCIAS) {
      preferencias.registrar({
        contactoId: p.contactoId,
        canal: p.canal,
        activo: p.activo,
        registradoEn: horaColombia(p.fechaHora),
        origen: p.origen,
        versionPolitica: p.version,
      });
    }
  });
  return true;
}
