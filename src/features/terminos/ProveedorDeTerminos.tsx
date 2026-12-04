"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Dialog } from "radix-ui";

import { rutaDeTerminos } from "@/auth/guarda";
import { CABECERA_TERMINOS_PENDIENTES, CLAVE_DE_ACEPTADA, esVersionDeTerminos, RUTA_SALIR_DE_TERMINOS, versionDeLaMarca } from "@/auth/terminos";
import {
  TEXTOS_DE_TERMINOS_EN_EL_PANEL as T,
  textoDeAceptada,
  textoDelAviso,
  textoDeLaFranja,
} from "@/features/terminos/textos";

/**
 * Los Términos con el panel abierto (vista 38 · T · 08 y 09, HU-AUTH-012): sale una versión nueva mientras la persona trabaja.
 *
 * El proxy (`src/proxy.ts`) frena la próxima acción con un 403 y la marca de la versión. Las acciones de las vistas no saben
 * nada de esto: cada una cuenta su falla a su manera, así que este proveedor mira las respuestas del navegador a las server
 * actions (`window.fetch`, solo las que llevan la cabecera `Next-Action`) y, si una trae la marca, pide aceptar:
 *
 * - **El aviso** («Aceptá los Términos para seguir») tapa el panel, sin salida más que «Leer y aceptar» y «Cerrar sesión»: no hay
 *   «Ahora no» (Cristian, 30/11). Lo que ya se estaba guardando terminó antes; lo nuevo no empezó.
 * - **La franja** de arriba (`FranjaDeTerminos`) dice lo mismo y deja el botón «Aceptar los Términos» a mano.
 * - **Al volver aceptada** (38T · 09), la misma pantalla de antes muestra «Aceptaste la versión vN de los Términos. Ya podés
 *   seguir.» una vez (`CLAVE_DE_ACEPTADA` en la pestaña, lo deja `PantallaDeTerminos`).
 */
interface EstadoDeTerminos {
  /** La versión que falta aceptar; `null` si no se sabe de ninguna. */
  pendiente: string | null;
  /** Va a la pantalla de aceptación y vuelve después a donde estaba. */
  leerYAceptar: () => void;
  /** Va a la pantalla que cierra la sesión (`/terminos/salir`), la única salida que el proxy deja abierta. */
  cerrarSesion: () => void;
}

const SIN_TERMINOS: EstadoDeTerminos = { pendiente: null, leerYAceptar: () => {}, cerrarSesion: () => {} };

const ContextoDeTerminos = createContext<EstadoDeTerminos>(SIN_TERMINOS);

/** Lo que dice el panel sobre los Términos (`pendiente` es `null` con la cuenta al día); sin proveedor, nada pendiente. */
export function useTerminos(): EstadoDeTerminos {
  return useContext(ContextoDeTerminos);
}

const DURACION_DEL_AVISO_MS = 8000;

/** Si el pedido que sale es una server action: Next le pone la cabecera `Next-Action`. */
function esServerAction(entrada: RequestInfo | URL, init?: RequestInit): boolean {
  try {
    if (new Headers(init?.headers).has("next-action")) return true;
    return typeof Request !== "undefined" && entrada instanceof Request && entrada.headers.has("next-action");
  } catch {
    return false;
  }
}

