/**
 * Acceso a datos de la entidad Contacto.
 *
 * Patrón repositorio: el dominio no conoce SQL y la base se puede cambiar (p. ej. a PostgreSQL
 * para las 14 marcas) reimplementando esta clase. Las sentencias se preparan UNA vez en el
 * constructor: SQLite no vuelve a parsear ni a planear el SQL en cada solicitud.
 *
 * @author Georgio
 */
import type { DatabaseSync, StatementSync } from 'node:sqlite';

/** Contacto tal como lo usa el dominio (camelCase, fechas como Date). */
export interface Contacto {
  id: string;
  marca: string;
  nombre: string;
  correo: string;
  celular: string | null;
  tokenEmitidoEn: Date;
}

/** Datos para insertar un contacto (semilla, importaciones, pruebas). */
export interface NuevoContacto extends Contacto {
  tokenHash: string;
}

/** Fila cruda de SQLite. */
interface FilaContacto {
  id: string;
  marca: string;
  nombre: string;
  correo: string;
  celular: string | null;
  token_emitido_en: string;
}

export class ContactosRepositorio {
  private readonly sqlBuscarPorToken: StatementSync;
  private readonly sqlActualizarCelular: StatementSync;
  private readonly sqlInsertar: StatementSync;
  private readonly sqlContar: StatementSync;

  constructor(db: DatabaseSync) {
    // Se piden solo las columnas necesarias (nunca SELECT *): menos datos personales en memoria
    // y el hash del token no sale del repositorio.
    this.sqlBuscarPorToken = db.prepare(
      `SELECT id, marca, nombre, correo, celular, token_emitido_en
         FROM contacto
        WHERE token_hash = ? AND marca = ?`,
    );
    this.sqlActualizarCelular = db.prepare(
      'UPDATE contacto SET celular = ?, actualizado_en = ? WHERE id = ?',
    );
    this.sqlInsertar = db.prepare(
      `INSERT INTO contacto (id, marca, nombre, correo, celular, token_hash, token_emitido_en, actualizado_en)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    this.sqlContar = db.prepare('SELECT COUNT(*) AS total FROM contacto');
  }

  /** Busca por hash del token, acotado a la marca del despliegue (un token de otra marca no sirve aquí). */
  buscarPorTokenHash(tokenHash: string, marca: string): Contacto | undefined {
    const fila = this.sqlBuscarPorToken.get(tokenHash, marca) as FilaContacto | undefined;
    if (!fila) return undefined;
    return {
      id: fila.id,
      marca: fila.marca,
      nombre: fila.nombre,
      correo: fila.correo,
      celular: fila.celular,
      tokenEmitidoEn: new Date(fila.token_emitido_en),
    };
  }

  actualizarCelular(contactoId: string, celular: string, ahora: Date): void {
    this.sqlActualizarCelular.run(celular, ahora.toISOString(), contactoId);
  }

  insertar(contacto: NuevoContacto, ahora: Date): void {
    this.sqlInsertar.run(
      contacto.id,
      contacto.marca,
      contacto.nombre,
      contacto.correo,
      contacto.celular,
      contacto.tokenHash,
      contacto.tokenEmitidoEn.toISOString(),
      ahora.toISOString(),
    );
  }

  contar(): number {
    return (this.sqlContar.get() as { total: number }).total;
  }
}
