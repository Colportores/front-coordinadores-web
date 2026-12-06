"use client";

import { useEffect, useId, useRef } from "react";

import {
  PERIODOS_DE_GRAFICO,
  type ClaveDeCifra,
  type GraficoElegido,
  type PeriodoDeGrafico,
  type TipoDeGrafico,
} from "@/datos/reportes/preferencias";
import { cn } from "@/lib/utils";

import { cifrasVisibles } from "./metricas";

const TIPOS: { valor: TipoDeGrafico; etiqueta: string }[] = [
  { valor: "barras", etiqueta: "Barras" },
  { valor: "linea", etiqueta: "Línea" },
];

const PERIODOS: Record<PeriodoDeGrafico, string> = {
  ultimas_8: "Últimas 8",
  ultimas_12: "Últimas 12",
  toda_la_campania: "Toda la campaña",
};

function Segmentos<T extends string>({
  etiqueta,
  opciones,
  valor,
  alElegir,
}: {
  etiqueta: string;
  opciones: { valor: T; etiqueta: string }[];
  valor: T;
  alElegir: (valor: T) => void;
}) {
  return (
    <div className="flex flex-col gap-[5px]">
      <span className="text-etiqueta font-semibold tracking-etiqueta text-tinta-suave">{etiqueta}</span>
      <div role="group" aria-label={etiqueta} className="flex overflow-hidden rounded-control border border-grafico-neutro">
        {opciones.map((o) => (
          <button
            key={o.valor}
            type="button"
            aria-pressed={o.valor === valor}
            onClick={() => alElegir(o.valor)}
            className={cn(
              "inline-flex min-h-[34px] flex-1 items-center justify-center border-r border-borde px-2 text-chico font-semibold last:border-r-0 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-acento",
              o.valor === valor ? "bg-marca text-superficie" : "bg-superficie text-tinta-2 hover:bg-marca-clara",
            )}
          >
            {o.etiqueta}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * «Editar gráfico» (vista 32 · K · 07): la cifra (cualquiera de las columnas), si es de barras o de línea y cuántos períodos
 * muestra. «Días», «Semanas» o «Meses» sigue mandando la unidad. Cada cambio se ve en el gráfico y se guarda para quien lo hace.
 * «Quitar gráfico» deja el lugar con «+ Sumar un gráfico». Esc lo cierra.
 */
export function EditorDeGrafico({
  grafico,
  porCobrar,
  sePuedeQuitar,
  alCambiar,
  alSumar,
  anclaje = "derecha",
  alQuitar,
  alCerrar,
}: {
  grafico: GraficoElegido;
  porCobrar: boolean;
  /** El último gráfico no se quita: la base toma una lista vacía por «los gráficos de todos». */
  sePuedeQuitar: boolean;
  alCambiar: (cambio: Partial<GraficoElegido>) => void;
  /** De qué borde de la tarjeta cuelga: el de la primera tarjeta de la fila va por la izquierda (si no, se corta contra el borde del panel). */
  anclaje?: "izquierda" | "derecha";
  /** Suma otro gráfico: solo cuando «+ Sumar un gráfico» no cabe en la fila de los gráficos. */
  alSumar?: () => void;
  alQuitar: () => void;
  alCerrar: () => void;
}) {
  const idDelTitulo = useId();
  const idDeLaCifra = useId();
  const idDelAvisoDeQuitar = useId();
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    raiz.current?.focus();
  }, []);

  return (
    <div
      ref={raiz}
      role="dialog"
      aria-labelledby={idDelTitulo}
      tabIndex={-1}
      onKeyDown={(evento) => {
        if (evento.key === "Escape") {
          evento.stopPropagation();
          alCerrar();
        }
      }}
      className={cn("absolute top-8 z-30 flex w-[330px] max-w-[90vw] flex-col gap-3 rounded-tarjeta border border-grafico-neutro bg-superficie px-4 py-3.5 shadow-[0_14px_34px_rgba(14,26,43,0.2)] focus-visible:outline-2 focus-visible:outline-acento", anclaje === "izquierda" ? "left-0" : "right-0")}
    >
      <div className="flex flex-col gap-[3px]">
        <h3 id={idDelTitulo} className="font-serif text-[16px] font-semibold text-tinta">
          Editar gráfico
        </h3>
        <p className="text-chico text-tinta-suave">Se guarda para vos.</p>
      </div>
      <div className="flex flex-col gap-[5px]">
        <label htmlFor={idDeLaCifra} className="text-etiqueta font-semibold tracking-etiqueta text-tinta-suave">
          CIFRA
        </label>
        <select
          id={idDeLaCifra}
          value={grafico.cifra}
          onChange={(evento) => alCambiar({ cifra: evento.target.value as ClaveDeCifra })}
          className="min-h-[38px] rounded-control border-[1.5px] border-marca-media bg-superficie px-3 text-cuerpo font-semibold text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento"
        >
          {cifrasVisibles(porCobrar)
            .filter((c) => c.tarjeta)
            .map((c) => (
              <option key={c.clave} value={c.clave}>
                {c.columna}
              </option>
            ))}
        </select>
      </div>
      <Segmentos etiqueta="TIPO" opciones={TIPOS} valor={grafico.tipo === "linea" ? "linea" : "barras"} alElegir={(tipo) => alCambiar({ tipo })} />
      <Segmentos
        etiqueta="PERÍODO"
        opciones={PERIODOS_DE_GRAFICO.map((valor) => ({ valor, etiqueta: PERIODOS[valor] }))}
        valor={grafico.periodo}
        alElegir={(periodo) => alCambiar({ periodo })}
      />
      {alSumar && (
        <button
          type="button"
          onClick={alSumar}
          className="w-fit text-chico font-semibold text-marca-media underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento"
        >
          + Sumar un gráfico
        </button>
      )}
      <div className="flex items-center justify-between pt-0.5">
        <button
          type="button"
          aria-disabled={!sePuedeQuitar || undefined}
          aria-describedby={sePuedeQuitar ? undefined : idDelAvisoDeQuitar}
          onClick={() => {
            if (sePuedeQuitar) alQuitar();
          }}
          className={cn(
            "text-cuerpo font-semibold text-peligro focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento",
            !sePuedeQuitar && "cursor-not-allowed opacity-60",
          )}
        >
          Quitar gráfico
        </button>
        <button
          type="button"
          onClick={alCerrar}
          className="inline-flex min-h-9 items-center rounded-control bg-marca px-[18px] text-cuerpo font-semibold text-superficie focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento"
        >
          Listo
        </button>
      </div>
      {!sePuedeQuitar && (
        <p id={idDelAvisoDeQuitar} className="text-mini text-tinta-suave">
          Es el único gráfico: dejá al menos uno a la vista. Cambialo por otro en vez de quitarlo.
        </p>
      )}
    </div>
  );
}
