/**
 * Mueve el foco a un elemento (normalmente el h1 de la vista) cuando la vista aparece.
 *
 * Cuando la pantalla pasa de "cargando" a "formulario" o a "enlace vencido", quien usa lector de
 * pantalla no se entera del cambio si el foco se queda donde estaba. Enfocar el título anuncia la
 * nueva vista (WCAG 2.4.3 Orden del foco, 4.1.3 Mensajes de estado).
 *
 * @author Georgio
 */
import { useEffect, useRef } from 'react';

export function useEnfocarAlMontar<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return ref;
}
