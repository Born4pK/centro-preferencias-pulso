/**
 * Resumen de errores al inicio del formulario (patrón "error summary").
 *
 * - Recibe el foco al aparecer, así quien usa lector de pantalla oye el título y la lista de errores.
 *   No se usa además role="alert": con el foco ya se anuncia y se evitaría el doble anuncio.
 * - Cada error es un enlace al campo correspondiente (WCAG 3.3.1 Identificación de errores,
 *   3.3.3 Sugerencias ante errores).
 *
 * @author Georgio
 */
import type { MouseEvent, Ref } from 'react';
import type { ErrorCampoDto } from '@pulso/shared';
import { TEXTOS } from '../textos';

interface Props {
  errores: ErrorCampoDto[];
  /** Traduce el nombre de campo del API ("celular", "canales[1].activo") al id del control en pantalla. */
  idDeCampo: (campo: string) => string | null;
  /** React 19: ref como prop normal (sin forwardRef). */
  ref?: Ref<HTMLDivElement>;
}

export function ResumenErrores({ errores, idDeCampo, ref }: Props) {
  // Se enfoca el control en vez de solo desplazar: un enlace a #id no mueve el foco al input en todos los navegadores.
  const irAlCampo = (evento: MouseEvent<HTMLAnchorElement>, id: string) => {
    evento.preventDefault();
    document.getElementById(id)?.focus();
  };

  return (
    <div className="resumen-errores" ref={ref} tabIndex={-1}>
      <h2>{TEXTOS.resumenErrores(errores.length)}</h2>
      <ul>
        {errores.map((error, indice) => {
          const id = idDeCampo(error.campo);
          return (
            <li key={`${error.campo}-${indice}`}>
              {id ? (
                <a href={`#${id}`} onClick={(e) => irAlCampo(e, id)}>
                  {error.mensaje}
                </a>
              ) : (
                error.mensaje
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
