import { useCallback, useRef, useState } from "react";

import type { ColportorDeEquipo, DatosEquipoPorCiudad } from "@/datos/equipo/contrato";
import { MENSAJE_SESION_VENCIDA } from "@/lib/mensajes";

import type { AccionesEquipo } from "./acciones";

export const TEXTO_QUITADOS_NO_LEIDOS = "No pudimos leer a quienes se quitó de la campaña. Revisá la conexión y tocá «Reintentar».";
const TEXTO_SIN_CONEXION = "Necesitás conexión para leer a quienes se quitó de la campaña.";
const TEXTO_ERROR = "No pudimos leer a quienes se quitó de la campaña. Probá de nuevo más tarde.";

export interface QuitadosDeLaCampania {
  /** A quienes se quitó de la campaña; `undefined` si la fuente no los lee o todavía no se pudieron leer. */
  quitados: ColportorDeEquipo[] | undefined;
  /** La primera lectura falló y todavía no se pudo repetir: el filtro «Dados de baja» avisa y ofrece «Reintentar». */
  noLeidos: boolean;
  /** Hay una nueva lectura en curso: «Reintentar» queda apagado (un doble toque no pide dos veces). */
  leyendo: boolean;
  /** Por qué falló el último «Reintentar»; `null` si no falló o no se tocó. */
  falla: string | null;
  /** `undefined`: no hay con qué releer, el aviso no ofrece el botón. */
  reintentar: (() => void) | undefined;
}

/**
 * Los quitados de la campaña del filtro «Dados de baja» (0224). Si la primera lectura falló, Equipo igual se abre (solo este filtro los
 * usa): «Reintentar» los vuelve a pedir y, si llegan, reemplazan a los de la página. Una falla deja el aviso con su causa y el botón libre.
 */
export function useQuitadosDeLaCampania(datos: DatosEquipoPorCiudad, acciones: AccionesEquipo): QuitadosDeLaCampania {
  const [releidos, setReleidos] = useState<ColportorDeEquipo[] | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const ocupado = useRef(false);
  const releer = acciones.quitadosDeLaCampania;

  const reintentar = useCallback(async () => {
    if (ocupado.current || !releer) return;
    ocupado.current = true;
    setLeyendo(true);
    setFalla(null);
    try {
      const resultado = await releer();
      if (resultado.ok) setReleidos(resultado.quitados);
      else setFalla(resultado.causa === "sesion-vencida" ? MENSAJE_SESION_VENCIDA : resultado.causa === "sin-conexion" ? TEXTO_SIN_CONEXION : TEXTO_ERROR);
    } catch {
      setFalla(TEXTO_SIN_CONEXION);
    } finally {
      ocupado.current = false;
      setLeyendo(false);
    }
  }, [releer]);

  return {
    quitados: releidos ?? datos.quitados,
    noLeidos: datos.quitadosNoLeidos === true && releidos === null,
    leyendo,
    falla,
    reintentar: releer ? () => void reintentar() : undefined,
  };
}
