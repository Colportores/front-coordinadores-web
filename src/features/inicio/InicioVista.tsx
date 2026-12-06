"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import type { ColportorDeFicha, ResultadoFicha } from "@/datos/equipo/ficha/contrato";
import { FichaDelColportor } from "@/features/equipo/ficha/FichaDelColportor";
import { TEXTO_FICHA_NO_DISPONIBLE, useFichaEnLaUrl } from "@/features/equipo/ficha/ficha-en-la-url";
import type { ResultadoTablero, TableroDelDia } from "@/datos/inicio";
import { useAjustesDeInicio } from "@/features/inicio/ajustes";
import { BarraDeCiudades, ListaDeCiudades } from "@/features/inicio/ListaDeCiudades";
import {
  ciudadesDe,
  elementosDeLista,
  encabezadoDe,
  encabezadoDeCampania,
  horaDeActualizacion,
  horasTexto,
  montoTexto,
  recienEmpieza,
  resumenDe,
  seleccionVigente,
  tarjetasPendientes,
  type Seleccion,
} from "@/features/inicio/modelo";
import { BarraDePendientes, PendientesDeAccion } from "@/features/inicio/PendientesDeAccion";
import { SelectorDeDia } from "@/features/inicio/SelectorDeDia";
import { TablaDeColportores } from "@/features/inicio/TablaDeColportores";
import { cn } from "@/lib/utils";

/** Cómo pide la vista otro día: con una server action, o contra la fuente simulada en el sitio de prueba. */
export interface AccionesInicio {
  obtenerDia(fecha: string): Promise<ResultadoTablero>;
  /** La ficha del colportor (vista 33 · F, #82). Opcional: sin ella el nombre de la fila es solo texto. */
  obtenerFicha?(colportor: ColportorDeFicha): Promise<ResultadoFicha>;
}

type Carga =
  | { tipo: "listo"; tablero: TableroDelDia }
  | { tipo: "cargando" }
  | { tipo: "error"; texto: string };

const TEXTO_SIN_CONEXION = "No se pudo cargar el día. Revisá tu conexión y probá de nuevo.";
const TEXTO_ERROR = "No se pudo cargar el día. Probá de nuevo más tarde.";
const TEXTO_SIN_CAMPANIA = "La campaña ya no está disponible. Elegí otra desde el selector de arriba.";

function textoDeFalla(resultado: Extract<ResultadoTablero, { ok: false }>): string {
  if (resultado.causa === "sin-conexion") return TEXTO_SIN_CONEXION;
  if (resultado.causa === "rechazo" && resultado.mensaje) return resultado.mensaje;
  return TEXTO_ERROR;
}

function Cifra({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-tarjeta border border-borde bg-superficie px-[18px] py-3.5">
      <dt className="text-etiqueta font-semibold tracking-etiqueta text-tinta-suave uppercase">{rotulo}</dt>
      <dd className="flex items-baseline gap-2.5 font-serif text-cifra font-semibold text-marca">{children}</dd>
    </div>
  );
}

/**
 * Vista 31 (HU-CAM-008), Inicio: «cómo está mi gente hoy». A la izquierda, las ciudades agrupadas por departamento (filtro
 * y resumen del día); en el centro, la elección con sus tres cifras y sus colportores; a la derecha, sus pendientes. Las
 * dos columnas de los extremos se colapsan y la vista recuerda la ciudad elegida y cómo quedaron.
 */
