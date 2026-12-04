"use client";

import { useEffect, useRef, useState } from "react";

import type { ResultadoCierre } from "@/auth/acceso";
import { rutaDeAcceso } from "@/auth/guarda";
import { Cartel, CLASE_DE_ENLACE, MarcoDeAcceso } from "@/features/acceso/MarcoDeAcceso";
import { TEXTOS_DE_TERMINOS as T } from "@/features/terminos/textos";

/**
 * «Cerrar sesión» de quien todavía no aceptó los Términos (vista 38 · T: es su única otra salida). Cierra la sesión apenas se
 * abre y vuelve a la pantalla de acceso con el aviso «Cerraste sesión.».
 *
 * Es una pantalla y no una llamada directa desde la de aceptación (ni la server action desde el aviso del panel) porque mientras
 * la aceptación está pendiente el proxy frena toda server action, salvo las que se piden desde `/terminos/**`
 * (`src/proxy.ts`). Si no llega al servidor lo dice, qué hacer, y deja reintentar: nunca queda en «Cerrando sesión…» para siempre.
 */
export function PantallaDeSalida({
  cerrar,
  irA = (ruta) => window.location.assign(ruta),
}: {
  /** Server action `cerrarSesionAccion`. */
  cerrar: () => Promise<ResultadoCierre>;
  /** Cambio de pantalla completo; en los tests se cambia por un doble. */
  irA?: (ruta: string) => void;
}) {
  const [fallo, setFallo] = useState(false);
  // Cada intento de cierre es un número: el efecto corre uno por número aunque se monte dos veces (modo estricto de desarrollo).
  const [intento, setIntento] = useState(1);
  const hecho = useRef(0);
  const titulo = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (hecho.current >= intento) return;
    hecho.current = intento;
    // Cerrada, o cerrada sin avisar al servidor (la cookie se borra igual): para la persona es lo mismo.
    cerrar().then(
      () => irA(rutaDeAcceso("cerrada")),
      () => setFallo(true),
    );
  }, [cerrar, irA, intento]);

  useEffect(() => {
    titulo.current?.focus();
  }, []);

  return (
    <MarcoDeAcceso pie="Cerrando sesión">
      <h1 ref={titulo} tabIndex={-1} className="font-serif text-[26px] leading-tight font-semibold outline-none">
        {T.cerrando}
      </h1>
      {fallo ? <Cartel aviso={{ texto: T.noSeCerro, rol: "alert", tono: "error" }} /> : null}
      <span aria-live="polite" className="sr-only">
        {fallo ? null : T.cerrando}
      </span>
      {fallo ? (
        <button
          type="button"
          onClick={() => {
            setFallo(false);
            setIntento((n) => n + 1);
          }}
          className={`${CLASE_DE_ENLACE} self-start underline`}
        >
          {T.reintentar}
        </button>
      ) : null}
    </MarcoDeAcceso>
  );
}
