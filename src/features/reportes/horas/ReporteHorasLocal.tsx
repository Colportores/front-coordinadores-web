"use client";

import { useEffect, useState } from "react";

import type { DatosHoras, GuardarPreferencias } from "@/datos/reportes/contrato";
import { errorDePreferencias, SIN_PREFERENCIAS, type PreferenciasDeReporte } from "@/datos/reportes/preferencias";

import { ReporteHoras } from "./ReporteHoras";

const CLAVE_DE_LA_VISTA = "reportes.vista-propia";

/** Lo que este navegador guardó de cómo ve Reportes la persona; lo de todos si no hay nada o no sirve. */
function leerDelNavegador(): PreferenciasDeReporte {
  try {
    const texto = window.localStorage.getItem(CLAVE_DE_LA_VISTA);
    const guardado: unknown = texto ? JSON.parse(texto) : null;
    if (typeof guardado === "object" && guardado !== null) {
      const { columnas, graficos, mostrarPromedio } = guardado as Record<string, unknown>;
      // Lo guardado antes de «ninguno» y del promedio no traía `mostrarPromedio`, y su `[]` quería decir «los gráficos de todos».
      if (mostrarPromedio === undefined) {
        if (errorDePreferencias(columnas, graficos, false) === null) {
          return { columnas, graficos: Array.isArray(graficos) && graficos.length === 0 ? null : graficos, mostrarPromedio: false } as PreferenciasDeReporte;
        }
      } else if (errorDePreferencias(columnas, graficos, mostrarPromedio) === null) {
        return guardado as PreferenciasDeReporte;
      }
    }
  } catch {
    // Sin almacenamiento o con algo que no se entiende: se ve lo de todos.
  }
  return SIN_PREFERENCIAS;
}

/** Sin servidor, «guardar» es este navegador: la elección se recuerda acá y no viaja a ningún lado. */
const guardarEnElNavegador: GuardarPreferencias = async (preferencias) => {
  try {
    window.localStorage.setItem(CLAVE_DE_LA_VISTA, JSON.stringify(preferencias));
    return { ok: true, preferencias };
  } catch {
    return { ok: false, causa: "rechazado", mensaje: "Este navegador no deja guardar la elección (¿modo privado?)." };
  }
};

/**
 * La vista 32 para el sitio de prueba (GitHub Pages, export estático): sin servidor no hay server actions, así que el
 * «Informe PDF» no se puede armar y la vista usa su aviso por defecto (`informeNoDisponible`). Lo demás es lo mismo: los
 * datos son los simulados y todo se calcula en el navegador. Cómo ve Reportes la persona (columnas, gráficos y promedio del grupo) se guarda en
 * este navegador, en vez de en Supabase.
 */
export function ReporteHorasLocal({ datos }: { datos: DatosHoras }) {
  // El servidor (el export estático) no tiene el navegador: la elección se lee al montar y la vista se arma con ella.
  const [guardada, setGuardada] = useState<PreferenciasDeReporte | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- se lee de localStorage, que el servidor no tiene
    setGuardada(leerDelNavegador());
  }, []);
  return <ReporteHoras key={guardada ? "leida" : "sin-leer"} datos={datos} preferencias={guardada ?? SIN_PREFERENCIAS} guardarPreferencias={guardarEnElNavegador} />;
}
