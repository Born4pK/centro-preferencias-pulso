/**
 * Configuración de Vitest para el servidor.
 * @author Georgio
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    // Cada archivo de prueba crea su propia base en memoria: se pueden ejecutar en paralelo sin interferir.
    pool: 'threads',
  },
});
