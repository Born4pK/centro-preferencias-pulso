/**
 * Pruebas de la pantalla completa (App + formulario + cliente HTTP) contra un API simulado.
 * Se consulta el DOM como lo haría una persona o un lector de pantalla: por rol y nombre accesible.
 * @author Georgio
 */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MENSAJES } from '@pulso/shared';
import { abrirPantalla, DATOS_LAURA, DATOS_SIN_CELULAR, respuesta, simularApi, TOKEN } from './ayudantes';

const casilla = (nombre: RegExp) => screen.getByRole('checkbox', { name: nombre });
const botonGuardar = () => screen.getByRole('button', { name: /guardar preferencias/i });
const botonBaja = () => screen.getByRole('button', { name: /darme de baja de todo/i });

describe('carga de la pantalla', () => {
  it('muestra "cargando" y luego a quién corresponde la suscripción, con datos enmascarados', async () => {
    simularApi();
    abrirPantalla();

    expect(screen.getByRole('status')).toHaveTextContent(/cargando tus preferencias/i);

    expect(await screen.findByText('Laura')).toBeInTheDocument();
    expect(screen.getByText('la***@correo-ejemplo.co')).toBeInTheDocument();
    // El celular enmascarado se lee como "terminado en 821" en lectores de pantalla.
    expect(screen.getByText(/terminado en 821/)).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAttribute('aria-busy', 'false');
  });

  it('refleja el estado de cada canal y su fecha de actualización', async () => {
    simularApi();
    abrirPantalla();
    await screen.findByText('Laura');

    expect(casilla(/correo electrónico/i)).toBeChecked();
    expect(casilla(/sms/i)).toBeChecked();
    expect(casilla(/whatsapp/i)).not.toBeChecked();
    expect(casilla(/sms/i)).toHaveAccessibleDescription(/activo desde el 20 de noviembre de 2026/i);
    expect(casilla(/whatsapp/i)).toHaveAccessibleDescription(/nunca lo has activado/i);
  });

  it('pide el token al API y lo retira de la barra de direcciones', async () => {
    const api = simularApi();
    abrirPantalla();
    await screen.findByText('Laura');

    expect(api.llamadas[0]?.url).toBe(`/api/v1/preferencias/${TOKEN}`);
    expect(window.location.search).toBe('');
  });

  it('sin token en el enlace muestra "enlace no válido" sin llamar al API', async () => {
    const api = simularApi();
    abrirPantalla({ token: null });
    expect(await screen.findByRole('heading', { level: 1, name: /no encontramos este enlace/i })).toBeInTheDocument();
    expect(api.llamadas).toHaveLength(0);
  });

  it('404 → enlace no válido', async () => {
    simularApi({ get: [respuesta(404, { codigo: 'enlace_no_encontrado', mensaje: '' })] });
    abrirPantalla();
    expect(await screen.findByRole('heading', { level: 1, name: /no encontramos este enlace/i })).toBeInTheDocument();
  });

  it('410 → enlace vencido, con instrucciones para obtener uno nuevo', async () => {
    simularApi({ get: [respuesta(410, { codigo: 'enlace_vencido', mensaje: '' })] });
    abrirPantalla();
    expect(await screen.findByRole('heading', { level: 1, name: /este enlace venció/i })).toBeInTheDocument();
    expect(screen.getByText(/correo más reciente/i)).toBeInTheDocument();
  });

  it('error del servidor → mensaje y botón para reintentar que vuelve a cargar', async () => {
    simularApi({ get: [respuesta(500, { codigo: 'error_interno', mensaje: '' }), respuesta(200, DATOS_LAURA)] });
    const { usuario } = abrirPantalla();

    await usuario.click(await screen.findByRole('button', { name: /intentar de nuevo/i }));
    expect(await screen.findByText('Laura')).toBeInTheDocument();
  });

  it('enfoca el título al mostrar la vista (anuncia el cambio a lectores de pantalla)', async () => {
    simularApi();
    abrirPantalla();
    await screen.findByText('Laura');
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });
});

