"use client";

import { useId, useMemo, useState } from "react";

import { MAXIMO_DE_LA_NOTA_DEL_PEDIDO, type CiudadDePedidos, type ParaCargarPedido } from "@/datos/stock/pedidos";
import { cn } from "@/lib/utils";

import {
  acotarUnidades,
  cuentaDelFormulario,
  faltaDelFormulario,
  money,
  textoDeNotaMuyLarga,
  type Formulario,
} from "./modelo";

const BOTON =
  "inline-flex min-h-9 cursor-pointer items-center justify-center rounded-control border px-3.5 text-chico font-semibold whitespace-nowrap focus-visible:ring-[3px] focus-visible:ring-acento/50 focus-visible:outline-none aria-disabled:cursor-not-allowed aria-disabled:opacity-60";

/** El pie con los botones queda a la vista aunque el formulario sea más alto que el panel (se desplaza lo de arriba, no los botones). */
export const PIE_FIJO = "sticky bottom-0 z-10 -mx-[18px] -mb-4 border-t border-borde bg-superficie px-[18px] py-3";

const BOTON_DE_CANTIDAD =
  "grid size-8 flex-none cursor-pointer place-items-center text-[15px] font-semibold text-marca focus-visible:ring-[3px] focus-visible:ring-acento/50 focus-visible:outline-none aria-disabled:cursor-not-allowed aria-disabled:text-grafico-neutro";

type Categoria = "TODOS" | "LIBRO" | "REVISTA";

const CATEGORIAS: ReadonlyArray<{ id: Categoria; rotulo: string }> = [
  { id: "TODOS", rotulo: "Todos" },
  { id: "LIBRO", rotulo: "Libros" },
  { id: "REVISTA", rotulo: "Revistas" },
];

const sinTildes = (texto: string) => texto.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");

const primerNombre = (nombre: string) => nombre.trim().split(/\s+/)[0] ?? nombre;

/**
 * «Nuevo pedido a nombre de un colportor» (vista 35, grupo B; HU-STK-001): para cuando el colportor se lo pide al coordinador de
 * palabra. Se elige el colportor entre los de la campaña, se suma cada producto con su cantidad (el costo es el de la casa
 * editora y no se edita) y se ve cómo queda su deuda. «Autorizar» lo autoriza en el mismo paso, porque lo carga el coordinador;
 * «Guardar borrador» lo deja en «Borradores», que solo ve quien lo cargó. Lo escrito no se pierde si falta algo o si falla el
 * guardado; el aviso de arriba dice qué falta y cada campo lo repite.
 */
