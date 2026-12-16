/**
 * Limitador de solicitudes de ventana fija, en memoria.
 *
 * Contexto (INCIDENTE.md): en la versión 2.3 el gateway limitaba a 20 solicitudes/min POR IP. Tras el
 * envío masivo, cientos de personas detrás de la misma IP pública de su operador móvil (CGNAT) quedaron
 * bloqueadas con 429 al darse de baja. Por eso aquí la clave principal es el TOKEN (un contacto) y el
 * límite por IP es solo un techo anti-abuso muy por encima del pico total esperado.
 *
 * Diseño:
 *  - Ventana fija: O(1) en memoria y CPU por solicitud. Admite hasta 2× el máximo en el borde entre
 *    ventanas; aceptable porque el objetivo es frenar abuso, no facturar con precisión.
 *  - Reloj inyectado → pruebas deterministas.
 *  - Purga perezosa de ventanas vencidas: sin timers que mantengan vivo el proceso.
 *  - La interfaz `Limitador` permite cambiar a un almacén compartido (Redis) cuando haya varias
 *    instancias, sin tocar las rutas.
 *
 * @author Georgio
 */
import type { LimiteVentana } from '../config';
import type { Reloj } from '../reloj';

export interface ResultadoLimite {
  permitido: boolean;
  /** Cuánto falta para que se reinicie la ventana; útil para la cabecera Retry-After. */
  reintentarEnMs: number;
}

export interface Limitador {
  consumir(clave: string): ResultadoLimite;
}

interface Ventana {
  inicioMs: number;
  cuenta: number;
}

export class LimitadorVentanaFija implements Limitador {
  private readonly ventanas = new Map<string, Ventana>();
  private ultimaPurgaMs: number;

  constructor(
    private readonly limite: LimiteVentana,
    private readonly reloj: Reloj,
  ) {
    this.ultimaPurgaMs = reloj.ahora().getTime();
  }

  consumir(clave: string): ResultadoLimite {
    const ahoraMs = this.reloj.ahora().getTime();
    this.purgarSiCorresponde(ahoraMs);

    let ventana = this.ventanas.get(clave);
    // Ventana nueva si no existe o si ya pasó su duración.
    if (!ventana || ahoraMs - ventana.inicioMs >= this.limite.ventanaMs) {
      ventana = { inicioMs: ahoraMs, cuenta: 0 };
      this.ventanas.set(clave, ventana);
    }

    ventana.cuenta += 1;
    const reintentarEnMs = ventana.inicioMs + this.limite.ventanaMs - ahoraMs;
    return { permitido: ventana.cuenta <= this.limite.maximo, reintentarEnMs };
  }

  /** Cantidad de claves vivas (para pruebas y métricas). */
  get tamano(): number {
    return this.ventanas.size;
  }

  /** Como máximo una vez por ventana, elimina las ventanas que ya vencieron (evita crecer sin límite). */
  private purgarSiCorresponde(ahoraMs: number): void {
    if (ahoraMs - this.ultimaPurgaMs < this.limite.ventanaMs) return;
    for (const [clave, ventana] of this.ventanas) {
      if (ahoraMs - ventana.inicioMs >= this.limite.ventanaMs) this.ventanas.delete(clave);
    }
    this.ultimaPurgaMs = ahoraMs;
  }
}
