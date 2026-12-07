"use client";

import { useEffect, useId, useRef, useState } from "react";

import type { ClaveDeCifra } from "@/datos/reportes/preferencias";
import { cn } from "@/lib/utils";

import { columnasDeLoEditado, columnasParaEditar, moverColumna } from "./vista-propia";
import { definicionDe } from "./metricas";

/**
 * «✎ Editar columnas» (vista 32 · K · 06): la lista de las columnas de la tabla con una casilla y dos flechas por fila. Lo que se
 * marca y se mueve cambia la tabla de atrás al instante y se guarda para quien lo hace (no para la campaña ni la ciudad).
 * COLPORTOR va siempre primera y no figura. Se maneja con el teclado (Tab, Espacio, Enter); Esc la cierra.
 */
export function EditorDeColumnas({
  columnas,
  porCobrar,
  alCambiar,
  alRestablecer,
  alCerrar,
}: {
  /** Las columnas elegidas, o vacío si se ven las de todos. */
  columnas: readonly ClaveDeCifra[];
  porCobrar: boolean;
  /** Las columnas marcadas, en el orden de la lista. */
  alCambiar: (columnas: ClaveDeCifra[]) => void;
  /** Vuelve al orden y a las columnas de todos. */
  alRestablecer: () => void;
  alCerrar: () => void;
}) {
  const inicial = columnasParaEditar(columnas, porCobrar);
  const [orden, setOrden] = useState<ClaveDeCifra[]>(inicial.orden);
  const [marcadas, setMarcadas] = useState<ClaveDeCifra[]>(inicial.marcadas);
  // La fila que acaba de moverse queda marcada (K · 06): se ve adónde fue.
  const [movida, setMovida] = useState<ClaveDeCifra | null>(null);
  const idDelTitulo = useId();
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    raiz.current?.focus();
  }, []);

  const emitir = (nuevoOrden: ClaveDeCifra[], nuevasMarcadas: ClaveDeCifra[]) => {
    setOrden(nuevoOrden);
    setMarcadas(nuevasMarcadas);
    alCambiar(columnasDeLoEditado(nuevoOrden, nuevasMarcadas));
  };

  const alternar = (clave: ClaveDeCifra) => {
    // Siempre queda al menos una columna: sin ninguna la tabla no diría nada (y la base tomaría `[]` por las de todos).
    if (marcadas.includes(clave)) {
      if (marcadas.length > 1) emitir(orden, marcadas.filter((c) => c !== clave));
      return;
    }
    emitir(orden, [...marcadas, clave]);
  };

  const mover = (clave: ClaveDeCifra, sentido: -1 | 1) => {
    setMovida(clave);
    emitir(moverColumna(orden, clave, sentido), marcadas);
  };

  const restablecer = () => {
    const todas = columnasParaEditar([], porCobrar);
    setOrden(todas.orden);
    setMarcadas(todas.marcadas);
    setMovida(null);
    alRestablecer();
  };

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
      className="absolute top-[62px] right-5 z-30 flex w-[340px] max-w-[calc(100%-40px)] flex-col rounded-tarjeta border border-grafico-neutro bg-superficie shadow-[0_14px_34px_rgba(14,26,43,0.2)] focus-visible:outline-2 focus-visible:outline-acento"
    >
      <div className="flex flex-col gap-1 border-b border-borde px-4 pt-3.5 pb-2.5">
        <h3 id={idDelTitulo} className="font-serif text-[16px] font-semibold text-tinta">
          Columnas de la tabla
        </h3>
        <p className="text-chico text-tinta-suave">
          Marcá las que querés ver y ordenalas con las flechas. Se guarda para vos: otro coordinador de tu ciudad ve la tabla como la arme él.
          COLPORTOR va siempre primera.
        </p>
      </div>
      <ul className="m-0 max-h-[60vh] list-none overflow-auto p-0">
        {orden.map((clave, i) => {
          const nombre = definicionDe(clave).columna;
          const marcada = marcadas.includes(clave);
          const ultimaMarcada = marcada && marcadas.length === 1;
          return (
            <li
              key={clave}
              data-columna={clave}
              className={cn("flex min-h-10 items-center gap-2.5 border-b border-superficie-suave py-1 pr-2.5 pl-4", movida === clave && "bg-marca-clara/50")}
            >
              <label className="flex min-h-8 flex-1 cursor-pointer items-center gap-2.5 text-chico font-semibold">
                <input
                  type="checkbox"
                  checked={marcada}
                  // Sin `disabled`: el foco no se pierde; la última columna no se saca y se dice por qué.
                  aria-disabled={ultimaMarcada || undefined}
                  aria-describedby={ultimaMarcada ? `${idDelTitulo}-ultima` : undefined}
                  onChange={() => alternar(clave)}
                  className="size-5 accent-marca"
                />
                <span className={marcada ? "text-tinta" : "text-tinta-suave"}>{nombre}</span>
              </label>
              <button
                type="button"
                aria-label={`Subir ${nombre}`}
                // Sin `disabled`: la flecha de arriba de todo tiene el foco cuando una columna llega ahí y no se lo puede quitar.
                aria-disabled={i === 0 || undefined}
                onClick={() => {
                  if (i > 0) mover(clave, -1);
                }}
                className={cn(
                  "grid size-7 place-items-center rounded-control border border-grafico-neutro text-chico focus-visible:outline-2 focus-visible:outline-acento",
                  i === 0 ? "cursor-not-allowed text-grafico-neutro" : "text-marca",
                )}
              >
                ↑
              </button>
              <button
                type="button"
                aria-label={`Bajar ${nombre}`}
                aria-disabled={i === orden.length - 1 || undefined}
                onClick={() => {
                  if (i < orden.length - 1) mover(clave, 1);
                }}
                className={cn(
                  "grid size-7 place-items-center rounded-control border border-grafico-neutro text-chico focus-visible:outline-2 focus-visible:outline-acento",
                  i === orden.length - 1 ? "cursor-not-allowed text-grafico-neutro" : "text-marca",
                )}
              >
                ↓
              </button>
            </li>
          );
        })}
      </ul>
      <p id={`${idDelTitulo}-ultima`} className="sr-only">
        Es la única columna marcada: dejá al menos una columna a la vista.
      </p>
      <div className="flex items-center justify-between px-4 py-3">
        <button type="button" onClick={restablecer} className="text-chico font-semibold text-marca-media underline focus-visible:outline-2 focus-visible:outline-acento">
          Restablecer
        </button>
        <button
          type="button"
          onClick={alCerrar}
          className="inline-flex min-h-9 items-center rounded-control bg-marca px-[18px] text-cuerpo font-semibold text-superficie focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento"
        >
          Listo
        </button>
      </div>
    </div>
  );
}
