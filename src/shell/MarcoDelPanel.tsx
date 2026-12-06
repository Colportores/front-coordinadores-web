import type { ReactNode } from "react";

import type { ResultadoCierre } from "@/auth/acceso";
import { hayAvisoDeVersionDePrueba } from "@/config/datos-simulados";
import type { ResultadoCampanias, ResumenCoordinador } from "@/datos/shell/contrato";
import { cn } from "@/lib/utils";
import { AvisoSinCampania } from "@/shell/AvisoSinCampania";
import { AvisoVersionDePrueba } from "@/shell/AvisoVersionDePrueba";
import { FranjaDeTerminos, ProveedorDeTerminos } from "@/features/terminos/ProveedorDeTerminos";
import { ContenidoPestana } from "@/shell/ContenidoPestana";
import type { DefinicionPestana } from "@/shell/pestanas";
import { Topbar } from "@/shell/Topbar";

/**
 * El marco de toda pantalla: topbar arriba y la pestaña debajo, con su propio scroll.
 * Solo escritorio: el diseño fija un ancho mínimo de 1280px. Con datos
 * simulados (sitio de prueba, panel sin conexión o pestañas sin conectar) hay una fila más arriba de todo, la del aviso;
 * `--alto-aviso` la descuenta de las alturas que dependen de la ventana.
 *
 * Sin ninguna campaña en curso ni por empezar (`resumen.campaniaId` null), todas las pestañas muestran el mismo aviso que
 * guía, en lugar de su contenido (decisión de Cristian, 23/10, «Sin campaña», #77): el topbar y las pestañas quedan.
 */
export function MarcoDelPanel({
  resumen,
  pestanas,
  pedirCampanias,
  cerrarSesion,
  children,
}: {
  resumen: ResumenCoordinador;
  pestanas: DefinicionPestana[];
  /** Ver `Topbar`. Sin ella, el selector de campaña usa las simuladas. */
  pedirCampanias?: () => Promise<ResultadoCampanias>;
  /** Ver `Topbar`. Sin ella (sitio de prueba, panel sin login) el avatar no abre ningún menú. */
  cerrarSesion?: () => Promise<ResultadoCierre>;
  children: ReactNode;
}) {
  const avisoDePrueba = hayAvisoDeVersionDePrueba();

  const marco = (
    <div
      className={cn(
        "grid h-screen min-w-[1280px] overflow-hidden",
        avisoDePrueba
          ? "grid-rows-[auto_var(--spacing-topbar)_1fr] [--alto-aviso:var(--spacing-aviso)]"
          : "grid-rows-[var(--spacing-topbar)_1fr]",
      )}
    >
      <AvisoVersionDePrueba />
      <Topbar resumen={resumen} pestanas={pestanas} pedirCampanias={pedirCampanias} cerrarSesion={cerrarSesion} />
      <main className="relative overflow-hidden">
        <FranjaDeTerminos />
        {resumen.campaniaId === null ? (
          <ContenidoPestana titulo="Sin campaña">
            <AvisoSinCampania />
          </ContenidoPestana>
        ) : (
          children
        )}
      </main>
    </div>
  );

  // Con login (`cerrarSesion` solo llega en ese modo) el proveedor mira si el proxy frena una acción por Términos sin aceptar
  // (HU-AUTH-012, vista 38 · T · 08). Sin login (sitio de prueba, panel sin sesión) no hay cuentas que acepten nada.
  return cerrarSesion ? <ProveedorDeTerminos>{marco}</ProveedorDeTerminos> : marco;
}
