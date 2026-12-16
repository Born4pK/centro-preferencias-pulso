/**
 * Revisión automática de accesibilidad (verificación no funcional, sección 7).
 *
 * Ejecuta axe-core (el motor de Lighthouse y de las extensiones axe DevTools) con las reglas de
 * WCAG 2.0, 2.1 y 2.2 niveles A y AA sobre cada estado de la pantalla.
 *
 * Limitación conocida: en jsdom no hay motor de render, así que axe no puede calcular el contraste
 * de color (regla color-contrast). El contraste se verificó a mano con los valores anotados en
 * estilos.css; ver DECISIONES.md (pruebas) para el plan de cubrirlo con un navegador real.
 *
 * @author Georgio
 */
import { screen } from '@testing-library/react';
import axe, { type Result } from 'axe-core';
import { beforeEach, describe, expect, it } from 'vitest';
// El index.html REAL que se publica: así se revisan su idioma y su título, no unos inventados para la prueba.
import indexHtml from '../../index.html?raw';
import { abrirPantalla, DATOS_SIN_CELULAR, respuesta, simularApi } from './ayudantes';

// jsdom arranca con un documento vacío: se le aplican el lang y el <title> del index.html publicado.
beforeEach(() => {
  const publicado = new DOMParser().parseFromString(indexHtml, 'text/html');
  document.documentElement.lang = publicado.documentElement.lang;
  document.title = publicado.title;
});

async function revisar(): Promise<Result[]> {
  const resultado = await axe.run(document, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] },
    rules: { 'color-contrast': { enabled: false } },
  });
  return resultado.violations;
}

/** Mensaje legible cuando falla: regla, impacto y nodos afectados. */
function describir(violaciones: Result[]): string {
  return violaciones
    .map((v) => `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes.map((n) => n.target.join(' ')).join('\n  ')}`)
    .join('\n');
}

describe('accesibilidad WCAG 2.2 AA (axe-core)', () => {
  it('estado: cargando', async () => {
    simularApi({ get: [() => new Promise<Response>(() => {}) as unknown as Response] });
    abrirPantalla();
    const violaciones = await revisar();
    expect(violaciones, describir(violaciones)).toEqual([]);
  });

  it('estado: formulario listo', async () => {
    simularApi();
    abrirPantalla();
    await screen.findByText('Laura');
    const violaciones = await revisar();
    expect(violaciones, describir(violaciones)).toEqual([]);
  });

  it('estado: formulario con errores de validación', async () => {
    simularApi({ get: [respuesta(200, DATOS_SIN_CELULAR)] });
    const { usuario } = abrirPantalla();
    await screen.findByText('Andrés');
    await usuario.click(screen.getByRole('checkbox', { name: /sms/i }));
    await usuario.type(screen.getByLabelText(/actualizar celular/i), '12');
    await usuario.click(screen.getByRole('button', { name: /guardar preferencias/i }));
    await screen.findByRole('heading', { name: /por corregir/i });

    const violaciones = await revisar();
    expect(violaciones, describir(violaciones)).toEqual([]);
  });

  it('estado: confirmación', async () => {
    simularApi({ post: [respuesta(201, DATOS_SIN_CELULAR)] });
    const { usuario } = abrirPantalla();
    await screen.findByText('Laura');
    await usuario.click(screen.getByRole('button', { name: /darme de baja de todo/i }));
    await screen.findByRole('status');

    const violaciones = await revisar();
    expect(violaciones, describir(violaciones)).toEqual([]);
  });

  it('estado: error al guardar', async () => {
    simularApi({ post: [respuesta(500, { codigo: 'error_interno', mensaje: '' })] });
    const { usuario } = abrirPantalla();
    await screen.findByText('Laura');
    await usuario.click(screen.getByRole('button', { name: /guardar preferencias/i }));
    await screen.findByRole('alert');

    const violaciones = await revisar();
    expect(violaciones, describir(violaciones)).toEqual([]);
  });

  it('estado: enlace vencido', async () => {
    simularApi({ get: [respuesta(410, { codigo: 'enlace_vencido', mensaje: '' })] });
    abrirPantalla();
    await screen.findByRole('heading', { name: /venció/i });
    const violaciones = await revisar();
    expect(violaciones, describir(violaciones)).toEqual([]);
  });
});
