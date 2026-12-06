"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { GuardarPreferencias } from "@/datos/reportes/contrato";
import { SIN_PREFERENCIAS, type PreferenciasDeReporte } from "@/datos/reportes/preferencias";

/** Qué pasó con el último guardado, para decírselo a la persona. */
export type EstadoDelGuardado =
  | { tipo: "nada" }
  | { tipo: "guardando" }
  /** Guardado: el aviso se queda hasta que la persona lo cierra o cambia otra cosa. */
  | { tipo: "guardado" }
  /** No se pudo guardar: lo elegido se ve igual en esta pestaña y se puede reintentar. */
  | { tipo: "error"; causa: "sin-conexion" | "rechazado"; mensaje?: string };

export interface VistaPropia {
  /** Lo que se ve ahora: lo guardado más lo que se cambió, haya podido guardarse o no. */
  preferencias: PreferenciasDeReporte;
  guardado: EstadoDelGuardado;
  /** Cambia lo que se ve de inmediato y lo guarda en el servidor. */
  cambiar: (nuevas: PreferenciasDeReporte) => void;
  restablecer: () => void;
  reintentar: () => void;
  cerrarAviso: () => void;
}

/**
 * «Cómo veo Reportes» de un coordinador (vista 32 · K · 06 a 10): lo elegido se ve al instante y se guarda en segundo plano.
 *
 * Los guardados van de a uno: si la persona cambia otra cosa antes de que termine el anterior, se guarda después **lo último**
 * que eligió (las listas se guardan enteras, así que un guardado viejo nunca pisa a uno más nuevo y ninguno se pierde). Si falla,
 * lo elegido se queda en pantalla («Lo ves así hasta que cierres el panel») y se puede reintentar; el estado de «guardando»
 * se apaga siempre, salga bien o mal. Si la persona sale de la vista, no se actualiza nada después.
 */
export function useVistaPropia(inicial: PreferenciasDeReporte, guardar: GuardarPreferencias): VistaPropia {
  const [preferencias, setPreferencias] = useState<PreferenciasDeReporte>(inicial);
  const [guardado, setGuardado] = useState<EstadoDelGuardado>({ tipo: "nada" });
  const actual = useRef(preferencias);
  const enVuelo = useRef(false);
  const pendiente = useRef<PreferenciasDeReporte | null>(null);
  const montado = useRef(true);
  const guardarRef = useRef(guardar);

  useEffect(() => {
    guardarRef.current = guardar;
  }, [guardar]);
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  const guardarAhora = useCallback(async (que: PreferenciasDeReporte) => {
    if (enVuelo.current) {
      pendiente.current = que;
      return;
    }
    enVuelo.current = true;
    if (montado.current) setGuardado({ tipo: "guardando" });
    let resultado: EstadoDelGuardado = { tipo: "guardando" };
    // Hay algo más nuevo mientras se guarda: se guarda eso después; el aviso es el del último guardado.
    for (let siguiente: PreferenciasDeReporte | null = que; siguiente; siguiente = pendiente.current) {
      pendiente.current = null;
      try {
        const respuesta = await guardarRef.current(siguiente);
        resultado = respuesta.ok
          ? { tipo: "guardado" }
          : { tipo: "error", causa: respuesta.causa, ...(respuesta.mensaje ? { mensaje: respuesta.mensaje } : {}) };
      } catch {
        // El pedido ni llegó al servidor del panel: es la conexión.
        resultado = { tipo: "error", causa: "sin-conexion" };
      }
    }
    enVuelo.current = false;
    if (montado.current) setGuardado(resultado);
  }, []);

  const cambiar = useCallback(
    (nuevas: PreferenciasDeReporte) => {
      actual.current = nuevas;
      setPreferencias(nuevas);
      void guardarAhora(nuevas);
    },
    [guardarAhora],
  );

  return {
    preferencias,
    guardado,
    cambiar,
    restablecer: () => cambiar(SIN_PREFERENCIAS),
    reintentar: () => void guardarAhora(actual.current),
    cerrarAviso: () => setGuardado((g) => (g.tipo === "guardado" ? { tipo: "nada" } : g)),
  };
}
