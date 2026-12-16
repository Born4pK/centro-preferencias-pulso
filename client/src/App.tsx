/**
 * Componente raíz: estructura de la página (landmarks) y selección de la vista según la fase.
 * @author Georgio
 */
import { useMemo } from 'react';
import { crearClientePreferencias, type ClientePreferencias } from './api/clientePreferencias';
import { FormularioPreferencias } from './componentes/FormularioPreferencias';
import { VistaMensaje } from './componentes/VistaMensaje';
import { usePreferencias } from './hooks/usePreferencias';
import { obtenerToken } from './lib/token';
import { MARCA, TEXTOS } from './textos';

interface Props {
  /** Inyectable para pruebas; en producción se crea el cliente real. */
  cliente?: ClientePreferencias;
}

export function App({ cliente: clienteInyectado }: Props) {
  // El token se lee UNA vez al montar (y se retira de la URL dentro de obtenerToken).
  const token = useMemo(() => obtenerToken(), []);
  const cliente = useMemo(() => clienteInyectado ?? crearClientePreferencias(), [clienteInyectado]);
  const { estado, reintentar, actualizar } = usePreferencias(token, cliente);

  return (
    <>
      <header className="encabezado">
        <p className="marca">{MARCA.nombre}</p>
        <p className="subtitulo">Centro de preferencias</p>
      </header>

      <main id="contenido" aria-busy={estado.fase === 'cargando'}>
        {estado.fase === 'cargando' && (
          <VistaMensaje titulo={TEXTOS.titulo} rol="status">
            <p>{TEXTOS.cargando}</p>
          </VistaMensaje>
        )}

        {estado.fase === 'sin_enlace' && (
          <VistaMensaje titulo={TEXTOS.enlaceInvalidoTitulo}>
            <p>{TEXTOS.enlaceInvalidoTexto}</p>
          </VistaMensaje>
        )}

        {estado.fase === 'vencido' && (
          <VistaMensaje titulo={TEXTOS.enlaceVencidoTitulo}>
            <p>{TEXTOS.enlaceVencidoTexto}</p>
          </VistaMensaje>
        )}

        {estado.fase === 'error' && (
          <VistaMensaje titulo={TEXTOS.errorCargaTitulo} accion={{ texto: TEXTOS.reintentar, alActivar: reintentar }}>
            <p>{TEXTOS.errorCargaTexto}</p>
          </VistaMensaje>
        )}

        {estado.fase === 'listo' && token && (
          <FormularioPreferencias
            datos={estado.datos}
            guardar={(cuerpo) => cliente.guardar(token, cuerpo)}
            alCambiarEstado={actualizar}
          />
        )}
      </main>

      <footer className="pie">
        <p>
          Centro de preferencias de {MARCA.nombre}, operado por {MARCA.operador}.
        </p>
      </footer>
    </>
  );
}
