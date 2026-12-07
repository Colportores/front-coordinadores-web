"use client";

import { useMemo } from "react";

import type { DatosEquipoPorCiudad, FuenteDatosEquipo } from "@/datos/equipo";
import type { FuenteDatosFicha } from "@/datos/equipo/ficha/contrato";

import type { AccionesEquipo } from "./acciones";
import { EquipoVista } from "./EquipoVista";

/**
 * Siempre la fuente SIMULADA, no el selector `fuenteEquipo` (`@/datos/equipo`): el sitio de prueba no puede hablar con
 * otra fuente el día que `index.ts` apunte a la real. Se carga con `import()` para que sus datos de ejemplo vayan en un
 * chunk aparte, que el navegador baja solo cuando se abren las jornadas o se registra un acompañamiento.
 */
let simulada: Promise<FuenteDatosEquipo> | undefined;
let fichaSimulada: Promise<FuenteDatosFicha> | undefined;
function simuladaDeLaFicha(): Promise<FuenteDatosFicha> {
  fichaSimulada ??= import("@/datos/equipo/ficha/simulado").then((m) => m.fuenteFichaSimulada);
  return fichaSimulada;
}
function fuenteSimulada(): Promise<FuenteDatosEquipo> {
  simulada ??= import("@/datos/equipo/simulado").then((m) => m.fuenteEquipoSimulada);
  return simulada;
}

/**
 * La vista 33 para el sitio de prueba (GitHub Pages, export estático): sin servidor no hay server actions, así que las
 * jornadas, el registro, las becas y «Quitar de la campaña» le hablan a la fuente simulada desde el navegador. El estado vive en la pestaña: al recargar
 * vuelve a los datos de ejemplo.
 */
export function EquipoVistaLocal({ datos }: { datos: DatosEquipoPorCiudad }) {
  const acciones = useMemo<AccionesEquipo>(
    () => ({
      acompanantesDelPanel: async () => (await fuenteSimulada()).acompanantesDelPanel(datos.campaniaId),
      jornadasParaAcompanar: async (colportorId) => (await fuenteSimulada()).jornadasParaAcompanar(datos.campaniaId, colportorId),
      registrarAcompanamiento: async (jornadaId, datosDelRegistro) =>
        (await fuenteSimulada()).registrarAcompanamiento(datos.campaniaId, jornadaId, datosDelRegistro),
      elegirCarrera: async (colportorId, carreraId) => (await fuenteSimulada()).elegirCarrera(datos.campaniaId, colportorId, carreraId),
      asignarTipoDeBeca: async (colportorId, tipo) => (await fuenteSimulada()).asignarTipoDeBeca(datos.campaniaId, colportorId, tipo),
      quitarDeCampania: async (colportorId) => {
        const fuente = await fuenteSimulada();
        if (!fuente.quitarDeCampania) return { ok: false, mensaje: "Todavía no se puede quitar a alguien de la campaña desde el panel." };
        return fuente.quitarDeCampania(datos.campaniaId, colportorId);
      },
      quitadosDeLaCampania: async () => {
        const fuente = await fuenteSimulada();
        return fuente.quitadosDeLaCampania ? fuente.quitadosDeLaCampania(datos.campaniaId) : { ok: false, causa: "error" };
      },
      obtenerFicha: async (colportor) => ({ ok: true, ficha: await (await simuladaDeLaFicha()).obtenerFicha(colportor) }),
    }),
    [datos.campaniaId],
  );
  return <EquipoVista datos={datos} acciones={acciones} />;
}
