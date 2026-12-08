import { AvisoDeBaja } from "@/components/AvisoDeBaja";
import type { BajaDeCuenta } from "@/datos/supabase/baja-de-cuenta";
import { cn } from "@/lib/utils";

import type { ColumnaDeReporte, Tendencia } from "./calculo";
import { TendenciaDeCifra } from "./TendenciaDeCifra";

/** Una cifra de la tabla con su tendencia al lado. */
export interface CeldaDeTabla {
  clave: ColumnaDeReporte;
  /** La cifra ya formateada; «—» si no hay datos. */
  valor: string;
  /** La cifra sin formato (para exportar); `null` si no hay datos. */
  crudo: number | null;
  sinDatos: boolean;
  tendencia: Tendencia | null;
}

/** La fila «PROMEDIO» del grupo (vista 32 · K · 02): una cifra por columna, sin tendencia. */
export interface PromedioDeTabla {
  /** «por colportor · 10». */
  nota: string;
  celdas: { clave: ColumnaDeReporte; valor: string }[];
}

export type FilaDeTabla =
  | { tipo: "grupo"; clave: string; nombre: string; detalle: string }
  | {
      tipo: "fila";
      clave: string;
      nombre: string;
      /** Segunda línea: «en curso», «sin datos desde el 17/10». */
      nota: string | null;
      /** La cuenta de la persona de la fila se dio de baja (HU-AUTH-013): se avisa bajo el nombre. No se exporta. */
      baja?: BajaDeCuenta | null;
      enCurso: boolean;
      /** Una por columna, en el mismo orden. */
      celdas: CeldaDeTabla[];
    };

/**
 * Anchos mínimos, en píxeles. La tendencia va debajo de la cifra (diseño 32 · K · 01), así que cada columna es angosta; cada una
 * tiene el ancho de su palabra más larga del encabezado (un encabezado no se corta a mitad de palabra, #207) y de sus cifras más
 * largas (el monto). Con la lista de ciudades abierta, a 1440 px el panel mide unos 1074: las diez cifras entran sin desplazar; en
 * pantallas más angostas la tabla se desplaza hacia el costado con la columna del colportor o del período fija.
 */
const ANCHO_DE_LA_PRIMERA_COLUMNA = 160;
const ANCHO_MINIMO_DE_CIFRA = 80;
/** Lo que ocupa una letra mayúscula del encabezado (10 px, con su espaciado) y el aire a los lados de la columna. */
const ANCHO_DE_LETRA_DEL_ENCABEZADO = 7.4;
const AIRE_DE_LA_COLUMNA = 14;
/** «$U 3.633.950» en la letra de las cifras. */
const ANCHO_DEL_MONTO = 106;

function anchoDeColumna({ clave, encabezado }: { clave: ColumnaDeReporte; encabezado: string }): number {
  const palabraMasLarga = Math.max(...encabezado.split(" ").map((palabra) => palabra.length));
  const delEncabezado = Math.ceil(palabraMasLarga * ANCHO_DE_LETRA_DEL_ENCABEZADO) + AIRE_DE_LA_COLUMNA;
  return Math.max(ANCHO_MINIMO_DE_CIFRA, delEncabezado, clave === "monto" ? ANCHO_DEL_MONTO : 0);
}
/** Alto mínimo del cuerpo de la tabla: el encabezado y cinco filas. Con las tarjetas arriba, el panel desplaza antes de comerle lugar. */
const ALTO_MINIMO_DE_LA_TABLA = "min-h-[250px]";
/** La columna del colportor o del período queda fija al desplazar hacia el costado. */
const PRIMERA_COLUMNA_FIJA = "sticky left-0";
/** Las cifras con las que la flecha va en verde (alza) o rojo (baja); las demás columnas la dejan sin color. */
const COLUMNAS_CON_COLOR: ReadonlySet<ColumnaDeReporte> = new Set(["horas", "visitas", "casas", "presentaciones", "ventas", "bonificables", "monto"]);
/** El lugar de la tendencia, debajo de la cifra: reserva su línea aunque no haya tendencia, así las filas no cambian de alto. */
const CLASE_DE_TENDENCIA = "min-h-3.5 text-right font-mono text-[10.5px] text-tinta-2";

/**
 * La tabla del reporte: una fila por colportor (agrupados por ciudad si el ámbito tiene varias) o, con un colportor
 * elegido, una fila por período. Cada cifra trae su tendencia al lado.
 */