export function InicioVista({ tablero: inicial, acciones }: { tablero: TableroDelDia; acciones: AccionesInicio }) {
  // «Hoy» es el día que contó el servidor al abrir la pestaña; el reloj del navegador no decide qué día es.
  const hoy = inicial.fecha;
  const [dia, setDia] = useState(inicial.fecha);
  const [carga, setCarga] = useState<Carga>({ tipo: "listo", tablero: inicial });
  // La ficha abierta: a la derecha de la lista de ciudades, en lugar del tablero; «‹ Volver a Inicio» vuelve a la misma elección y día.
  // Tiene su propia dirección (`/inicio?ficha=<id>`): «Atrás» la cierra y recargar la deja abierta.
  const quienEs = useCallback(
    (id: string) => {
      const todos = [...inicial.ciudades.flatMap((c) => c.colportores), ...inicial.sinZona];
      const c = todos.find((x) => x.id === id);
      return c && acciones.obtenerFicha ? { id: c.id, nombre: c.nombre } : null;
    },
    [inicial.ciudades, inicial.sinZona, acciones.obtenerFicha],
  );
  const { ficha, abrir: abrirLaFicha, cerrar: cerrarLaFicha, noDisponible: fichaNoDisponible } = useFichaEnLaUrl(quienEs, acciones.obtenerFicha !== undefined);
  const [ajustes, guardar] = useAjustesDeInicio();
  const pedido = useRef(0);
  const focoPendiente = useRef<string | null>(null);

  // Tras colapsar o expandir una columna, el botón que se tocó ya no existe (es el de la otra versión): el foco vuelve al nuevo.
  useEffect(() => {
    if (!focoPendiente.current) return;
    document.querySelector<HTMLElement>(`[data-foco="${focoPendiente.current}"]`)?.focus();
    focoPendiente.current = null;
  });

  const cargar = useCallback(
    async (fecha: string, enfocarAlTerminar = false) => {
      const numero = ++pedido.current;
      setDia(fecha);
      setCarga({ tipo: "cargando" });
      let resultado: ResultadoTablero;
      try {
        resultado = await acciones.obtenerDia(fecha);
      } catch {
        resultado = { ok: false, causa: "sin-conexion" };
      }
      // Si mientras tanto se pidió otro día, esta respuesta ya no es de lo que se mira.
      if (numero !== pedido.current) return;
      if (!resultado.ok) setCarga({ tipo: "error", texto: textoDeFalla(resultado) });
      else if (!resultado.tablero) setCarga({ tipo: "error", texto: TEXTO_SIN_CAMPANIA });
      else {
        setCarga({ tipo: "listo", tablero: resultado.tablero });
        if (enfocarAlTerminar) focoPendiente.current = "titulo-detalle";
      }
    },
    [acciones],
  );

  const tablero = carga.tipo === "listo" ? carga.tablero : null;
  const ciudades = useMemo(() => tablero?.ciudades ?? [], [tablero]);
  const seleccion: Seleccion = seleccionVigente(ajustes.seleccion, ciudades);
  const elementos = useMemo(() => elementosDeLista(ciudades, tablero?.meta ?? null), [ciudades, tablero]);
  const elegidas = ciudadesDe(seleccion, ciudades);
  const resumen = resumenDe(elegidas);
  const tarjetas = tablero ? tarjetasPendientes(tablero, seleccion) : [];
  const { titulo, subtitulo } = encabezadoDe(seleccion, ciudades);
  const conCiudades = tablero !== null && ciudades.length > 0;
  // De la campaña con que se abrió la pestaña: un día anterior no la cambia (y cambiarla de campaña remonta la vista, ver `key`).
  const cabecera = encabezadoDeCampania(inicial.campania);

  const nota = tablero
    ? [
        tablero.esHoy ? `Actualizado ${horaDeActualizacion(tablero.calculadoA)}` : "",
        recienEmpieza(resumen, tablero.esHoy)
          ? "Todavía no hay presentaciones ni ventas hoy: las cifras se suman a medida que cada colportor sincroniza."
          : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  const obtenerFicha = acciones.obtenerFicha;
  const alAbrirFicha = obtenerFicha ? abrirLaFicha : undefined;
  function volverDeLaFicha() {
    if (ficha) focoPendiente.current = `ficha:${ficha.id}`;
    cerrarLaFicha();
  }
  // Elegir otra ciudad con la ficha abierta vuelve al tablero de esa ciudad.
  function elegirSeleccion(s: Seleccion) {
    cerrarLaFicha();
    guardar({ seleccion: s });
  }

  function alternar(cambios: Parameters<typeof guardar>[0], foco: string) {
    focoPendiente.current = foco;
    guardar(cambios);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex flex-none flex-col gap-[3px] border-b border-borde bg-superficie px-[22px] py-3">
        <h2 className="font-serif text-[22px] font-semibold [overflow-wrap:anywhere]">{cabecera.titulo}</h2>
        {cabecera.subtitulo && <p className="text-chico text-tinta-suave [overflow-wrap:anywhere]">{cabecera.subtitulo}</p>}
      </header>
      <div className={cn("grid min-h-0 flex-1", conCiudades ? (ajustes.ciudadesCerrada ? "grid-cols-[68px_minmax(0,1fr)]" : "grid-cols-[320px_minmax(0,1fr)]") : "grid-cols-[minmax(0,1fr)]")}>
        {conCiudades &&
          (ajustes.ciudadesCerrada ? (
            <BarraDeCiudades
              elementos={elementos}
              seleccionada={seleccion}
              alElegir={elegirSeleccion}
              alExpandir={() => alternar({ ciudadesCerrada: false }, "alternar-ciudades")}
            />
          ) : (
            <ListaDeCiudades
              elementos={elementos}
              seleccionada={seleccion}
              alElegir={elegirSeleccion}
              alContraer={() => alternar({ ciudadesCerrada: true }, "alternar-ciudades")}
            />
          ))}

        {ficha && obtenerFicha ? (
          <FichaDelColportor
            key={ficha.id}
            colportor={ficha}
            origen="inicio"
            textoVolver="‹ Volver a Inicio"
            acciones={{ obtenerFicha }}
            alVolver={volverDeLaFicha}
          />
        ) : (
        <div className="flex min-h-0 min-w-0 flex-col gap-3.5 px-[22px] pt-[18px] pb-5" aria-busy={carga.tipo === "cargando"}>
          <div className="flex items-end justify-between gap-4">
            <div className="flex min-w-0 flex-col gap-[3px]">
              {conCiudades && (
                <>
                  <h2 id="titulo-detalle" tabIndex={-1} data-foco="titulo-detalle" className="font-serif text-[22px] font-semibold [overflow-wrap:anywhere] outline-none">
                    {titulo}
                  </h2>
                  <p className="text-chico text-tinta-suave">{subtitulo}</p>
                </>
              )}
            </div>
            <div className="flex items-center gap-3.5">
              {nota && <p className="max-w-[360px] text-right text-[11.5px] text-tinta-suave text-pretty">{nota}</p>}
              <SelectorDeDia dia={dia} hoy={hoy} alElegir={(d) => void cargar(d)} />
              <Link href="/equipo" className="inline-flex min-h-8 items-center text-[11.5px] font-semibold whitespace-nowrap text-marca-media focus-visible:ring-[3px] focus-visible:ring-acento/50 focus-visible:outline-none">
                Ver equipo →
              </Link>
            </div>
          </div>

          {/* Un vínculo con una ficha que ya no existe: se dice, y el tablero queda como estaba. */}
          <div aria-live="polite">
            {fichaNoDisponible && <p className="rounded-control bg-alerta-fondo px-3 py-2 text-cuerpo font-medium text-alerta [overflow-wrap:anywhere]">{TEXTO_FICHA_NO_DISPONIBLE}</p>}
          </div>

          {carga.tipo === "cargando" && (
            <p role="status" className="text-nav text-tinta-suave">
              Cargando el día…
            </p>
          )}

          {carga.tipo === "error" && (
            <div role="alert" className="flex max-w-xl flex-col items-start gap-3 rounded-tarjeta border border-borde bg-superficie px-[18px] py-4">
              <p className="text-nav text-tinta">{carga.texto}</p>
              <Button type="button" onClick={() => void cargar(dia, true)} className="text-nav font-semibold">
                Reintentar
              </Button>
            </div>
          )}

          {tablero && ciudades.length === 0 && (
            <div className="flex max-w-xl flex-col items-start gap-3 rounded-tarjeta border border-borde bg-superficie px-[18px] py-4">
              <p className="text-nav text-tinta">Esta campaña todavía no tiene ciudades. Agregalas para ver cómo está tu gente.</p>
              <Button asChild variant="outline" className="text-nav font-semibold text-tinta-2">
                <Link href="/ciudades">Ir a Ciudades</Link>
              </Button>
            </div>
          )}

          {tablero && conCiudades && (
            <>
              <dl className="grid grid-cols-3 gap-3.5">
                <Cifra rotulo="Horas">{horasTexto(resumen.horas)}</Cifra>
                <Cifra rotulo="Presentaciones">{resumen.presentaciones}</Cifra>
                <Cifra rotulo="Ventas">
                  {resumen.ventas}
                  <span className="font-mono text-nav font-normal text-tinta-2">{montoTexto(resumen.montoCentavos)}</span>
                </Cifra>
              </dl>
              <div className={cn("grid min-h-0 flex-1 gap-4", ajustes.pendientesCerrada ? "grid-cols-[minmax(0,1fr)_52px]" : "grid-cols-[minmax(0,1fr)_280px]")}>
                <TablaDeColportores ciudades={elegidas} ahora={tablero.calculadoA} titulo={titulo} alAbrirFicha={alAbrirFicha} />
                {ajustes.pendientesCerrada ? (
                  <BarraDePendientes cantidad={tarjetas.length} alExpandir={() => alternar({ pendientesCerrada: false }, "alternar-pendientes")} />
                ) : (
                  <PendientesDeAccion
                    tarjetas={tarjetas}
                    vacio={seleccion.tipo === "ciudad" ? "Nada pendiente en esta ciudad." : "Nada pendiente."}
                    alContraer={() => alternar({ pendientesCerrada: true }, "alternar-pendientes")}
                  />
                )}
              </div>
            </>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
