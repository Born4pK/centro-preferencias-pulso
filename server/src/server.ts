/**
 * Punto de entrada del servidor.
 *
 * Arranca la aplicación, siembra los datos iniciales si la base está vacía y atiende el cierre
 * ordenado (SIGINT/SIGTERM): deja de aceptar conexiones, termina las solicitudes en curso y cierra
 * la base de datos para no dejar el WAL a medias.
 *
 * @author Georgio
 */
import { crearAplicacion } from './app';
import { cargarConfiguracion } from './config';

const configuracion = cargarConfiguracion();
const { app } = await crearAplicacion({ configuracion });

try {
  await app.listen({ host: configuracion.host, port: configuracion.puerto });
} catch (error) {
  app.log.fatal({ evento: 'arranque_fallido', err: error }, 'arranque_fallido');
  process.exit(1);
}

let cerrando = false;
for (const senal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(senal, () => {
    if (cerrando) return; // una segunda señal no debe iniciar otro cierre en paralelo
    cerrando = true;
    app.log.info({ evento: 'apagado', senal }, 'apagado');
    app.close().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  });
}
