/**
 * Configuración de Vite (build y servidor de desarrollo) y de Vitest (pruebas del cliente).
 * @author Georgio
 */
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // En desarrollo, el cliente (5173) le pasa /api al servidor (3000): mismo origen para el navegador.
    proxy: { '/api': 'http://127.0.0.1:3000' },
  },
  build: {
    outDir: 'dist',
    // Sin source maps en producción: no se publica el código fuente comentado.
    sourcemap: false,
    // Chrome, Edge y Firefox recientes (requisito no funcional).
    target: 'es2022',
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
