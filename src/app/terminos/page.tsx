import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { destinoSeguro, rutaDeAcceso } from "@/auth/guarda";
import { modoDeAcceso } from "@/auth/modo";
import { PantallaDeTerminos } from "@/features/terminos/PantallaDeTerminos";
import { SitioDePruebaSinAcceso } from "@/features/acceso/SitioDePruebaSinAcceso";
import { RUTA_INICIAL } from "@/shell/pestanas";

export const metadata: Metadata = {
  title: "Términos · Colportaje · Coordinador",
  robots: { index: false, follow: false },
};

/**
 * Vista 38 · T: aceptar los Términos y la Política de Privacidad (HU-AUTH-012, issue #146). Sin marco del panel: el proxy lo saca
 * de todo `/terminos` (la persona todavía no puede usar el panel) y no la deja entrar a nada más hasta que acepta.
 *
 * - Con las variables públicas de Supabase, la pantalla; `?siguiente=` es adónde volver después de aceptar (lo pone la guarda).
 * - Si la cuenta ya aceptó la versión vigente, no hay nada que hacer acá y se vuelve a `siguiente`.
 * - Sin las variables, el panel no tiene login ni cuentas que aceptar: se vuelve al inicio.
 * - Sitio de prueba (export estático, sin servidor): no hay cuentas. La condición es literal y los `import()` están en el `else`
 *   para que las server actions y las cookies no entren al build exportado. Ver README, «Sitio de prueba».
 */
export default async function TerminosPagina({ searchParams }: PageProps<"/terminos">) {
  if (process.env.NEXT_PUBLIC_DEPLOY_PAGES === "1") {
    return <SitioDePruebaSinAcceso titulo="Términos" />;
  } else {
    if (modoDeAcceso() === "apagado") redirect(RUTA_INICIAL);

    const consulta = await searchParams;
    const unico = (valor: string | string[] | undefined) => (Array.isArray(valor) ? valor[0] : valor);
    const siguiente = destinoSeguro(unico(consulta.siguiente));

    const { aceptarTerminosAccion } = await import("@/auth/acciones-terminos");
    const { estadoDeLaCuenta } = await import("@/auth/terminos-servidor");
    const estado = await estadoDeLaCuenta();

    switch (estado.tipo) {
      case "pendientes":
        return (
          <PantallaDeTerminos
            version={estado.version}
            primeraVez={estado.primeraVez}
            correo={estado.correo}
            siguiente={siguiente}
            aceptar={aceptarTerminosAccion}
          />
        );
      case "aceptados":
      case "sin-lectura":
        // Nada que aceptar (o la base todavía no dice qué aceptó la cuenta y la guarda no pide nada): se sigue adonde se iba.
        redirect(siguiente);
      case "sin-sesion":
        redirect(rutaDeAcceso(null, siguiente));
      case "no-disponible":
        redirect(rutaDeAcceso("no-disponible", siguiente));
    }
  }
}
