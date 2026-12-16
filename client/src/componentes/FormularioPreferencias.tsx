/**
 * Formulario del centro de preferencias.
 *
 * Responsabilidades:
 *  - Mostrar a quién corresponde la suscripción (datos ENMASCARADOS que entrega el servidor).
 *  - Activar/desactivar canales, actualizar el celular y darse de baja de todo con UNA acción.
 *  - Validar con las MISMAS reglas que el servidor (@pulso/shared) antes de enviar.
 *  - Mostrar estados de guardado, error y confirmación de forma accesible.
 *
 * Regla de oro (lección del incidente): el mensaje de éxito solo aparece si el servidor respondió
 * 201, y muestra el estado que el servidor devolvió, no el que el formulario "cree" que guardó.
 *
 * @author Georgio
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  CANALES,
  requiereCelular,
  validarSolicitudPreferencias,
  type Canal,
  type ErrorCampoDto,
  type PreferenciasDto,
  type SolicitudPreferenciasDto,
} from '@pulso/shared';
import type { ResultadoApi } from '../api/clientePreferencias';
import type { EstadoPantalla } from '../hooks/usePreferencias';
import { useEnfocarAlMontar } from '../hooks/useEnfocarAlMontar';
import { formatearFecha, formatearLista, ultimosDigitos } from '../lib/formato';
import { ETIQUETAS_CANAL, MARCA, TEXTOS } from '../textos';
import { ResumenErrores } from './ResumenErrores';

interface Props {
  datos: PreferenciasDto;
  guardar: (cuerpo: SolicitudPreferenciasDto) => Promise<ResultadoApi>;
  /** Informa al contenedor el nuevo estado de la pantalla (datos actualizados o enlace vencido). */
  alCambiarEstado: (estado: EstadoPantalla) => void;
}

type Seleccion = Record<Canal, boolean>;
type Aviso = { tipo: 'exito' | 'error'; texto: string } | null;
type Accion = 'guardar' | 'baja';

/** Estado del formulario a partir de la respuesta del servidor. */
function seleccionDesde(datos: PreferenciasDto): Seleccion {
  const seleccion = Object.fromEntries(CANALES.map((c) => [c, false])) as Seleccion;
  for (const { canal, activo } of datos.canales) seleccion[canal] = activo;
  return seleccion;
}

/**
 * Traduce el nombre de campo del contrato al id del control.
 * Los canales se envían siempre en el orden de CANALES, así que canales[i] ↔ CANALES[i].
 */
function idDeCampo(campo: string): string | null {
  if (campo === 'celular') return 'celular';
  const indice = /^canales\[(\d+)\]/.exec(campo)?.[1];
  if (indice !== undefined) {
    const canal = CANALES[Number(indice)];
    return canal ? `canal-${canal}` : null;
  }
  if (campo === 'canales') return `canal-${CANALES[0]}`;
  return null; // version_politica, cuerpo: solo en el resumen
}

/** Mensaje de confirmación construido con el estado DEVUELTO por el servidor. */
function mensajeExito(datos: PreferenciasDto): string {
  const activos = datos.canales.filter((c) => c.activo).map((c) => ETIQUETAS_CANAL[c.canal].enLista);
  return activos.length === 0 ? TEXTOS.exitoBaja : TEXTOS.exitoCanales(formatearLista(activos));
}

