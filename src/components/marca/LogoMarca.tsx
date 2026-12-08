import { cn } from "@/lib/utils";

import {
  PROPORCION_DEL_LOGO,
  TRAZADO_C,
  TRAZADO_LIBRO,
  TRAZADO_PIN,
  TRAZADO_PORTORES,
  VISTA_DEL_LOGO,
} from "./trazados-del-logo";

/** Nombre accesible del logo (el que lee un lector de pantalla cuando el logo está solo). */
export const NOMBRE_DEL_LOGO = "Colportores";

/**
 * Alto mínimo del logo en pantalla según el manual de marca (§7): por debajo de 24 px el libro del pin se empasta y se
 * usa el ícono. Ningún lugar del panel lo achica más que esto.
 */
export const ALTO_MINIMO_DEL_LOGO = 24;

export interface PropiedadesDelLogo {
  /**
   * Alto en px. El ancho sale de la proporción del logo, sin deformarlo (manual §9). No baja de `ALTO_MINIMO_DEL_LOGO`.
   * Default 24, el del encabezado.
   */
  alto?: number;
  /**
   * `"oscuro"` fuerza la versión para fondos oscuros (la columna de marca del acceso, que es azul `--marca` en cualquier
   * tema). Sin esto el logo sigue al tema vigente: claro, y oscuro bajo un ancestro `.dark`.
   */
  sobre?: "oscuro";
  /**
   * `true` cuando el logo va dentro de un enlace o de un botón que ya tiene su propio nombre accesible: el SVG queda fuera del
   * árbol de accesibilidad y el nombre lo da el contenedor. Sin esto el logo es una imagen con nombre «Colportores».
   */
  decorativo?: boolean;
  className?: string;
}

/**
 * El logo de Colportores (nombre con el pin lleno como «o»), manual de marca v1.0 del 30/11/2026.
 *
 * Es el mismo SVG de `disenio-vistas/marca/svg/logo-claro.svg` en línea y con sus colores en tokens (`--logo-nombre`,
 * `--logo-pin`, `--logo-papel`, de `globals.css`), que valen lo mismo que `logo-claro.svg` y, bajo `.dark` o `.logo-sobre-oscuro`,
 * lo mismo que `logo-oscuro.svg`. Así el cambio de tema es un cambio de variables CSS: sin segundo archivo que cargar ni
 * parpadeo. No se usa `logo-auto.svg` a propósito: ese reacciona a `prefers-color-scheme` del sistema, y el panel es claro
 * aunque el sistema sea oscuro (nombre claro sobre fondo claro: ilegible).
 *
 * Zona de respeto (manual §6): 1x libre alrededor, donde x es la altura de la «x» del nombre (≈ 0,44 del alto del logo). Quien lo
 * pone deja ese aire; el componente no agrega márgenes propios.
 */
export function LogoMarca({ alto = ALTO_MINIMO_DEL_LOGO, sobre, decorativo = false, className }: PropiedadesDelLogo) {
  const altoFinal = Math.max(alto, ALTO_MINIMO_DEL_LOGO);
  const ancho = Math.round(altoFinal * PROPORCION_DEL_LOGO * 100) / 100;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={VISTA_DEL_LOGO}
      width={ancho}
      height={altoFinal}
      {...(decorativo ? { "aria-hidden": true } : { role: "img", "aria-label": NOMBRE_DEL_LOGO })}
      focusable="false"
      data-logo-marca={sobre === "oscuro" ? "oscuro" : "tema"}
      className={cn("block flex-none", sobre === "oscuro" && "logo-sobre-oscuro", className)}
    >
      <path className="fill-logo-nombre" d={TRAZADO_C} />
      <g transform="translate(25.75 -32.57) scale(0.44)">
        <path className="fill-logo-pin" fillRule="evenodd" d={TRAZADO_PIN} />
        <path className="fill-logo-papel" d={TRAZADO_LIBRO} />
      </g>
      <path className="fill-logo-nombre" transform="translate(64.63 0)" d={TRAZADO_PORTORES} />
    </svg>
  );
}
