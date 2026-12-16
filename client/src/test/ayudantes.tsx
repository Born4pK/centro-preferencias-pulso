/**
 * Utilidades de prueba: API simulada a nivel de fetch (se prueba también el cliente HTTP real)
 * y datos con la misma forma que devuelve el servidor.
 * @author Georgio
 */
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import type { PreferenciasDto } from '@pulso/shared';
import { App } from '../App';
import { crearClientePreferencias } from '../api/clientePreferencias';

export const TOKEN = 'tp_7Kq2mX9vB3nR8sL1wZ4c';

/** Respuesta del GET para c-1001 (igual a la del servidor real). */
export const DATOS_LAURA: PreferenciasDto = {
  contacto: { nombre: 'Laura', correo: 'la***@correo-ejemplo.co', celular: '*******821' },
  canales: [
    { canal: 'correo', activo: true, actualizado_en: '2025-03-14T21:20:11.000Z' },
    { canal: 'sms', activo: true, actualizado_en: '2026-11-21T00:41:03.000Z' },
    { canal: 'whatsapp', activo: false, actualizado_en: null },
  ],
  politica_vigente: 'v3',
};

/** Contacto sin celular. */
export const DATOS_SIN_CELULAR: PreferenciasDto = {
  contacto: { nombre: 'Andrés', correo: 'am***@correo-ejemplo.co', celular: null },
  canales: [
    { canal: 'correo', activo: true, actualizado_en: '2024-08-01T15:00:00.000Z' },
    { canal: 'sms', activo: false, actualizado_en: null },
    { canal: 'whatsapp', activo: false, actualizado_en: null },
  ],
  politica_vigente: 'v3',
};

export function respuesta(status: number, cuerpo?: unknown, cabeceras: Record<string, string> = {}) {
  return () =>
    new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), {
      status,
      headers: { 'content-type': 'application/json', ...cabeceras },
    });
}

type Fabrica = () => Response;

/**
 * Simula el API: cada método tiene una cola de respuestas; la última se repite.
 * Registra las llamadas para verificar qué envió el cliente.
 */
export function simularApi({ get = [respuesta(200, DATOS_LAURA)], post = [] as Fabrica[] }: { get?: Fabrica[]; post?: Fabrica[] } = {}) {
  const llamadas: { metodo: string; url: string; cuerpo: unknown }[] = [];
  const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
    const metodo = init?.method ?? 'GET';
    llamadas.push({ metodo, url, cuerpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    const cola = metodo === 'POST' ? post : get;
    const fabrica = cola.length > 1 ? cola.shift() : cola[0];
    if (!fabrica) throw new TypeError('Failed to fetch');
    return fabrica();
  });
  vi.stubGlobal('fetch', fetchFalso);
  return {
    llamadas,
    posts: () => llamadas.filter((l) => l.metodo === 'POST'),
  };
}

/** Abre la pantalla como si viniera del enlace del correo. Las esperas de reintento son instantáneas. */
export function abrirPantalla({ token = TOKEN as string | null } = {}) {
  window.history.replaceState(null, '', token ? `/?t=${token}` : '/');
  const usuario = userEvent.setup();
  const utilidades = render(<App cliente={crearClientePreferencias({ esperar: async () => {} })} />);
  return { usuario, ...utilidades };
}