export function FormularioPreferencias({ datos, guardar, alCambiarEstado }: Props) {
  const [seleccion, setSeleccion] = useState<Seleccion>(() => seleccionDesde(datos));
  const [celular, setCelular] = useState('');
  const [errores, setErrores] = useState<ErrorCampoDto[]>([]);
  const [enviando, setEnviando] = useState<Accion | null>(null);
  const [aviso, setAviso] = useState<Aviso>(null);

  const tituloRef = useEnfocarAlMontar<HTMLHeadingElement>();
  const resumenRef = useRef<HTMLDivElement>(null);
  const avisoRef = useRef<HTMLDivElement>(null);
  // Qué enfocar después del próximo render (el elemento aún no existe cuando se decide).
  const focoPendiente = useRef<'resumen' | 'aviso' | null>(null);
  // Candado síncrono contra doble envío (un doble toque en el celular dispara dos clics antes del re-render).
  const enVuelo = useRef(false);

  useEffect(() => {
    if (focoPendiente.current === 'resumen') resumenRef.current?.focus();
    if (focoPendiente.current === 'aviso') avisoRef.current?.focus();
    focoPendiente.current = null;
  });

  const { contacto } = datos;
  const tieneCelularRegistrado = contacto.celular !== null;
  const errorCelular = errores.find((e) => e.campo === 'celular')?.mensaje;

  async function enviar(cuerpo: SolicitudPreferenciasDto, accion: Accion) {
    if (enVuelo.current) return;
    setAviso(null);

    // 1. Validación en cliente con las MISMAS reglas del servidor.
    const validacion = validarSolicitudPreferencias(cuerpo, {
      tieneCelularRegistrado,
      politicaVigente: datos.politica_vigente,
    });
    if (!validacion.ok) {
      setErrores(validacion.errores);
      focoPendiente.current = 'resumen';
      return;
    }

    // 2. Envío. Se manda el celular ya normalizado (solo dígitos).
    setErrores([]);
    enVuelo.current = true;
    setEnviando(accion);
    const { celular: _celularTalComoSeEscribio, ...resto } = cuerpo;
    const resultado = await guardar(
      validacion.solicitud.celular ? { ...resto, celular: validacion.solicitud.celular } : resto,
    );
    enVuelo.current = false;
    setEnviando(null);

    // 3. Cada resultado tiene su propia vista: solo 'ok' (201) produce confirmación.
    switch (resultado.tipo) {
      case 'ok':
        setSeleccion(seleccionDesde(resultado.datos));
        setCelular('');
        setAviso({ tipo: 'exito', texto: mensajeExito(resultado.datos) });
        focoPendiente.current = 'aviso';
        alCambiarEstado({ fase: 'listo', datos: resultado.datos });
        break;
      case 'validacion':
        setErrores(resultado.errores);
        focoPendiente.current = 'resumen';
        break;
      case 'vencido':
        alCambiarEstado({ fase: 'vencido' });
        break;
      case 'no_encontrado':
        alCambiarEstado({ fase: 'sin_enlace' });
        break;
      case 'limite':
        setAviso({ tipo: 'error', texto: TEXTOS.errorLimite });
        focoPendiente.current = 'aviso';
        break;
      case 'error':
        setAviso({ tipo: 'error', texto: TEXTOS.errorGuardar });
        focoPendiente.current = 'aviso';
        break;
    }
  }

  function alGuardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    void enviar(
      {
        // Se envían SIEMPRE todos los canales: el servidor compara y solo registra los que cambian.
        canales: CANALES.map((canal) => ({ canal, activo: seleccion[canal] })),
        ...(celular.trim() !== '' ? { celular } : {}),
        version_politica: datos.politica_vigente,
      },
      'guardar',
    );
  }

  function alDarseDeBaja() {
    // "Tan fácil como autorizar": una sola acción, sin confirmaciones extra ni datos adicionales.
    void enviar(
      { canales: CANALES.map((canal) => ({ canal, activo: false })), version_politica: datos.politica_vigente },
      'baja',
    );
  }

  return (
    <section className="tarjeta" aria-labelledby="titulo-vista">
      <h1 id="titulo-vista" ref={tituloRef} tabIndex={-1}>
        {TEXTOS.titulo}
      </h1>

      {/* A quién corresponde la suscripción: solo datos enmascarados. */}
      <p>
        Hola, <strong>{contacto.nombre}</strong>. Esta suscripción de {MARCA.nombre} corresponde a:
      </p>
      <dl className="suscripcion">
        <div>
          <dt>Correo</dt>
          <dd>{contacto.correo}</dd>
        </div>
        <div>
          <dt>Celular</dt>
          <dd>
            {contacto.celular ? (
              <>
                <span aria-hidden="true">{contacto.celular}</span>
                <span className="solo-lectores">terminado en {ultimosDigitos(contacto.celular)}</span>
              </>
            ) : (
              'Sin celular registrado'
            )}
          </dd>
        </div>
      </dl>
      <p className="nota">{TEXTOS.noEsUsted(contacto.nombre)}</p>

      {/* Mensajes de estado: role=status (éxito, cortés) o role=alert (error, inmediato). */}
      {aviso && (
        <div
          ref={avisoRef}
          tabIndex={-1}
          role={aviso.tipo === 'exito' ? 'status' : 'alert'}
          className={`aviso aviso-${aviso.tipo}`}
        >
          {aviso.texto}
        </div>
      )}

      {errores.length > 0 && <ResumenErrores ref={resumenRef} errores={errores} idDeCampo={idDeCampo} />}

      {/* noValidate: la validación nativa del navegador se reemplaza por la compartida, accesible y en español. */}
      <form onSubmit={alGuardar} noValidate aria-busy={enviando !== null}>
        <fieldset>
          <legend>¿Por dónde quieres recibir comunicaciones de {MARCA.nombre}?</legend>
          {CANALES.map((canal) => {
            const estadoGuardado = datos.canales.find((c) => c.canal === canal);
            const detalle: string[] = [];
            if (estadoGuardado?.actualizado_en) {
              detalle.push(
                `${estadoGuardado.activo ? 'Activo' : 'Inactivo'} desde el ${formatearFecha(estadoGuardado.actualizado_en)}.`,
              );
            } else {
              detalle.push('Nunca lo has activado.');
            }
            if (requiereCelular(canal) && !tieneCelularRegistrado) detalle.push('Requiere un celular registrado.');

            return (
              <div className="canal" key={canal}>
                <input
                  type="checkbox"
                  id={`canal-${canal}`}
                  name={canal}
                  checked={seleccion[canal]}
                  onChange={(e) => setSeleccion((s) => ({ ...s, [canal]: e.target.checked }))}
                  aria-describedby={`canal-${canal}-detalle`}
                />
                <label htmlFor={`canal-${canal}`}>{ETIQUETAS_CANAL[canal].nombre}</label>
                <p id={`canal-${canal}-detalle`} className="detalle">
                  {detalle.join(' ')}
                </p>
              </div>
            );
          })}
        </fieldset>

        <div className="campo">
          <label htmlFor="celular">
            Actualizar celular <span className="opcional">(opcional)</span>
          </label>
          <p id="celular-ayuda" className="detalle">
            10 dígitos, empieza por 3. Lo usamos para SMS y WhatsApp.
          </p>
          {errorCelular && (
            <p id="celular-error" className="error-campo">
              <span aria-hidden="true">⚠ </span>
              {errorCelular}
            </p>
          )}
          <input
            id="celular"
            name="celular"
            type="tel"
            inputMode="numeric"
            // WCAG 1.3.5 (propósito de la entrada): el navegador puede autocompletar el número nacional.
            autoComplete="tel-national"
            maxLength={20}
            value={celular}
            onChange={(e) => setCelular(e.target.value)}
            aria-invalid={errorCelular ? true : undefined}
            aria-describedby={errorCelular ? 'celular-ayuda celular-error' : 'celular-ayuda'}
          />
        </div>

        <p className="politica">
          Al activar un canal aceptas que {MARCA.nombre} trate tus datos según su Política de tratamiento de datos
          personales, versión {datos.politica_vigente}. Puedes darte de baja cuando quieras.
        </p>

        <div className="acciones">
          {/* aria-disabled en vez de disabled: un botón deshabilitado pierde el foco y el lector de pantalla
              pierde el contexto; el candado enVuelo impide el doble envío. */}
          <button type="submit" className="boton boton-primario" aria-disabled={enviando !== null}>
            {enviando === 'guardar' ? TEXTOS.guardando : 'Guardar preferencias'}
          </button>
          <button type="button" className="boton boton-secundario" onClick={alDarseDeBaja} aria-disabled={enviando !== null}>
            {enviando === 'baja' ? TEXTOS.guardando : 'Darme de baja de todo'}
          </button>
        </div>
      </form>
    </section>
  );
}
