/**
 * Estado de carga de la pantalla como máquina de estados explícita.
 *
 * Una unión discriminada (en vez de varios booleanos isLoading/isError/...) hace imposibles los
 * estados contradictorios, p. ej. "cargando y con error a la vez", y obliga a cada vista a manejar
 * todas las fases.
 *
 * @author Georgio
 */
import { useCallback, useEffect, useState } from 'react';
import type { PreferenciasDto } from '@pulso/shared';
import type { ClientePreferencias } from '../api/clientePreferencias';

export type EstadoPantalla =
  | { fase: 'cargando' }
  | { fase: 'sin_enlace' } // no hay token o el servidor no lo reconoce (404)
  | { fase: 'vencido' } // 410
  | { fase: 'error' } // red o 5xx: se ofrece reintentar
  | { fase: 'listo'; datos: PreferenciasDto };

export function usePreferencias(token: string | null, cliente: ClientePreferencias) {
  const [estado, setEstado] = useState<EstadoPantalla>(token ? { fase: 'cargando' } : { fase: 'sin_enlace' });
  // Cambiar este contador vuelve a disparar la carga (botón "Intentar de nuevo").
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (!token) return;
    // Evita aplicar una respuesta vieja si el componente se desmonta o se vuelve a cargar
    // (también cubre el doble efecto de React.StrictMode en desarrollo).
    let vigente = true;
    setEstado({ fase: 'cargando' });

    void cliente.obtener(token).then((resultado) => {
      if (!vigente) return;
      switch (resultado.tipo) {
        case 'ok':
          setEstado({ fase: 'listo', datos: resultado.datos });
          break;
        case 'no_encontrado':
          setEstado({ fase: 'sin_enlace' });
          break;
        case 'vencido':
          setEstado({ fase: 'vencido' });
          break;
        default:
          setEstado({ fase: 'error' });
      }
    });

    return () => {
      vigente = false;
    };
  }, [token, cliente, intento]);

  const reintentar = useCallback(() => setIntento((n) => n + 1), []);

  /** El formulario informa el estado devuelto por el POST, o que el enlace dejó de servir. */
  const actualizar = useCallback((nuevo: EstadoPantalla) => setEstado(nuevo), []);

  return { estado, reintentar, actualizar };
}
