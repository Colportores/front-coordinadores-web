import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { rutaDeAcceso } from "@/auth/guarda";
import { modoDeAcceso } from "@/auth/modo";
import { SitioDePruebaSinAcceso } from "@/features/acceso/SitioDePruebaSinAcceso";
import { PantallaDeContrasenaTemporal } from "@/features/contrasena-temporal/PantallaDeContrasenaTemporal";
import { RUTA_INICIAL } from "@/shell/pestanas";

export const metadata: Metadata = {
  title: "Cambiá tu contraseña · Colportaje · Coordinador",
  robots: { index: false, follow: false },
};

/**
 * Vista 43: la pantalla obligatoria «Cambiá tu contraseña» de la cuenta con contraseña temporal (issue #259). Sin marco del panel: el
 * proxy lo saca de todo `/cambiar-contrasena` (la persona todavía no puede usar el panel) y no la deja entrar a nada más hasta que
 * cambia la contraseña.
 *
 * - Con las variables públicas de Supabase y la marca `debe_cambiar_contrasena` en `true`, la pantalla.
 * - Con la marca apagada no hay nada que hacer acá: se va a Inicio.
 * - Sin las variables, el panel no tiene login ni cuentas: se vuelve al inicio.
 * - Sitio de prueba (export estático, sin servidor): no hay cuentas. La condición es literal y los `import()` están en el `else`
 *   para que las server actions y las cookies no entren al build exportado. Ver README, «Sitio de prueba».
 */
export default async function CambiarContrasenaPagina() {
  if (process.env.NEXT_PUBLIC_DEPLOY_PAGES === "1") {
    return <SitioDePruebaSinAcceso titulo="Cambiá tu contraseña" />;
  } else {
    if (modoDeAcceso() === "apagado") redirect(RUTA_INICIAL);

    const { cambiarContrasenaTemporalAccion } = await import("@/auth/acciones-contrasena-temporal");
    const { estadoDeLaContrasena } = await import("@/auth/contrasena-temporal-servidor");
    const estado = await estadoDeLaContrasena();

    switch (estado.tipo) {
      case "pendiente":
        return <PantallaDeContrasenaTemporal cambiar={cambiarContrasenaTemporalAccion} />;
      case "al-dia":
        redirect(RUTA_INICIAL);
      case "sin-sesion":
        redirect(rutaDeAcceso(null));
      case "no-disponible":
        redirect(rutaDeAcceso("no-disponible"));
    }
  }
}
