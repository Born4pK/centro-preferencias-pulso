/**
 * Abstracción del reloj.
 *
 * El vencimiento del token (30 días), la fecha de cada cambio y las ventanas del limitador
 * dependen de "ahora". Inyectar el reloj hace que esas reglas sean deterministas en pruebas
 * (sin esperar 30 días ni usar fake timers globales).
 *
 * @author Georgio
 */
export interface Reloj {
  ahora(): Date;
}

/** Reloj real del sistema. */
export const relojSistema: Reloj = { ahora: () => new Date() };

/** Reloj controlable para pruebas: arranca en una fecha fija y se puede adelantar. */
export class RelojManual implements Reloj {
  private actualMs: number;

  constructor(inicio: Date) {
    this.actualMs = inicio.getTime();
  }

  ahora(): Date {
    return new Date(this.actualMs);
  }

  avanzar(ms: number): void {
    this.actualMs += ms;
  }
}
