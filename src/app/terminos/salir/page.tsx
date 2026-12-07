import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { modoDeAcceso } from "@/auth/modo";
import { SitioDePruebaSinAcceso } from "@/features/acceso/SitioDePruebaSinAcceso";
import { PantallaDeSalida } from "@/features/terminos/PantallaDeSalida";
import { RUTA_INICIAL } from "@/shell/pestanas";

export const metadata: Metadata = {
  title: "Cerrar sesión · Colportaje · Coordinador",
  robots: { index: false, follow: false },
};

/**
 * Cierra la sesión de quien todavía no aceptó los Términos (vista 38 · T, HU-AUTH-012). Ver `PantallaDeSalida`: es una pantalla
 * porque el proxy solo deja pasar las server actions que se piden desde `/terminos/**` mientras falte aceptar.
 *
 * - Con las variables públicas de Supabase, cierra la sesión y vuelve a la pantalla de acceso.
 * - Sin ellas, el panel no tiene login: se vuelve al inicio.
 * - Sitio de prueba (export estático, sin servidor): no hay sesión que cerrar. La condición es literal y el `import()` está en el
 *   `else` para que las server actions y las cookies no entren al build exportado. Ver README, «Sitio de prueba».
 */
export default async function SalirDeTerminosPagina() {
  if (process.env.NEXT_PUBLIC_DEPLOY_PAGES === "1") {
    return <SitioDePruebaSinAcceso titulo="Cerrar sesión" />;
  } else {
    if (modoDeAcceso() === "apagado") redirect(RUTA_INICIAL);

    const { cerrarSesionAccion } = await import("@/auth/acciones");
    return <PantallaDeSalida cerrar={cerrarSesionAccion} />;
  }
}
