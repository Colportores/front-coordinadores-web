"use client";

import { useMemo, useState } from "react";

import type { MapaDeFicha } from "@/datos/equipo/ficha/contrato";
import { diaYMes } from "@/lib/dias";
import {
  contarPorEstado,
  ESTADOS_VISUALES,
} from "@/features/equipo/zonas/casas/estados";
import { PuntoDeCasa } from "@/features/equipo/zonas/casas/PuntoDeCasa";
import { MapaZonas } from "@/features/equipo/zonas/MapaZonas";

const SIN_HACER = () => {};

/**
 * El mapa de la zona del colportor (vista 33 · F): la forma de su zona y cada casa con el símbolo de su estado, el mismo que en la
 * vista 24 y en el celular. Tocar una casa abre su tarjeta: dirección, estado y última visita, nunca el nombre ni el teléfono
 * del cliente (decisión de Cristian, 30/11, «33F · 01»). Abajo, la leyenda con cuántas casas hay de cada estado.
 */
export function MapaDeLaFicha({
  mapa,
  titulo,
  subtitulo,
  textoSinMapa = "Todavía no tiene zona asignada.",
}: {
  mapa: MapaDeFicha | null;
  titulo: string;
  subtitulo: string;
  /** Lo que se dice donde iría el mapa si no hay zona que dibujar. */
  textoSinMapa?: string;
}) {
  const [elegidaId, setElegidaId] = useState<string | null>(null);
  const casas = mapa?.casas;
  const cuenta = useMemo(() => contarPorEstado(casas ?? []), [casas]);
  const ciudad = mapa?.ciudad;
  const zonas = useMemo(() => (mapa ? [mapa.zona] : []), [mapa]);
  const total = casas?.length ?? 0;

  return (
    <section
      aria-labelledby="titulo-mapa-ficha"
      className="flex min-h-0 flex-col overflow-hidden rounded-tarjeta border border-borde bg-superficie"
    >
      <div className="flex items-baseline justify-between gap-2.5 px-3.5 pt-2.5 pb-2">
        <h3
          id="titulo-mapa-ficha"
          className="text-etiqueta font-semibold tracking-etiqueta text-tinta-suave uppercase"
        >
          {titulo}
        </h3>
        <span className="text-chico text-tinta-suave">{subtitulo}</span>
      </div>
      {mapa && (
        <p className="px-3.5 pb-1.5 text-chico text-tinta-2">
          {mapa.zona.nombre}
          {mapa.zonaDesde ? ` · desde el ${diaYMes(mapa.zonaDesde)}` : ""}
        </p>
      )}
      <div
        role="group"
        aria-label={`Mapa de la zona con ${total} ${total === 1 ? "casa marcada" : "casas marcadas"} por estado; el detalle está en la leyenda`}
        className="relative mx-3.5 min-h-[260px] flex-1 overflow-hidden rounded-control bg-superficie-mapa"
      >
        {ciudad && total > 0 ? (
          <MapaZonas
            ciudad={ciudad}
            zonas={zonas}
            zonaElegidaId={mapa.zona.id}
            dibujo={null}
            casas={{
              casas: casas ?? [],
              elegidaId: elegidaId,
              onElegir: setElegidaId,
              onAgrupadas: SIN_HACER,
              tarjeta: "ficha",
            }}
            onZonaClick={SIN_HACER}
            onMapaClick={() => setElegidaId(null)}
            onMapaMove={SIN_HACER}
            onRadio={SIN_HACER}
          />
        ) : (
          <div className="absolute inset-0 grid place-items-center p-4">
            <p
              role="status"
              className="rounded-tarjeta border border-borde bg-superficie px-3.5 py-2.5 text-cuerpo text-tinta-2"
            >
              {mapa
                ? "Esta zona todavía no tiene casas registradas."
                : textoSinMapa}
            </p>
          </div>
        )}
      </div>
      <ul
        aria-label="Casas por estado"
        className="flex flex-wrap gap-x-3.5 gap-y-1.5 px-3.5 pt-2 pb-2.5"
      >
        {ESTADOS_VISUALES.map((e) => (
          <li
            key={e.clave}
            className="inline-flex items-center gap-1.5 text-chico whitespace-nowrap text-tinta-2"
          >
            <PuntoDeCasa estado={e.clave} lado={14} />
            {e.nombre}
            <span className="font-mono font-medium text-tinta">
              {cuenta[e.clave]}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
