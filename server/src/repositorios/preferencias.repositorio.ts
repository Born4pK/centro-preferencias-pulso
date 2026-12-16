/**
 * Acceso a datos de la entidad Preferencia (bitácora append-only de cambios por canal).
 *
 * @author Georgio
 */
import type { DatabaseSync, StatementSync } from 'node:sqlite';
import { esCanal, type Canal } from '@pulso/shared';

/** Último estado conocido de un canal. */
export interface EstadoCanal {
  activo: boolean;
  registradoEn: Date;
}

/** Un evento de la bitácora: la prueba de autorización o revocatoria. */
export interface EventoPreferencia {
  contactoId: string;
  canal: Canal;
  activo: boolean;
  registradoEn: Date;
  origen: string;
  versionPolitica: string;
}

interface FilaEstado {
  canal: string;
  activo: number;
  registrado_en: string;
}

interface FilaEvento extends FilaEstado {
  contacto_id: string;
  origen: string;
  version_politica: string;
}

export class PreferenciasRepositorio {
  private readonly sqlEstadoActual: StatementSync;
  private readonly sqlRegistrar: StatementSync;
  private readonly sqlHistorial: StatementSync;

  constructor(db: DatabaseSync) {
    // Estado actual = el evento con mayor id por canal. Se ordena por id (orden de inserción) y no por
    // registrado_en para que dos eventos con la misma marca de tiempo no queden empatados.
    // La subconsulta se resuelve con el índice (contacto_id, canal, id) sin recorrer la tabla.
    this.sqlEstadoActual = db.prepare(
      `SELECT canal, activo, registrado_en
         FROM preferencia
        WHERE id IN (SELECT MAX(id) FROM preferencia WHERE contacto_id = ? GROUP BY canal)`,
    );
    this.sqlRegistrar = db.prepare(
      `INSERT INTO preferencia (contacto_id, canal, activo, registrado_en, origen, version_politica)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    this.sqlHistorial = db.prepare(
      `SELECT contacto_id, canal, activo, registrado_en, origen, version_politica
         FROM preferencia
        WHERE contacto_id = ?
        ORDER BY id`,
    );
  }

  /** Mapa canal → último estado. Un canal sin eventos no aparece (el llamador decide su valor por defecto). */
  estadoActual(contactoId: string): Map<Canal, EstadoCanal> {
    const filas = this.sqlEstadoActual.all(contactoId) as unknown as FilaEstado[];
    const estado = new Map<Canal, EstadoCanal>();
    for (const fila of filas) {
      // Defensa en profundidad: si la base tuviera un canal que el código aún no conoce
      // (p. ej. migración aplicada antes del despliegue), se ignora en vez de romper la respuesta.
      if (!esCanal(fila.canal)) continue;
      estado.set(fila.canal, { activo: fila.activo === 1, registradoEn: new Date(fila.registrado_en) });
    }
    return estado;
  }

  registrar(evento: EventoPreferencia): void {
    this.sqlRegistrar.run(
      evento.contactoId,
      evento.canal,
      evento.activo ? 1 : 0,
      evento.registradoEn.toISOString(),
      evento.origen,
      evento.versionPolitica,
    );
  }

  /** Historial completo de un contacto: es la respuesta a "¿cuándo y cómo autorizó?" de la SIC. */
  historial(contactoId: string): EventoPreferencia[] {
    const filas = this.sqlHistorial.all(contactoId) as unknown as FilaEvento[];
    return filas.filter((f) => esCanal(f.canal)).map((f) => ({
      contactoId: f.contacto_id,
      canal: f.canal as Canal,
      activo: f.activo === 1,
      registradoEn: new Date(f.registrado_en),
      origen: f.origen,
      versionPolitica: f.version_politica,
    }));
  }
}
