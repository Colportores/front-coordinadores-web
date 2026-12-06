import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import type { ColportorDeFicha } from "@/datos/equipo/ficha/contrato";

/** El parámetro de la dirección que dice qué ficha está abierta: `/equipo?ficha=<id>` y `/inicio?ficha=<id>` (decisión del 06/12, #254). */
export const PARAMETRO_FICHA = "ficha";

function fichaDeLaDireccion(): string | null {
  return new URLSearchParams(window.location.search).get(PARAMETRO_FICHA);
}

/**
 * La ficha abierta de una pantalla, con su propia dirección (`?ficha=<id>`): «Atrás» del navegador la cierra y vuelve a la tabla, y
 * recargar la deja abierta. «‹ Volver» sigue igual: cierra la ficha y deja la misma tabla.
 *
 * Abrirla suma una entrada al historial; cerrarla con «‹ Volver» la deshace con «atrás» (así no quedan entradas de sobra) y, si la ficha
 * se abrió desde la dirección (se recargó o se pegó el vínculo), solo saca el parámetro. `conocida` dice a quién pertenece un id de la
 * dirección: un id que la pantalla no conoce no abre nada (la persona ya no está o el vínculo es viejo).
 */
export function useFichaEnLaUrl(conocida: (id: string) => ColportorDeFicha | null) {
  const parametros = useSearchParams();
  const buscar = useRef(conocida);
  useEffect(() => {
    buscar.current = conocida;
  });
  const [ficha, setFicha] = useState<ColportorDeFicha | null>(() => {
    const id = parametros?.get(PARAMETRO_FICHA) ?? null;
    return id === null ? null : conocida(id);
  });
  /** Hay una entrada del historial que la pantalla sumó al abrir la ficha: se puede volver con «atrás». */
  const sumada = useRef(false);

  // «Atrás» y «Adelante» del navegador.
  useEffect(() => {
    const alMoverse = () => {
      const id = fichaDeLaDireccion();
      sumada.current = id !== null;
      setFicha(id === null ? null : buscar.current(id));
    };
    window.addEventListener("popstate", alMoverse);
    return () => window.removeEventListener("popstate", alMoverse);
  }, []);

  const abrir = useCallback((colportor: ColportorDeFicha) => {
    setFicha(colportor);
    if (fichaDeLaDireccion() === colportor.id) return;
    const url = new URL(window.location.href);
    url.searchParams.set(PARAMETRO_FICHA, colportor.id);
    window.history.pushState(null, "", url.pathname + url.search + url.hash);
    sumada.current = true;
  }, []);

  const cerrar = useCallback(() => {
    setFicha(null);
    if (sumada.current) {
      sumada.current = false;
      window.history.back();
      return;
    }
    if (fichaDeLaDireccion() === null) return;
    const url = new URL(window.location.href);
    url.searchParams.delete(PARAMETRO_FICHA);
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, []);

  return { ficha, abrir, cerrar };
}
