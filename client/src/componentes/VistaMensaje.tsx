/**
 * Vista genérica para los estados sin formulario: cargando, enlace inválido, enlace vencido, error.
 * @author Georgio
 */
import type { ReactNode } from 'react';
import { useEnfocarAlMontar } from '../hooks/useEnfocarAlMontar';

interface Props {
  titulo: string;
  children: ReactNode;
  /** Acción opcional (p. ej. "Intentar de nuevo"). */
  accion?: { texto: string; alActivar: () => void };
  /** 'status' anuncia el contenido a lectores de pantalla sin interrumpir (para "cargando"). */
  rol?: 'status';
}

export function VistaMensaje({ titulo, children, accion, rol }: Props) {
  const tituloRef = useEnfocarAlMontar<HTMLHeadingElement>();
  return (
    <section className="tarjeta" aria-labelledby="titulo-vista">
      {/* tabIndex -1: enfocable por código (para anunciar la vista) pero fuera del orden de tabulación. */}
      <h1 id="titulo-vista" ref={tituloRef} tabIndex={-1}>
        {titulo}
      </h1>
      <div role={rol}>{children}</div>
      {accion && (
        <button type="button" className="boton boton-primario" onClick={accion.alActivar}>
          {accion.texto}
        </button>
      )}
    </section>
  );
}