describe('validación en el cliente (mismas reglas que el servidor)', () => {
  it('no permite activar SMS sin celular: muestra el error, no envía nada', async () => {
    const api = simularApi({ get: [respuesta(200, DATOS_SIN_CELULAR)] });
    const { usuario } = abrirPantalla();
    await screen.findByText('Andrés');

    await usuario.click(casilla(/sms/i));
    await usuario.click(botonGuardar());

    // Resumen de errores enfocado + error junto al campo, asociado con aria-describedby.
    const resumen = await screen.findByRole('heading', { name: /hay 1 dato por corregir/i });
    expect(resumen.parentElement).toHaveFocus();
    const campo = screen.getByLabelText(/actualizar celular/i);
    expect(campo).toHaveAttribute('aria-invalid', 'true');
    expect(campo).toHaveAccessibleDescription(new RegExp(MENSAJES.celularRequerido.slice(0, 30)));
    expect(api.posts()).toHaveLength(0);
  });

  it('el enlace del resumen lleva el foco al campo con error', async () => {
    simularApi({ get: [respuesta(200, DATOS_SIN_CELULAR)] });
    const { usuario } = abrirPantalla();
    await screen.findByText('Andrés');
    await usuario.click(casilla(/whatsapp/i));
    await usuario.click(botonGuardar());

    await usuario.click(await screen.findByRole('link', { name: /registra un celular/i }));
    expect(screen.getByLabelText(/actualizar celular/i)).toHaveFocus();
  });

  it('rechaza un celular inválido', async () => {
    const api = simularApi();
    const { usuario } = abrirPantalla();
    await screen.findByText('Laura');

    await usuario.type(screen.getByLabelText(/actualizar celular/i), '2104567821');
    await usuario.click(botonGuardar());

    expect(await screen.findByText(MENSAJES.celularInvalido, { selector: '.error-campo' })).toBeInTheDocument();
    expect(api.posts()).toHaveLength(0);
  });

  it('con un celular válido sí permite activar SMS y lo envía normalizado', async () => {
    const api = simularApi({
      get: [respuesta(200, DATOS_SIN_CELULAR)],
      post: [
        respuesta(201, {
          ...DATOS_SIN_CELULAR,
          contacto: { ...DATOS_SIN_CELULAR.contacto, celular: '*******567' },
          canales: [
            DATOS_SIN_CELULAR.canales[0],
            { canal: 'sms', activo: true, actualizado_en: '2026-12-16T15:00:00.000Z' },
            DATOS_SIN_CELULAR.canales[2],
          ],
        }),
      ],
    });
    const { usuario } = abrirPantalla();
    await screen.findByText('Andrés');

    await usuario.click(casilla(/sms/i));
    await usuario.type(screen.getByLabelText(/actualizar celular/i), '300 123 4567');
    await usuario.click(botonGuardar());

    expect(await screen.findByRole('status')).toHaveTextContent(/recibirás comunicaciones por correo electrónico y SMS/i);
    expect(api.posts()[0]?.cuerpo).toEqual({
      canales: [
        { canal: 'correo', activo: true },
        { canal: 'sms', activo: true },
        { canal: 'whatsapp', activo: false },
      ],
      celular: '3001234567',
      version_politica: 'v3',
    });
    expect(screen.getByText(/terminado en 567/)).toBeInTheDocument();
    expect(screen.getByLabelText(/actualizar celular/i)).toHaveValue('');
  });
});

