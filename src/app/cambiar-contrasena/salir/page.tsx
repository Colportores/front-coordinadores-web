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
 * Cierra la sesión de quien todavía tiene la contraseña temporal (vista 43, issue #259: «Cerrar sesión» es su única salida). Es una
 * pantalla, como `/terminos/salir`, porque mientras la contraseña sea temporal el proxy frena toda server action salvo las que se
 * piden desde `/cambiar-contrasena/**`. Vuelve al login con el aviso «Cerraste sesión.»; al entrar de nuevo la pantalla aparece otra vez.
 *
 * - Con las variables públicas de Supabase, cierra la sesión y vuelve a la pantalla de acceso.
 * - Sin ellas, el panel no tiene login: se vuelve al inicio.
 * - Sitio de prueba (export estático, sin servidor): no hay sesión que cerrar. La condición es literal y el `import()` está en el
 *   `else` para que las server actions y las cookies no entren al build exportado. Ver README, «Sitio de prueba».
 */
export default async function SalirDeCambiarContrasenaPagina() {
  if (process.env.NEXT_PUBLIC_DEPLOY_PAGES === "1") {
    return <SitioDePruebaSinAcceso titulo="Cerrar sesión" />;
  } else {
    if (modoDeAcceso() === "apagado") redirect(RUTA_INICIAL);

    const { cerrarSesionAccion } = await import("@/auth/acciones");
    return <PantallaDeSalida cerrar={cerrarSesionAccion} />;
  }
}
