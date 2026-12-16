/**
 * Conexión a SQLite y migraciones del esquema.
 *
 * Se usa el módulo nativo node:sqlite (sin dependencias nativas que compilar ni servicios externos).
 * El esquema se versiona con PRAGMA user_version: cada migración se aplica una sola vez, en orden,
 * dentro de una transacción. Para cambiar el esquema se AGREGA una migración; nunca se edita una ya
 * publicada (ver GUIA-EXTENSION.md).
 *
 * @author Georgio
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * Migraciones en orden. El índice + 1 es la versión que deja el esquema.
 *
 * Modelo de datos:
 *  - canal: catálogo (FK) de canales válidos. Agregar un canal = insertar una fila en una migración nueva,
 *    sin reconstruir tablas (en SQLite un CHECK no se puede alterar sin recrear la tabla).
 *  - contacto: titular de los datos. El token NUNCA se guarda en claro: solo su SHA-256.
 *  - preferencia: BITÁCORA APPEND-ONLY. Cada fila es un evento (quién, qué canal, qué estado, cuándo,
 *    desde dónde, bajo qué versión de política). El estado actual es el último evento por canal.
 *    Es la prueba de autorización que exige el Decreto 1377 de 2013 y lo que la agencia no pudo
 *    entregar a la SIC en octubre. Unos triggers impiden modificarla o borrarla.
 */
const MIGRACIONES: readonly string[] = [
  /* v1: esquema inicial */ `
    CREATE TABLE canal (
      codigo TEXT PRIMARY KEY
    ) STRICT;

    INSERT INTO canal (codigo) VALUES ('correo'), ('sms'), ('whatsapp');

    CREATE TABLE contacto (
      id               TEXT PRIMARY KEY,
      marca            TEXT NOT NULL,
      nombre           TEXT NOT NULL,
      correo           TEXT NOT NULL,
      -- Invariante en la base: si hay celular, es válido (10 dígitos, empieza por 3).
      celular          TEXT NULL CHECK (celular IS NULL OR (length(celular) = 10 AND celular GLOB '3[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]')),
      token_hash       TEXT NOT NULL UNIQUE,  -- SHA-256 hex del token; UNIQUE crea el índice de búsqueda
      token_emitido_en TEXT NOT NULL,         -- ISO 8601 UTC
      actualizado_en   TEXT NOT NULL
    ) STRICT;

    CREATE TABLE preferencia (
      id               INTEGER PRIMARY KEY AUTOINCREMENT, -- AUTOINCREMENT: ids nunca se reutilizan → orden total de eventos
      contacto_id      TEXT NOT NULL REFERENCES contacto(id),
      canal            TEXT NOT NULL REFERENCES canal(codigo),
      activo           INTEGER NOT NULL CHECK (activo IN (0, 1)),
      registrado_en    TEXT NOT NULL,                     -- ISO 8601 UTC
      origen           TEXT NOT NULL,                     -- landing-..., centro-preferencias, importacion-crm
      version_politica TEXT NOT NULL                      -- v1, v2, v3
    ) STRICT;

    -- Índice que cubre la consulta de estado actual (último evento por contacto y canal).
    CREATE INDEX idx_preferencia_contacto_canal ON preferencia (contacto_id, canal, id);

    CREATE TRIGGER preferencia_sin_actualizar BEFORE UPDATE ON preferencia
    BEGIN SELECT RAISE(ABORT, 'preferencia es append-only: registre un nuevo evento'); END;

    CREATE TRIGGER preferencia_sin_borrar BEFORE DELETE ON preferencia
    BEGIN SELECT RAISE(ABORT, 'preferencia es append-only: la supresión es un trámite aparte'); END;
  `,
];

/** Abre (o crea) la base de datos y la deja lista para usar. */
export function abrirBaseDatos(ruta: string): DatabaseSync {
  if (ruta !== ':memory:') mkdirSync(path.dirname(ruta), { recursive: true });

  const db = new DatabaseSync(ruta);
  // WAL: lectores no bloquean al escritor; ideal para muchos GET y algunos POST concurrentes.
  db.exec('PRAGMA journal_mode = WAL;');
  // NORMAL con WAL es durable ante caídas del proceso (no ante pérdida de energía del SO), con mucha menos latencia que FULL.
  db.exec('PRAGMA synchronous = NORMAL;');
  // Las FK en SQLite están apagadas por defecto: se encienden explícitamente.
  db.exec('PRAGMA foreign_keys = ON;');
  // Si otro proceso tiene el lock de escritura, esperar hasta 5 s en vez de fallar con SQLITE_BUSY.
  db.exec('PRAGMA busy_timeout = 5000;');

  migrar(db);
  return db;
}

/** Aplica las migraciones pendientes. Idempotente. */
export function migrar(db: DatabaseSync): void {
  const { user_version: versionActual } = db.prepare('PRAGMA user_version').get() as { user_version: number };

  for (let indice = versionActual; indice < MIGRACIONES.length; indice++) {
    enTransaccion(db, () => {
      db.exec(MIGRACIONES[indice]!);
      // PRAGMA no admite parámetros; el valor es un entero que controlamos nosotros, no entrada del usuario.
      db.exec(`PRAGMA user_version = ${indice + 1};`);
    });
  }
}

/**
 * Ejecuta fn dentro de una transacción. BEGIN IMMEDIATE toma el lock de escritura al inicio,
 * así dos escritores (p. ej. dos procesos) no leen el mismo estado y escriben encima uno del otro.
 */
export function enTransaccion<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const resultado = fn();
    db.exec('COMMIT');
    return resultado;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