describe('guardar', () => {
  it('envía TODOS los canales con la política vigente y confirma con el estado devuelto por el servidor', async () => {
    const resultado = {
      ...DATOS_LAURA,
      canales: [DATOS_LAURA.canales[0], { canal: 'sms', activo: false, actualizado_en: '2026-12-16T15:00:00.000Z' }, DATOS_LAURA.canales[2]],
    };
    const api = simularApi({ post: [respuesta(201, resultado)] });
    const { usuario } = abrirPantalla();
    await screen.findByText('Laura');

    await usuario.click(casilla(/sms/i));
    await usuario.click(botonGuardar());

    const confirmacion = await screen.findByRole('status');
    expect(confirmacion).toHaveTextContent(/guardamos tus preferencias.*correo electrónico\./i);
    expect(confirmacion).toHaveFocus();
    expect(api.posts()[0]?.cuerpo).toEqual({
      canales: [
        { canal: 'correo', activo: true },
        { canal: 'sms', activo: false },
        { canal: 'whatsapp', activo: false },
      ],
      version_politica: 'v3',
    });
    expect(casilla(/sms/i)).toHaveAccessibleDescription(/inactivo desde el 16 de diciembre de 2026/i);
  });

  it('darse de baja de todo: una sola acción que envía los tres canales inactivos', async () => {
    const resultado = { ...DATOS_LAURA, canales: DATOS_LAURA.canales.map((c) => ({ ...c, activo: false, actualizado_en: '2026-12-16T15:00:00.000Z' })) };
    const api = simularApi({ post: [respuesta(201, resultado)] });
    const { usuario } = abrirPantalla();
    await screen.findByText('Laura');

    await usuario.click(botonBaja());

    expect(await screen.findByRole('status')).toHaveTextContent(/te diste de baja de todos los canales/i);
    expect(api.posts()).toHaveLength(1);
    expect(api.posts()[0]?.cuerpo).toEqual({
      canales: [
        { canal: 'correo', activo: false },
        { canal: 'sms', activo: false },
        { canal: 'whatsapp', activo: false },
      ],
      version_politica: 'v3',
    });
    for (const nombre of [/correo electrónico/i, /sms/i, /whatsapp/i]) expect(casilla(nombre)).not.toBeChecked();
  });

  it('darse de baja ignora un celular mal escrito (revocar nunca se bloquea)', async () => {
    const api = simularApi({ post: [respuesta(201, DATOS_LAURA)] });
    const { usuario } = abrirPantalla();
    await screen.findByText('Laura');
    await usuario.type(screen.getByLabelText(/actualizar celular/i), '123');
    await usuario.click(botonBaja());
    await screen.findByRole('status');
    expect(api.posts()[0]?.cuerpo).not.toHaveProperty('celular');
  });

  it('regresión del incidente: ante 429 reintenta y solo confirma cuando el servidor responde 201', async () => {
    const api = simularApi({
      post: [respuesta(429, { codigo: 'demasiadas_solicitudes', mensaje: '' }, { 'retry-after': '1' }), respuesta(201, DATOS_LAURA)],
    });
    const { usuario } = abrirPantalla();
    await screen.findByText('Laura');
    await usuario.click(botonGuardar());

    expect(await screen.findByRole('status')).toHaveTextContent(/guardamos tus preferencias/i);
    expect(api.posts()).toHaveLength(2);
  });

  it('regresión del incidente: si el 429 persiste, avisa que NO se guardó y nunca muestra confirmación', async () => {
    const api = simularApi({ post: [respuesta(429, { codigo: 'demasiadas_solicitudes', mensaje: '' }, { 'retry-after': '1' })] });
    const { usuario } = abrirPantalla();
    await screen.findByText('Laura');
    await usuario.click(casilla(/sms/i));
    await usuario.click(botonGuardar());

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent(/no pudimos guardar tus cambios/i);
    expect(alerta).toHaveFocus();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(api.posts()).toHaveLength(3); // intento + 2 reintentos
    // La elección de la persona se conserva para que pueda intentar de nuevo.
    expect(casilla(/sms/i)).not.toBeChecked();
  });

  it('si el servidor pide esperar mucho (Retry-After alto) avisa de inmediato en vez de dejar "guardando…"', async () => {
    const api = simularApi({ post: [respuesta(429, { codigo: 'demasiadas_solicitudes', mensaje: '' }, { 'retry-after': '60' })] });
    const { usuario } = abrirPantalla();
    await screen.findByText('Laura');
    await usuario.click(botonGuardar());

    expect(await screen.findByRole('alert')).toHaveTextContent(/muchas solicitudes/i);
    expect(api.posts()).toHaveLength(1);
  });

  it('fallo de red: avisa que no se guardó', async () => {
    simularApi({ post: [] }); // sin respuestas → fetch lanza TypeError
    const { usuario } = abrirPantalla();
    await screen.findByText('Laura');
    await usuario.click(botonGuardar());
    expect(await screen.findByRole('alert')).toHaveTextContent(/revisa tu conexión/i);
  });

  it('400 del servidor: muestra sus errores en el resumen', async () => {
    simularApi({
      post: [respuesta(400, { errores: [{ campo: 'version_politica', mensaje: MENSAJES.politicaDesactualizada }] })],
    });
    const { usuario } = abrirPantalla();
    await screen.findByText('Laura');
    await usuario.click(botonGuardar());

    const resumen = (await screen.findByRole('heading', { name: /hay 1 dato por corregir/i })).parentElement!;
    expect(within(resumen).getByText(/la política de tratamiento de datos cambió/i)).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('410 al guardar: cambia a la vista de enlace vencido', async () => {
    simularApi({ post: [respuesta(410, { codigo: 'enlace_vencido', mensaje: '' })] });
    const { usuario } = abrirPantalla();
    await screen.findByText('Laura');
    await usuario.click(botonGuardar());
    expect(await screen.findByRole('heading', { level: 1, name: /este enlace venció/i })).toBeInTheDocument();
  });

  it('un doble toque no envía dos veces', async () => {
    let liberar!: () => void;
    const pendiente = new Promise<void>((r) => (liberar = r));
    const api = simularApi({ post: [respuesta(201, DATOS_LAURA)] });
    const fetchOriginal = globalThis.fetch;
    // Retrasa la respuesta del POST para poder hacer el segundo clic mientras el primero está en vuelo.
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') await pendiente;
      return fetchOriginal(url, init);
    }) as typeof fetch;

    const { usuario } = abrirPantalla();
    await screen.findByText('Laura');
    await usuario.click(botonGuardar());
    expect(botonGuardar).toThrow(); // el texto cambió a "Guardando…"
    const guardando = screen.getByRole('button', { name: /guardando/i });
    expect(guardando).toHaveAttribute('aria-disabled', 'true');
    await usuario.click(guardando);
    liberar();

    await screen.findByRole('status');
    await waitFor(() => expect(api.posts()).toHaveLength(1));
  });
});