export function ProveedorDeTerminos({
  children,
  irA = (ruta) => window.location.assign(ruta),
}: {
  children: ReactNode;
  /** Cambio de pantalla completo; en los tests se cambia por un doble. */
  irA?: (ruta: string) => void;
}) {
  const [pendiente, setPendiente] = useState<string | null>(null);
  const [aceptada, setAceptada] = useState<string | null>(null);
  const [cerrando, setCerrando] = useState(false);
  const cerrandoYa = useRef(false);

  // 38T · 09: la pantalla de aceptación dejó dicho en la pestaña que se aceptó; se avisa una vez y se borra. Se lee una sola vez
  // aunque el efecto corra dos veces (modo estricto de desarrollo), y el estado cambia desde un temporizador, no dentro del efecto.
  const leidaDeLaPestana = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (leidaDeLaPestana.current === undefined) {
      let version: string | null = null;
      try {
        version = window.sessionStorage.getItem(CLAVE_DE_ACEPTADA);
        if (version !== null) window.sessionStorage.removeItem(CLAVE_DE_ACEPTADA);
      } catch {
        // Sin almacenamiento de la pestaña no hay aviso: no cambia nada de lo que se puede hacer.
      }
      leidaDeLaPestana.current = esVersionDeTerminos(version) ? version : null;
    }
    const version = leidaDeLaPestana.current;
    if (version === null) return;
    const mostrar = setTimeout(() => setAceptada(version), 0);
    const ocultar = setTimeout(() => setAceptada(null), DURACION_DEL_AVISO_MS);
    return () => {
      clearTimeout(mostrar);
      clearTimeout(ocultar);
    };
  }, []);

  // Las respuestas del proxy a una server action: si trae la marca, hay que aceptar.
  useEffect(() => {
    const original = window.fetch;
    const mirando: typeof window.fetch = async (entrada, init) => {
      const respuesta = await original.call(window, entrada, init);
      if (respuesta.status === 403 && esServerAction(entrada, init)) {
        const version = versionDeLaMarca(respuesta.headers.get(CABECERA_TERMINOS_PENDIENTES));
        if (version) setPendiente(version);
      }
      return respuesta;
    };
    window.fetch = mirando;
    return () => {
      // Si otro la envolvió después, no se le pisa: queda mirando sin efecto (nadie escucha el estado de un proveedor desmontado).
      if (window.fetch === mirando) window.fetch = original;
    };
  }, []);

  const leerYAceptar = useCallback(() => {
    irA(rutaDeTerminos(`${window.location.pathname}${window.location.search}`));
  }, [irA]);

  const cerrarSesion = useCallback(() => {
    if (cerrandoYa.current) return;
    cerrandoYa.current = true;
    setCerrando(true);
    // Una pantalla aparte cierra la sesión: el proxy frena toda server action hasta aceptar, salvo las de `/terminos/**`.
    irA(RUTA_SALIR_DE_TERMINOS);
  }, [irA]);

  const valor = useMemo<EstadoDeTerminos>(() => ({ pendiente, leerYAceptar, cerrarSesion }), [pendiente, leerYAceptar, cerrarSesion]);

  return (
    <ContextoDeTerminos.Provider value={valor}>
      {children}

      <Dialog.Root open={pendiente !== null} modal>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[60] bg-tinta/45" />
          {/* Sin salida más que los dos botones: ni Escape ni un clic afuera lo cierran (no hay «Ahora no»). */}
          <Dialog.Content
            onEscapeKeyDown={(evento) => evento.preventDefault()}
            onPointerDownOutside={(evento) => evento.preventDefault()}
            onInteractOutside={(evento) => evento.preventDefault()}
            className="fixed top-1/2 left-1/2 z-[61] flex w-[480px] max-w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 flex-col gap-3.5 rounded-xl bg-superficie px-[26px] py-6 shadow-2xl outline-none"
          >
            <Dialog.Title className="font-serif text-[21px] leading-tight font-semibold text-balance">{T.tituloDelAviso}</Dialog.Title>
            <Dialog.Description className="text-[13.5px] leading-normal text-pretty text-tinta-2">{textoDelAviso(pendiente)}</Dialog.Description>
            <div className="flex justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={cerrarSesion}
                aria-disabled={cerrando || undefined}
                className="min-h-10 rounded-control border border-grafico-neutro bg-superficie px-4 py-2.5 text-[13.5px] font-semibold text-tinta-2 focus-visible:ring-2 focus-visible:ring-acento focus-visible:outline-none"
              >
                {cerrando ? T.cerrando : T.cerrarSesion}
              </button>
              <button
                type="button"
                onClick={leerYAceptar}
                className="min-h-10 rounded-control bg-marca px-4 py-2.5 text-[13.5px] font-semibold text-superficie hover:bg-marca-media focus-visible:ring-2 focus-visible:ring-acento focus-visible:ring-offset-2 focus-visible:outline-none"
              >
                {T.leerYAceptar}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {aceptada ? (
        <div
          role="status"
          className="fixed bottom-6 left-[344px] z-50 flex items-center gap-3.5 rounded-xl bg-tinta px-4 py-3 text-[13.5px] text-superficie shadow-lg"
        >
          <span aria-hidden className="font-bold text-exito-fondo">
            ✓
          </span>
          <span>{textoDeAceptada(aceptada)}</span>
        </div>
      ) : null}
    </ContextoDeTerminos.Provider>
  );
}

/**
 * La franja de arriba del panel mientras falta aceptar (38T · 08): el texto que dice qué hacer y, a la derecha, «Aceptar los
 * Términos». Va sobre el borde de arriba del contenido (el marco la pone dentro de `<main>`, que es `relative`), sin mover la grilla
 * del marco; con el aviso a la vista el resto del panel no se puede usar de todos modos. Sin nada pendiente no dibuja nada.
 */
export function FranjaDeTerminos() {
  const { pendiente, leerYAceptar } = useTerminos();
  if (pendiente === null) return null;
  return (
    <div role="alert" className="absolute inset-x-0 top-0 z-30 flex items-center gap-3 border-b border-alerta-punto bg-alerta-fondo px-6 py-2 shadow-sm">
      <span aria-hidden className="grid size-5 flex-none place-items-center rounded-pastilla bg-alerta text-mini font-bold text-superficie">
        !
      </span>
      <p className="min-w-0 flex-1 text-cuerpo leading-snug text-pretty text-tinta">{textoDeLaFranja(pendiente)}</p>
      <button
        type="button"
        onClick={leerYAceptar}
        className="min-h-8 flex-none rounded-control border border-borde bg-superficie px-3.5 text-chico font-semibold whitespace-nowrap text-tinta-2 focus-visible:ring-2 focus-visible:ring-acento focus-visible:outline-none"
      >
        {T.accionDeArriba}
      </button>
    </div>
  );
}