export function TablaDeReporte({
  descripcion,
  primeraColumna,
  columnas,
  filas,
  promedio = null,
  pie = null,
  mensajeVacio,
}: {
  /** Nombre accesible de la tabla. */
  descripcion: string;
  primeraColumna: string;
  columnas: { clave: ColumnaDeReporte; encabezado: string }[];
  filas: FilaDeTabla[];
  /** «Mostrar promedio del grupo»: una fila más, arriba de todo, con su propia etiqueta y su borde (no depende del color). */
  promedio?: PromedioDeTabla | null;
  /** Lo que explica las cifras («—» no es un cero…), debajo de la tabla. */
  pie?: string | null;
  mensajeVacio: string;
}) {
  const anchos = columnas.map(anchoDeColumna);
  return (
    <div className={cn("flex min-h-0 flex-1 flex-col overflow-hidden rounded-tarjeta border border-borde bg-superficie", ALTO_MINIMO_DE_LA_TABLA)}>
      {/* Con el desplazamiento horizontal el área tiene que poder alcanzarse con el teclado y decir qué es. */}
      <div
        tabIndex={0} // NOSONAR S6845: región con desplazamiento; sin tabIndex el teclado no la alcanza (WCAG 2.1.1)
        role="region"
        aria-label={descripcion}
        className="min-h-0 flex-1 overflow-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-acento"
      >
        <table
          aria-label={descripcion}
          className="w-full table-fixed border-collapse"
          style={{ minWidth: ANCHO_DE_LA_PRIMERA_COLUMNA + anchos.reduce((suma, ancho) => suma + ancho, 0) }}
        >
          <colgroup>
            <col style={{ width: ANCHO_DE_LA_PRIMERA_COLUMNA }} />
            {columnas.map((columna, i) => (
              <col key={columna.clave} style={{ width: anchos[i] }} />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-10 bg-superficie-suave">
            <tr className="border-b border-borde text-etiqueta font-semibold tracking-[0.06em] text-tinta-2">
              <th scope="col" className={cn(PRIMERA_COLUMNA_FIJA, "z-20 bg-superficie-suave px-[18px] py-[9px] text-left font-semibold")}>
                {primeraColumna}
              </th>
              {columnas.map((columna) => (
                <th key={columna.clave} scope="col" className="border-l border-borde-suave px-1.5 py-[9px] text-right font-semibold">
                  {/* Un encabezado no se corta a mitad de palabra (#207): la columna tiene ancho para la más larga; los de varias palabras se parten en el espacio. */}
                  <span>{columna.encabezado}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.length === 0 && (
              <tr>
                <td colSpan={columnas.length + 1} className="px-[18px] py-6 text-nav text-tinta-suave">
                  {mensajeVacio}
                </td>
              </tr>
            )}
            {promedio && (
              <tr data-fila="promedio" className="border-b-2 border-grafico-neutro bg-superficie-suave text-cuerpo">
                <th scope="row" className={cn(PRIMERA_COLUMNA_FIJA, "z-10 min-w-0 bg-superficie-suave px-[18px] py-1.5 text-left font-normal")}>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-semibold text-tinta">
                      <span className="mr-2 text-etiqueta tracking-etiqueta text-marca-media">PROMEDIO</span>
                      del grupo
                    </span>
                    <span className="truncate font-mono text-[10.5px] text-tinta-suave">{promedio.nota}</span>
                  </span>
                </th>
                {promedio.celdas.map((celda) => (
                  <td key={celda.clave} className="border-l border-borde-suave px-1.5 py-1.5">
                    <span className="flex flex-col items-end whitespace-nowrap">
                      <span className="font-mono font-semibold text-tinta">{celda.valor}</span>
                      <span aria-hidden="true" className={CLASE_DE_TENDENCIA} />
                    </span>
                  </td>
                ))}
              </tr>
            )}
            {filas.map((fila) =>
              fila.tipo === "grupo" ? (
                <tr key={fila.clave} className="border-b border-borde bg-superficie-suave">
                  <th scope="rowgroup" colSpan={columnas.length + 1} className="px-[18px] py-[7px] text-left">
                    <span className="mr-2.5 text-chico font-bold text-marca">{fila.nombre}</span>
                    <span className="text-mini font-normal text-tinta-suave">{fila.detalle}</span>
                  </th>
                </tr>
              ) : (
                <tr
                  key={fila.clave}
                  className={cn("min-h-10 border-b border-borde-suave text-cuerpo hover:bg-marca-clara/40", fila.enCurso && "bg-marca-clara/40")}
                >
                  <th scope="row" className={cn(PRIMERA_COLUMNA_FIJA, "z-10 min-w-0 bg-superficie px-[18px] py-1.5 text-left font-normal")}>
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-semibold text-tinta" title={fila.nombre}>
                        {fila.nombre}
                      </span>
                      {fila.nota && <span className="truncate font-mono text-[10.5px] text-tinta-suave">{fila.nota}</span>}
                      {fila.baja && <AvisoDeBaja nombre={fila.nombre} baja={fila.baja} className="mt-0.5" />}
                    </span>
                  </th>
                  {fila.celdas.map((celda) => (
                    <td key={celda.clave} className="border-l border-borde-suave px-1.5 py-1.5">
                      <span className="flex flex-col items-end whitespace-nowrap">
                        <span className={cn("font-mono", celda.sinDatos ? "text-tinta-suave" : "text-tinta")}>
                          {celda.valor}
                          {celda.sinDatos && <span className="sr-only"> sin datos</span>}
                        </span>
                        <span className={CLASE_DE_TENDENCIA}>
                          <TendenciaDeCifra tendencia={celda.tendencia} conColor={COLUMNAS_CON_COLOR.has(celda.clave)} />
                        </span>
                      </span>
                    </td>
                  ))}
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
      {pie && <p className="border-t border-borde px-4 pt-2 pb-2.5 text-[11.5px] text-tinta-suave">{pie}</p>}
    </div>
  );
}
