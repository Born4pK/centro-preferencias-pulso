/**
 * Casos de uso del centro de preferencias: consultar y actualizar.
 *
 * Esta capa no conoce HTTP: devuelve resultados como uniones discriminadas ({ tipo: 'ok' | ... })
 * y la capa HTTP los traduce a códigos de estado. Así las reglas de negocio se prueban sin servidor
 * y se podrían reutilizar desde otra entrada (p. ej. un proceso de soporte que registre una baja).
 *
 * @author Georgio
 */
import type { DatabaseSync } from 'node:sqlite';
import {
  validarSolicitudPreferencias,
  type Canal,
  type ErrorCampoDto,
  type PreferenciasDto,
} from '@pulso/shared';
import type { Configuracion } from '../config';
import { enTransaccion } from '../db/conexion';
import type { Reloj } from '../reloj';
import { ContactosRepositorio, type Contacto } from '../repositorios/contactos.repositorio';
import { PreferenciasRepositorio } from '../repositorios/preferencias.repositorio';
import { hashToken, tieneFormatoDeToken, tokenVencido } from './token';
import { construirVista } from './vista';

/** Origen que se registra para todo cambio hecho desde esta aplicación. */
export const ORIGEN_CENTRO_PREFERENCIAS = 'centro-preferencias';

/** Un cambio efectivo de un canal (solo los que cambiaron de estado). */
export interface CambioAplicado {
  canal: Canal;
  activo: boolean;
}

/** Resultado de resolver el token a un contacto vigente. */
type ResultadoToken =
  | { tipo: 'ok'; contacto: Contacto }
  | { tipo: 'no_encontrado' }
  | { tipo: 'vencido' };

export type ResultadoConsulta =
  | { tipo: 'ok'; vista: PreferenciasDto }
  | { tipo: 'no_encontrado' }
  | { tipo: 'vencido' };

export type ResultadoActualizacion =
  | { tipo: 'ok'; vista: PreferenciasDto; cambios: CambioAplicado[]; celularActualizado: boolean }
  | { tipo: 'invalido'; errores: ErrorCampoDto[] }
  | { tipo: 'no_encontrado' }
  | { tipo: 'vencido' };

export interface DependenciasServicio {
  db: DatabaseSync;
  reloj: Reloj;
  configuracion: Pick<Configuracion, 'marca' | 'politicaVigente' | 'versionesPolitica' | 'vigenciaTokenMs'>;
}

export class PreferenciasServicio {
  private readonly contactos: ContactosRepositorio;
  private readonly preferencias: PreferenciasRepositorio;

  constructor(private readonly deps: DependenciasServicio) {
    this.contactos = new ContactosRepositorio(deps.db);
    this.preferencias = new PreferenciasRepositorio(deps.db);
  }

  /** GET: estado actual del contacto dueño del token. */
  consultar(token: string): ResultadoConsulta {
    const resuelto = this.resolverToken(token);
    if (resuelto.tipo !== 'ok') return resuelto;
    const { contacto } = resuelto;
    const estado = this.preferencias.estadoActual(contacto.id);
    return { tipo: 'ok', vista: construirVista(contacto, estado, this.deps.configuracion.politicaVigente) };
  }

  /**
   * POST: aplica la elección del contacto.
   *
   * Todo ocurre en UNA transacción: o se registran todos los cambios y el celular, o nada.
   * La lectura del estado actual se hace dentro de la transacción (BEGIN IMMEDIATE) para que dos
   * solicitudes simultáneas del mismo contacto no comparen contra el mismo estado viejo.
   *
   * La operación es idempotente: enviar dos veces la misma elección produce el mismo estado y la
   * segunda vez no registra nada ("si la solicitud no cambia el estado de un canal, no se registra").
   * Esto hace seguro que el cliente reintente ante un 429 o un corte de red.
   */
  actualizar(token: string, cuerpo: unknown): ResultadoActualizacion {
    const resuelto = this.resolverToken(token);
    if (resuelto.tipo !== 'ok') return resuelto;
    const { contacto } = resuelto;
    const { politicaVigente, versionesPolitica } = this.deps.configuracion;

    const validacion = validarSolicitudPreferencias(cuerpo, {
      tieneCelularRegistrado: contacto.celular !== null,
      politicaVigente,
      versionesConocidas: versionesPolitica,
    });
    if (!validacion.ok) return { tipo: 'invalido', errores: validacion.errores };

    const { solicitud } = validacion;
    const ahora = this.deps.reloj.ahora();

    return enTransaccion(this.deps.db, () => {
      // 1. Celular: solo se escribe si realmente cambió.
      const celularActualizado = solicitud.celular !== null && solicitud.celular !== contacto.celular;
      if (celularActualizado) this.contactos.actualizarCelular(contacto.id, solicitud.celular!, ahora);

      // 2. Canales: se compara contra el estado actual y solo se registran los que cambian.
      //    Un canal que nunca se registró cuenta como inactivo: pedir "false" sobre él no registra nada.
      const estado = this.preferencias.estadoActual(contacto.id);
      const cambios: CambioAplicado[] = [];
      for (const [canal, activo] of solicitud.canales) {
        const activoActual = estado.get(canal)?.activo ?? false;
        if (activoActual === activo) continue;

        this.preferencias.registrar({
          contactoId: contacto.id,
          canal,
          activo,
          registradoEn: ahora,
          origen: ORIGEN_CENTRO_PREFERENCIAS,
          versionPolitica: solicitud.versionPolitica,
        });
        estado.set(canal, { activo, registradoEn: ahora });
        cambios.push({ canal, activo });
      }

      const contactoResultante: Contacto = celularActualizado ? { ...contacto, celular: solicitud.celular } : contacto;
      return {
        tipo: 'ok' as const,
        vista: construirVista(contactoResultante, estado, politicaVigente),
        cambios,
        celularActualizado,
      };
    });
  }

  /**
   * Token → contacto. Orden pensado para no gastar recursos con tokens basura:
   * formato (sin E/S) → búsqueda por hash (índice único) → vigencia.
   */
  private resolverToken(token: string): ResultadoToken {
    if (!tieneFormatoDeToken(token)) return { tipo: 'no_encontrado' };
    const contacto = this.contactos.buscarPorTokenHash(hashToken(token), this.deps.configuracion.marca);
    if (!contacto) return { tipo: 'no_encontrado' };
    if (tokenVencido(contacto.tokenEmitidoEn, this.deps.reloj.ahora(), this.deps.configuracion.vigenciaTokenMs)) {
      return { tipo: 'vencido' };
    }
    return { tipo: 'ok', contacto };
  }
}
