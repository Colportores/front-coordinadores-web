import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import type { ColportorDeFicha } from "@/datos/equipo/ficha/contrato";

/** El parámetro de la dirección que dice qué ficha está abierta: `/equipo?ficha=<id>` y `/inicio?ficha=<id>` (decisión del 06/12, #254). */
export const PARAMETRO_FICHA = "ficha";

function fichaDeLaDireccion(): string | null {
  return new URLSearchParams(window.location.search).get(PARAMETRO_FICHA);
}

function sacarFichaDeLaDireccion() {
  const url = new URL(window.location.href);
  url.searchParams.delete(PARAMETRO_FICHA);
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
}

/** Lo que dice la pantalla cuando el vínculo trae una ficha que ya no existe o que no es de esta pantalla. */
export const TEXTO_FICHA_NO_DISPONIBLE = "Esa ficha ya no está disponible.";

/**
 * La ficha abierta de una pantalla, con su propia dirección (`?ficha=<id>`): «Atrás» del navegador la cierra y vuelve a la tabla, y
 * recargar la deja abierta. «‹ Volver» sigue igual: cierra la ficha y deja la misma tabla.
 *
 * Abrirla suma una entrada al historial; cerrarla con «‹ Volver» la deshace con «atrás» (así no quedan entradas de sobra) y, si la ficha
 * se abrió desde la dirección (se recargó o se pegó el vínculo), o si otra navegación ya la sacó de la dirección, no vuelve: solo saca el
 * parámetro (si queda). `conocida` dice a quién pertenece un id de la dirección: un id que la pantalla no conoce (la persona ya no está o el
 * vínculo es viejo) no abre nada, saca el parámetro de la dirección y deja `noDisponible` para que la pantalla lo avise
 * (`TEXTO_FICHA_NO_DISPONIBLE`). Con `habilitada` en `false` (la pantalla no sabe abrir fichas) no hace ni avisa nada.
 */
export function useFichaEnLaUrl(conocida: (id: string) => ColportorDeFicha | null, habilitada = true) {
  const parametros = useSearchParams();
  const buscar = useRef(conocida);
  const activa = useRef(habilitada);
  useEffect(() => {
    buscar.current = conocida;
    activa.current = habilitada;
  });
  const [inicial] = useState(() => {
    const id = parametros?.get(PARAMETRO_FICHA) ?? null;
    const encontrada = id === null ? null : conocida(id);
    return { ficha: encontrada, noDisponible: id !== null && encontrada === null && habilitada };
  });
  const [ficha, setFicha] = useState<ColportorDeFicha | null>(inicial.ficha);
  const [noDisponible, setNoDisponible] = useState(inicial.noDisponible);
  /** Hay una entrada del historial que la pantalla sumó al abrir la ficha: se puede volver con «atrás». */
  const sumada = useRef(false);

  // Un vínculo con una ficha que no existe no se queda en la dirección: recargar no repite el aviso.
  useEffect(() => {
    if (inicial.noDisponible) sacarFichaDeLaDireccion();
  }, [inicial]);

  // «Atrás» y «Adelante» del navegador.
  useEffect(() => {
    const alMoverse = () => {
      const id = fichaDeLaDireccion();
      sumada.current = id !== null;
      const encontrada = id === null ? null : buscar.current(id);
      setFicha(encontrada);
      const falta = id !== null && encontrada === null && activa.current;
      setNoDisponible(falta);
      if (falta) {
        sumada.current = false;
        sacarFichaDeLaDireccion();
      }
    };
    window.addEventListener("popstate", alMoverse);
    return () => window.removeEventListener("popstate", alMoverse);
  }, []);

  const abrir = useCallback((colportor: ColportorDeFicha) => {
    setFicha(colportor);
    setNoDisponible(false);
    if (fichaDeLaDireccion() === colportor.id) return;
    const url = new URL(window.location.href);
    url.searchParams.set(PARAMETRO_FICHA, colportor.id);
    window.history.pushState(null, "", url.pathname + url.search + url.hash);
    sumada.current = true;
  }, []);

  const cerrar = useCallback(() => {
    setFicha(null);
    setNoDisponible(false);
    const enLaDireccion = fichaDeLaDireccion() !== null;
    // «Atrás» solo si la dirección todavía lleva la ficha: si otra navegación (el menú lateral a la misma ruta) ya la sacó, volver caería
    // en la entrada con `?ficha` y la reabriría.
    if (sumada.current && enLaDireccion) {
      sumada.current = false;
      window.history.back();
      return;
    }
    sumada.current = false;
    if (enLaDireccion) sacarFichaDeLaDireccion();
  }, []);

  return { ficha, abrir, cerrar, noDisponible };
}
