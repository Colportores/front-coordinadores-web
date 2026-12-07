import type { ReactNode } from "react";

import type { TipoDeGrafico } from "@/datos/reportes/preferencias";
import { cn } from "@/lib/utils";

import type { Tendencia } from "./calculo";
import { TendenciaDeCifra } from "./TendenciaDeCifra";

export interface BarraDeCifra {
  rotulo: string;
  /** Alto relativo (0 a 1) respecto de la barra más alta. */
  proporcion: number;
  /** Sin datos: no se dibuja barra. */
  sinDatos: boolean;
  /** Período en curso: la barra va rayada. */
  enCurso: boolean;
}

/** Alto de la barra más alta, en píxeles (el diseño usa 54 dentro de un área de 56). */
const ALTO_MAXIMO = 54;
const ALTO_MINIMO = 2;

/**
 * La línea de un gráfico: los períodos con datos unidos entre sí; un período sin datos corta la línea (no se inventa un valor) y el que
 * está en curso va punteado. Un período suelto se marca con un punto.
 */
function LineaDeCifra({ barras }: { barras: BarraDeCifra[] }) {
  const ancho = 100;
  const alto = ALTO_MAXIMO;
  const x = (i: number) => (barras.length === 1 ? ancho / 2 : (i / (barras.length - 1)) * ancho);
  const y = (b: BarraDeCifra) => alto - Math.round(b.proporcion * (alto - 4)) - 2;
  const tramos: { desde: number; hasta: number }[] = [];
  barras.forEach((b, i) => {
    if (b.sinDatos) return;
    const ultimo = tramos.at(-1);
    if (ultimo && ultimo.hasta === i - 1) ultimo.hasta = i;
    else tramos.push({ desde: i, hasta: i });
  });
  return (
    <svg viewBox={`0 0 ${ancho} ${alto}`} preserveAspectRatio="none" className="h-full w-full overflow-visible">
      {tramos.map(({ desde, hasta }) => {
        const puntos = barras.slice(desde, hasta + 1);
        if (puntos.length === 1) return <circle key={desde} cx={x(desde)} cy={y(puntos[0])} r={2.2} fill="var(--marca-media)" vectorEffect="non-scaling-stroke" />;
        const antesDelFinal = puntos.length > 1 && puntos.at(-1)?.enCurso ? puntos.slice(0, -1) : puntos;
        return (
          <g key={desde} fill="none" stroke="var(--marca-media)" strokeWidth={2.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke">
            <polyline points={antesDelFinal.map((b, k) => `${x(desde + k)},${y(b)}`).join(" ")} vectorEffect="non-scaling-stroke" />
            {antesDelFinal.length < puntos.length && (
              <polyline
                points={[desde + antesDelFinal.length - 1, desde + antesDelFinal.length].map((i) => `${x(i)},${y(barras[i])}`).join(" ")}
                strokeDasharray="3 3"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Una cifra del período con su tendencia y el gráfico de barras (vista 32): «HORAS 180 ▲ 10%», contra qué se
 * compara y el total de la campaña. Lo que está en curso se ve rayado.
 */
export function TarjetaDeCifra({
  etiqueta,
  valor,
  tendencia,
  nota,
  campania,
  barras,
  resumenDelGrafico,
  tipo = "barras",
  promedio = null,
  alturaDelPromedio = null,
  menu = null,
  editando = false,
}: {
  etiqueta: string;
  valor: string;
  tendencia: Tendencia | null;
  nota: string;
  campania: string;
  barras: BarraDeCifra[];
  /** El gráfico dicho con palabras, para el lector de pantalla. */
  resumenDelGrafico: string;
  /** `cifra`: solo el número, sin gráfico. */
  tipo?: TipoDeGrafico;
  /** «Promedio por colportor: 27,4», con «Mostrar promedio del grupo». */
  promedio?: string | null;
  /** En los porcentajes con el promedio del grupo: la altura (0 a 1) de la línea punteada del promedio. */
  alturaDelPromedio?: number | null;
  /** El botón «⋯» que abre el editor del gráfico. */
  menu?: ReactNode;
  /** Su editor está abierto: la tarjeta se marca. */
  editando?: boolean;
}) {
  return (
    <section aria-label={etiqueta} className={cn("flex min-w-0 flex-col gap-2 rounded-tarjeta border bg-superficie px-4 pt-[13px] pb-2.5", editando ? "border-marca-media" : "border-borde")}>
      <div className="flex flex-col gap-px">
        <div className="flex items-start justify-between gap-1.5">
          <h3 className="text-etiqueta font-semibold tracking-etiqueta wrap-anywhere text-tinta-suave">{etiqueta}</h3>
          {menu}
        </div>
        <p className="flex flex-wrap items-baseline gap-2">
          <span className="font-serif text-[26px] font-semibold text-marca">{valor}</span>
          <span className="font-mono text-nav font-medium whitespace-nowrap text-tinta">
            <TendenciaDeCifra tendencia={tendencia} />
          </span>
        </p>
        <p className="truncate text-mini text-tinta-suave" title={nota}>
          {nota}
        </p>
        {campania && <p className="font-mono text-[10.5px] text-tinta-2">{campania}</p>}
        {promedio && <p className="font-mono text-[10.5px] text-tinta-2">{promedio}</p>}
      </div>
      {/* El rango libre y el tipo «cifra» no dibujan períodos: sin barras, la tarjeta es solo la cifra. */}
      {barras.length > 0 && tipo !== "cifra" && (
      <div role="img" aria-label={resumenDelGrafico} className="flex flex-col gap-2">
        <div aria-hidden="true" className={cn("relative border-b border-grafico-neutro", tipo === "linea" ? "h-14" : "flex h-14 items-end gap-1")}>
          {alturaDelPromedio !== null && (
            <span
              data-promedio-del-grupo
              className="absolute right-0 left-0 border-t-2 border-dashed border-tinta"
              style={{ bottom: Math.round(alturaDelPromedio * ALTO_MAXIMO) }}
            />
          )}
          {tipo === "linea" && <LineaDeCifra barras={barras} />}
          {tipo === "barras" && barras.map((barra, i) => (
            <span
              key={i}
              className={cn("flex-1 rounded-t-sm", !barra.enCurso && "bg-marca-media")}
              style={{
                height: barra.sinDatos ? 0 : Math.max(ALTO_MINIMO, Math.round(barra.proporcion * ALTO_MAXIMO)),
                background: barra.enCurso
                  ? "repeating-linear-gradient(45deg, var(--marca-media) 0 3px, var(--superficie) 3px 5px)"
                  : undefined,
              }}
            />
          ))}
        </div>
        <div aria-hidden="true" className="flex gap-1">
          {barras.map((barra, i) => (
            <span key={i} className="flex-1 overflow-hidden text-center font-mono text-[9px] whitespace-nowrap text-tinta-suave">
              {barra.rotulo}
            </span>
          ))}
        </div>
      </div>
      )}
    </section>
  );
}
