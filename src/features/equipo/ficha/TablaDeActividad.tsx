import Link from "next/link";

import { AccionNoDisponible } from "@/components/AccionNoDisponible";
import { pestanaVisible } from "@/config/flags";
import type {
  FilaDeFicha,
  PeriodoDeFicha,
} from "@/datos/equipo/ficha/contrato";
import { cn } from "@/lib/utils";

import {
  CABECERAS_DE_DIAS,
  CABECERAS_DE_SEMANAS,
  filasDeTabla,
} from "./modelo";

/**
 * «Últimas jornadas» (Esta semana) o «Por semana» (Campaña): lo que hizo cada día o cada semana. Solo cifras, sin nombres ni
 * teléfonos de clientes; lo demás está en Reportes y en Cuentas.
 */
export function TablaDeActividad({
  periodo,
  filas,
  diaDeBaja,
}: {
  periodo: PeriodoDeFicha;
  filas: readonly FilaDeFicha[];
  /** El día en que se dio de baja: su día o su semana lleva «hasta el 13/10». */
  diaDeBaja: string | null;
}) {
  const cabeceras =
    periodo === "campania" ? CABECERAS_DE_SEMANAS : CABECERAS_DE_DIAS;
  const titulo = periodo === "campania" ? "Por semana" : "Últimas jornadas";
  const lineas = filasDeTabla(filas, periodo, diaDeBaja);

  return (
    <section
      aria-labelledby="titulo-actividad-ficha"
      className="flex min-h-0 flex-col overflow-hidden rounded-tarjeta border border-borde bg-superficie"
    >
      <div className="flex items-baseline justify-between gap-2.5 px-4 pt-2.5 pb-2">
        <h3
          id="titulo-actividad-ficha"
          className="text-etiqueta font-semibold tracking-etiqueta text-tinta-suave uppercase"
        >
          {titulo}
        </h3>
        {pestanaVisible("reportes") ? (
          <Link
            href="/reportes"
            className="inline-flex min-h-6 items-center text-chico font-semibold text-marca-media focus-visible:ring-[3px] focus-visible:ring-acento/50 focus-visible:outline-none"
          >
            Ver todo en Reportes →
          </Link>
        ) : (
          <AccionNoDisponible className="text-chico font-semibold text-marca-media">
            Ver todo en Reportes →
          </AccionNoDisponible>
        )}
      </div>
      <div
        role="group"
        aria-label={titulo}
        tabIndex={0}
        className="min-h-0 flex-1 overflow-auto focus-visible:ring-[3px] focus-visible:ring-acento/50 focus-visible:outline-none"
      >
        {/* Con menos de 570 px el contenido se recortaba (a 1280 px sobraban 302): el recuadro se desplaza en vez de pisar las columnas. */}
        <table className="w-full min-w-[570px] table-fixed border-collapse">
          <caption className="sr-only">
            {titulo}: horas, casas, presentaciones, ventas y monto
          </caption>
          <thead>
            <tr className="border-y border-borde text-etiqueta font-semibold tracking-[0.06em] text-tinta-suave">
              {cabeceras.map((c, i) => (
                <th
                  key={c}
                  scope="col"
                  className={cn(
                    "sticky top-0 bg-superficie px-4 py-[7px] font-semibold",
                    i === 0 ? "w-[30%] text-left" : "text-right",
                  )}
                >
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lineas.map((l) => (
              <tr
                key={l.clave}
                className={cn(
                  "min-h-[42px] border-b border-borde-suave text-cuerpo",
                  l.enCurso && "bg-marca-clara/40",
                )}
              >
                <th
                  scope="row"
                  className="px-4 py-1.5 text-left align-middle font-semibold"
                >
                  <span className="block wrap-anywhere">{l.nombre}</span>
                  {l.nota && (
                    <span className="block font-mono text-[10.5px] font-normal text-tinta-suave">
                      {l.nota}
                    </span>
                  )}
                </th>
                {l.celdas.map((celda, i) => (
                  <td
                    key={cabeceras[i + 1]}
                    className={cn(
                      "px-4 py-1.5 text-right align-middle font-mono whitespace-nowrap",
                      celda === "—" && "text-tinta-tenue",
                    )}
                  >
                    {celda === "—" ? (
                      <>
                        <span aria-hidden>—</span>
                        <span className="sr-only">sin datos</span>
                      </>
                    ) : (
                      celda
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {lineas.length === 0 && (
          <p className="px-4 py-5 text-center text-chico text-tinta-suave">
            Todavía no hay jornadas para mostrar.
          </p>
        )}
      </div>
      <p className="border-t border-borde px-4 pt-2 pb-2.5 text-chico leading-[1.45] text-tinta-suave text-pretty">
        Solo cifras: sin nombres ni teléfonos de clientes. Deuda, depositado y
        por cobrar están en Cuentas.
      </p>
    </section>
  );
}