export function FormularioDePedido({
  para,
  ciudades,
  limite,
  formulario,
  intento,
  guardando,
  alCambiar,
  alAutorizar,
  alGuardarBorrador,
  alCerrar,
}: {
  para: ParaCargarPedido;
  ciudades: CiudadDePedidos[];
  /** El límite de deuda de la campaña, para el aviso; `null` si no hay (o no se pudo leer). */
  limite: number | null;
  formulario: Formulario;
  /** Ya se tocó «Autorizar» o «Guardar borrador»: lo que falta se muestra marcado. */
  intento: boolean;
  /** Se está guardando el borrador: los dos botones esperan a la respuesta (el doble toque no guarda dos veces). */
  guardando: boolean;
  alCambiar: (siguiente: Formulario) => void;
  alAutorizar: () => void;
  alGuardarBorrador: () => void;
  alCerrar: () => void;
}) {
  const id = useId();
  const [busqueda, setBusqueda] = useState("");
  const [categoria, setCategoria] = useState<Categoria>("TODOS");

  const cuenta = useMemo(() => cuentaDelFormulario(formulario, para, limite), [formulario, para, limite]);
  const falta = useMemo(() => faltaDelFormulario(formulario, para), [formulario, para]);
  const notaLarga = textoDeNotaMuyLarga(formulario.nota);
  const nombreDeCiudad = (ciudadId: string | null) => ciudades.find((c) => c.id === ciudadId)?.nombre ?? "Sin ciudad";

  const productos = useMemo(() => {
    const q = sinTildes(busqueda.trim());
    return para.productos.filter((p) => (categoria === "TODOS" || p.categoria === categoria) && (q === "" || sinTildes(p.nombre).includes(q)));
  }, [para.productos, busqueda, categoria]);

  const colportoresOrdenados = useMemo(
    () => [...para.colportores].sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" })),
    [para.colportores],
  );

  const poner = (productoId: string, unidades: number) =>
    alCambiar({ ...formulario, cantidades: { ...formulario.cantidades, [productoId]: acotarUnidades(unidades) } });

  const marcaColportor = intento && falta.colportor;
  const marcaProductos = intento && falta.productos;
  const primero = cuenta.colportor ? primerNombre(cuenta.colportor.nombre) : null;

  return (
    <section aria-label="Nuevo pedido a nombre de un colportor" className="flex min-w-0 flex-col gap-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-[3px]">
          <h3 tabIndex={-1} data-foco="formulario" className="font-serif text-[18px] font-semibold wrap-anywhere text-tinta focus-visible:outline-none">
            Nuevo pedido a nombre de un colportor
          </h3>
          <p className="text-chico text-tinta-suave">
            {formulario.borradorId === null ? "Para cuando te lo pide de palabra." : "Estás editando un borrador: sigue sin sumar deuda hasta que lo autorices."}
          </p>
        </div>
        <button
          type="button"
          data-foco="cerrar-formulario"
          aria-label="Cerrar sin guardar"
          title="Cerrar sin guardar"
          onClick={alCerrar}
          className="grid size-8 flex-none cursor-pointer place-items-center rounded-control border border-borde text-tinta-2 focus-visible:ring-[3px] focus-visible:ring-acento/50 focus-visible:outline-none"
        >
          <span aria-hidden="true">✕</span>
        </button>
      </div>

      {intento && falta.texto && (
        <p role="alert" className="flex items-start gap-2.5 rounded-control bg-peligro-fondo px-3 py-2.5 text-chico text-peligro">
          <span aria-hidden="true" className="font-bold">
            !
          </span>
          <span className="leading-snug text-pretty">{falta.texto}</span>
        </p>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor={`${id}-colportor`} className="text-[11.5px] font-semibold text-tinta-2">
            Colportor
          </label>
          <select
            id={`${id}-colportor`}
            data-foco="colportor"
            value={formulario.colportorId}
            aria-invalid={marcaColportor ? true : undefined}
            aria-describedby={marcaColportor ? `${id}-colportor-error` : undefined}
            disabled={para.colportores.length === 0}
            onChange={(e) => alCambiar({ ...formulario, colportorId: e.target.value })}
            className={cn(
              "min-h-9 w-full min-w-0 rounded-control border bg-superficie px-2.5 text-cuerpo text-tinta focus-visible:ring-[3px] focus-visible:ring-acento/50 focus-visible:outline-none",
              marcaColportor ? "border-[1.5px] border-peligro" : "border-grafico-neutro",
            )}
          >
            <option value="">Elegí un colportor</option>
            {colportoresOrdenados.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre} · {nombreDeCiudad(c.ciudadId)}
              </option>
            ))}
          </select>
          {marcaColportor && (
            <span id={`${id}-colportor-error`} className="text-[11.5px] font-semibold text-peligro">
              Elegí a quién es el pedido.
            </span>
          )}
          {para.colportores.length === 0 && <span className="text-[11.5px] text-tinta-suave">Todavía no hay colportores en la campaña para cargarles un pedido.</span>}
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor={`${id}-nota`} className="text-[11.5px] font-semibold text-tinta-2">
            Nota <span className="font-normal text-tinta-suave">(opcional)</span>
          </label>
          <input
            id={`${id}-nota`}
            data-foco="nota"
            type="text"
            value={formulario.nota}
            placeholder="Ej.: me lo pidió por teléfono"
            aria-invalid={notaLarga ? true : undefined}
            aria-describedby={notaLarga ? `${id}-nota-contador ${id}-nota-error` : `${id}-nota-contador`}
            onChange={(e) => alCambiar({ ...formulario, nota: e.target.value })}
            className={cn(
              "min-h-9 w-full min-w-0 rounded-control border bg-superficie px-2.5 text-cuerpo text-tinta placeholder:text-tinta-suave focus-visible:ring-[3px] focus-visible:ring-acento/50 focus-visible:outline-none",
              notaLarga ? "border-peligro" : "border-grafico-neutro",
            )}
          />
          <span id={`${id}-nota-contador`} className={cn("self-end font-mono text-[10.5px]", notaLarga ? "font-semibold text-peligro" : "text-tinta-suave")}>
            {formulario.nota.trim().length}/{MAXIMO_DE_LA_NOTA_DEL_PEDIDO}
          </span>
          {notaLarga && (
            <span id={`${id}-nota-error`} role="alert" className="text-[11.5px] font-semibold text-peligro">
              {notaLarga}
            </span>
          )}
        </div>
      </div>

      <div className="flex min-w-0 flex-col">
        <div className="flex flex-wrap items-center gap-2 pb-2">
          <input
            type="search"
            data-foco="buscar-producto"
            aria-label="Buscar producto"
            placeholder="⌕ Buscar producto"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            className="min-h-9 min-w-[140px] flex-1 rounded-control border border-grafico-neutro bg-superficie px-2.5 text-cuerpo text-tinta placeholder:text-tinta-suave focus-visible:ring-[3px] focus-visible:ring-acento/50 focus-visible:outline-none"
          />
          <div role="group" aria-label="Tipo de producto" className="flex gap-1.5">
            {CATEGORIAS.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={categoria === c.id}
                onClick={() => setCategoria(c.id)}
                className={cn(
                  "inline-flex min-h-8 cursor-pointer items-center rounded-pastilla border px-3 text-chico font-semibold whitespace-nowrap focus-visible:ring-[3px] focus-visible:ring-acento/50 focus-visible:outline-none",
                  categoria === c.id ? "border-marca bg-marca text-superficie" : "border-borde bg-superficie text-tinta-2",
                )}
              >
                {c.rotulo}
              </button>
            ))}
          </div>
        </div>
        <div className="flex justify-between border-b border-borde pb-1.5 text-etiqueta font-semibold tracking-etiqueta text-tinta-suave">
          <span>PRODUCTOS · CANTIDAD</span>
          <span>COSTO CES</span>
        </div>
        {productos.length === 0 ? (
          <p role="status" className="py-3 text-chico text-tinta-suave">
            {para.productos.length === 0 ? "Todavía no hay productos para pedir." : "No hay productos con ese nombre. Probá con otro o con «Todos»."}
          </p>
        ) : (
          <ul aria-label="Productos para pedir" className="m-0 list-none p-0">
            {productos.map((producto) => {
              const unidades = acotarUnidades(formulario.cantidades[producto.id] ?? 0);
              const tope = unidades >= 9999;
              return (
                <li
                  key={producto.id}
                  className={cn("grid min-h-11 grid-cols-[minmax(0,1fr)_120px_84px] items-center gap-2.5 border-b border-borde-suave text-chico", unidades > 0 && "bg-marca-clara")}
                >
                  <span className={cn("flex min-w-0 flex-col", unidades > 0 && "pl-2")}>
                    <span className={cn("truncate", unidades > 0 ? "font-semibold" : "")} title={producto.nombre}>
                      {producto.nombre}
                    </span>
                    <span className="font-mono text-[10.5px] text-tinta-suave">{money(producto.costoUnitario)} c/u</span>
                  </span>
                  <span className="flex h-8 items-center overflow-hidden rounded-control border border-grafico-neutro bg-superficie">
                    <button
                      type="button"
                      aria-label={`Quitar uno de ${producto.nombre}`}
                      aria-disabled={unidades <= 0}
                      onClick={() => {
                        if (unidades > 0) poner(producto.id, unidades - 1);
                      }}
                      className={cn(BOTON_DE_CANTIDAD, "border-r border-grafico-neutro")}
                    >
                      <span aria-hidden="true">−</span>
                    </button>
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label={`Cantidad de ${producto.nombre}`}
                      value={String(unidades)}
                      // Una tecla que no es dígito («.», «-», letras) se ignora: no se juntan los dígitos que quedan («1.5» no es 15).
                      onChange={(e) => {
                        if (/^\d*$/.test(e.target.value)) poner(producto.id, Number(e.target.value) || 0);
                      }}
                      onFocus={(e) => e.target.select()}
                      className="h-full min-w-0 flex-1 bg-transparent text-center font-mono text-[13px] font-semibold text-tinta focus-visible:outline-2 focus-visible:outline-acento"
                    />
                    <button
                      type="button"
                      aria-label={`Agregar uno de ${producto.nombre}`}
                      aria-disabled={tope}
                      onClick={() => {
                        if (!tope) poner(producto.id, unidades + 1);
                      }}
                      className={cn(BOTON_DE_CANTIDAD, "border-l border-grafico-neutro")}
                    >
                      <span aria-hidden="true">+</span>
                    </button>
                  </span>
                  <span className={cn("text-right font-mono whitespace-nowrap", unidades > 0 ? "text-tinta" : "text-tinta-suave")}>
                    {unidades > 0 ? money(unidades * producto.costoUnitario) : "—"}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {marcaProductos && <p className="pt-1.5 text-[11.5px] font-semibold text-peligro">Agregá al menos un producto con el +.</p>}
        <div className="flex justify-between pt-2 text-cuerpo">
          <span className="font-semibold">{cuenta.unidades > 0 ? `Total · ${cuenta.unidades} ${cuenta.unidades === 1 ? "unidad" : "unidades"}` : "Total"}</span>
          <span className="font-mono font-medium">{money(cuenta.total)}</span>
        </div>
      </div>

      <div className="flex min-w-0 flex-col">
        <div className="border-b border-borde pb-1.5 text-etiqueta font-semibold tracking-etiqueta text-tinta-suave">
          {primero ? `CUENTA DE ${primero.toLocaleUpperCase("es")}` : "CUENTA DEL COLPORTOR"}
        </div>
        {cuenta.colportor && cuenta.deuda !== null && cuenta.deudaConElPedido !== null ? (
          <dl className="m-0">
            <div className="flex min-h-8 items-baseline justify-between gap-2.5 border-b border-borde-suave text-chico">
              <dt className="py-1.5 text-tinta-2">Deuda actual</dt>
              <dd className="m-0 font-mono whitespace-nowrap">{money(cuenta.deuda)}</dd>
            </div>
            <div className="flex min-h-8 items-baseline justify-between gap-2.5 border-b border-borde-suave text-chico">
              <dt className="flex flex-col py-1.5 text-tinta-2">
                Deuda con este pedido
                {limite !== null && <span className="text-[10.5px] text-tinta-suave">límite {money(limite)}</span>}
              </dt>
              <dd className="m-0 font-mono font-semibold whitespace-nowrap">{money(cuenta.deudaConElPedido)}</dd>
            </div>
          </dl>
        ) : (
          <p className="pt-2 text-chico text-tinta-suave">Elegí un colportor para ver su deuda y cómo queda con el pedido.</p>
        )}
      </div>

      <div aria-live="polite" className="empty:hidden">
        {cuenta.aviso && (
          <p role="note" className="flex items-start gap-2.5 rounded-control bg-alerta-fondo px-3 py-2.5 text-chico text-alerta">
            <span aria-hidden="true" className="leading-tight">
              △
            </span>
            <span className="leading-snug text-pretty">{cuenta.aviso}</span>
          </p>
        )}
      </div>

      <div className={cn("flex flex-wrap items-center gap-2", PIE_FIJO)}>
        <button
          type="button"
          data-foco="autorizar-formulario"
          aria-disabled={guardando}
          onClick={() => {
            if (!guardando) alAutorizar();
          }}
          className={cn(BOTON, "border-marca bg-marca text-superficie")}
        >
          Autorizar
        </button>
        <button
          type="button"
          data-foco="guardar-borrador"
          aria-disabled={guardando}
          onClick={() => {
            if (!guardando) alGuardarBorrador();
          }}
          className={cn(BOTON, "border-grafico-neutro bg-superficie text-tinta-2")}
        >
          {guardando ? "Guardando…" : "Guardar borrador"}
        </button>
        <span className="min-w-[180px] flex-1 text-[11.5px] text-pretty text-tinta-suave">
          {cuenta.colportor ? `Al autorizar se suma ${money(cuenta.total)} a la deuda de ${primero}. El borrador solo lo ves vos.` : "El borrador solo lo ves vos hasta que lo autorizás."}
        </span>
      </div>
    </section>
  );
}
