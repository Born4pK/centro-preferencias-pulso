/**
 * Obtención del token del enlace (?t=...) con el menor rastro posible.
 *
 * Al abrir la página:
 *  1. Se lee ?t= de la URL.
 *  2. Se guarda en sessionStorage (vive solo en esta pestaña y se borra al cerrarla) para que
 *     recargar la página siga funcionando.
 *  3. Se QUITA de la barra de direcciones con history.replaceState: así no queda en una captura de
 *     pantalla, ni se copia por accidente al compartir la URL, ni queda en el historial visible.
 *
 * No se usa localStorage (persistiría indefinidamente en el dispositivo, que puede ser compartido)
 * ni cookies (viajarían en cada solicitud sin necesidad).
 *
 * @author Georgio
 */
const CLAVE_ALMACEN = 'pulso.centro-preferencias.token';

export function obtenerToken(ventana: Window = window): string | null {
  const url = new URL(ventana.location.href);
  const tokenUrl = url.searchParams.get('t');

  if (tokenUrl) {
    try {
      ventana.sessionStorage.setItem(CLAVE_ALMACEN, tokenUrl);
    } catch {
      // Navegación privada o almacenamiento bloqueado: se sigue funcionando sin persistir.
    }
    url.searchParams.delete('t');
    ventana.history.replaceState(ventana.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    return tokenUrl;
  }

  try {
    return ventana.sessionStorage.getItem(CLAVE_ALMACEN);
  } catch {
    return null;
  }
}
