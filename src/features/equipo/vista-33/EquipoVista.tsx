"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { becasDeEquipoVisibles } from "@/config/flags";
import type { AcompanamientoDeColportor, ColportorDeEquipo, DatosEquipoPorCiudad } from "@/datos/equipo/contrato";
import { useEnLinea } from "@/lib/en-linea";
import { cn } from "@/lib/utils";

import type { AccionesEquipo } from "./acciones";
import { DialogoQuitarDeCampania } from "./DialogoQuitarDeCampania";
import { FichaDelColportor } from "../ficha/FichaDelColportor";
import { TEXTO_FICHA_NO_DISPONIBLE, useFichaEnLaUrl } from "../ficha/ficha-en-la-url";
import { FranjaPendientes, type Pendiente } from "./FranjaPendientes";
import { ListaDeCiudades, RielDeCiudades } from "./ListaDeCiudades";
import {
  AMBITO_TODAS,
  construirLista,
  construirRiel,
  esCampaniaPermanente,
  jornadasAcompanadas,
  mismoAmbito,
  pluralAcompanamientos,
  pluralColportores,
  resolverAmbito,
  type Ambito,
  type UnidadDeAvance,
  type VistaEquipo,
} from "./modelo";
import { type AlAbrirFicha } from "./NombreDelColportor";
import type { AcompanamientoRegistrado } from "./RegistrarAcompanamiento";
import { TablaAcompanamientos } from "./TablaAcompanamientos";
import { TablaBecas } from "./TablaBecas";
import { CLASE_BOTON_SECUNDARIO, TablaZonas } from "./TablaZonas";
import { useUnidadDeAvance } from "./unidad-de-avance";
import { useBecas } from "./useBecas";
import { TEXTO_QUITADOS_NO_LEIDOS, useQuitadosDeLaCampania } from "./useQuitadosDeLaCampania";
import { useQuitarDeCampania, type FocoTrasQuitar } from "./useQuitarDeCampania";
import { useVistaDeBecas } from "./useVistaDeBecas";

const VISTAS: { valor: VistaEquipo; etiqueta: string }[] = [
  { valor: "zonas", etiqueta: "Zonas" },
  { valor: "becas", etiqueta: "Becas" },
  { valor: "acompanamientos", etiqueta: "Acompañamientos" },
];

/** Un acompañamiento es una persona en una jornada: una jornada con varios (0177) tiene una fila por cada uno. */
function esElMismo(a: AcompanamientoDeColportor, b: AcompanamientoDeColportor): boolean {
  return a.jornadaId === b.jornadaId && a.acompanante === b.acompanante && a.acompananteEsVos === b.acompananteEsVos;
}

/** Agrega a los datos los acompañamientos que se registraron desde esta pantalla y todavía no volvieron del servidor. */
function conRegistrados(datos: DatosEquipoPorCiudad, registrados: Record<string, AcompanamientoDeColportor[]>): DatosEquipoPorCiudad {
  if (Object.keys(registrados).length === 0) return datos;
  return {
    ...datos,
    colportores: datos.colportores.map((c) => {
      const nuevos = (registrados[c.id] ?? []).filter((r) => !c.acompanamientos.some((a) => esElMismo(a, r)));
      return nuevos.length === 0 ? c : { ...c, acompanamientos: [...c.acompanamientos, ...nuevos] };
    }),
  };
}

/**
 * El filtro «Dados de baja» (decisión de Cristian, 30/11, «33F · 07»): quienes tienen la cuenta dada de baja (su inscripción sigue viva,
 * HU-AUTH-013: están en las tres tablas como cualquiera) y, en «Zonas», a quienes se quitó de la campaña (0224, #254), para abrir su
 * ficha de solo lectura. Los quitados no tienen becas ni acompañamientos que mostrar: solo figuran en «Zonas».
 */
function soloDeBaja(datos: DatosEquipoPorCiudad, activo: boolean, quitados: ColportorDeEquipo[] | undefined): DatosEquipoPorCiudad {
  if (!activo) return datos;
  return {
    ...datos,
    colportores: [...datos.colportores.filter((c) => c.cuentaDadaDeBaja), ...(quitados ?? [])],
  };
}

/** Saca de los datos a los que se quitaron de la campaña desde esta pantalla (HU-CAM-005). */
function sinQuitados(datos: DatosEquipoPorCiudad, quitados: ReadonlySet<string>): DatosEquipoPorCiudad {
  if (quitados.size === 0) return datos;
  return { ...datos, colportores: datos.colportores.filter((c) => !quitados.has(c.id)) };
}

const UNIDADES: { valor: UnidadDeAvance; etiqueta: string }[] = [
  { valor: "libros", etiqueta: "Libros" },
  { valor: "ces", etiqueta: "Compra a la CES" },
];

/**
 * Lo que dice el filtro «Dados de baja» cuando no hay nadie: en toda la campaña o, con una ciudad elegida, solo en ella. En «Zonas», si la
 * fuente lee a los quitados, cuentan como dados de baja; en las otras tablas no figuran y el texto manda a «Zonas».
 */
function textoSinDadosDeBaja(ambito: string | null, vista: VistaEquipo, quitados: ColportorDeEquipo[] | undefined): string {
  const donde = ambito === null ? "en esta campaña" : `en ${ambito}`;
  if (quitados !== undefined && vista === "zonas") return `Nadie fue dado de baja ${donde}.`;
  const aQuienesSeQuito = quitados !== undefined && quitados.length > 0 ? " A quienes se quitó de la campaña los ves en «Zonas»." : "";
  return `Nadie dio de baja su cuenta ${donde}.${aQuienesSeQuito}`;
}

function pendientesDe(sinZona: string[], solicitudes: number, vista: VistaEquipo): Pendiente[] {
  const pendientes: Pendiente[] = [];
  // En «Zonas» la colportora sin zona ya está en la tabla, con su botón «Asignar zona».
  if (vista !== "zonas" && sinZona.length > 0) {
    pendientes.push({
      clave: "sin-zona",
      etiqueta: "EQUIPO",
      texto: sinZona.length === 1 ? `${sinZona[0]} no tiene zona asignada` : `${sinZona.length} colportores no tienen zona asignada`,
      accion: "Asignar zona",
      href: "/ciudades",
    });
  }
  if (solicitudes > 0) {
    pendientes.push({
      clave: "solicitudes",
      etiqueta: "SOLICITUD",
      texto: solicitudes === 1 ? "1 persona pidió entrar a la campaña" : `${solicitudes} personas pidieron entrar a la campaña`,
      accion: "Revisar",
      href: "/equipo/anadir",
    });
  }
  return pendientes;
}

/**
 * Vista 33 (HU-JOR-004, HU-CAM-006): el equipo de la campaña por ciudad. A la izquierda la lista de ciudades por
 * departamento (que se contrae); a la derecha la tabla de zonas, de becas o de acompañamientos de la ciudad elegida, con
 * la acción de cada tema en la misma fila. Cambiar de ciudad o de pestaña no pide nada al servidor: solo abrir las
 * jornadas de un colportor, registrar un acompañamiento, elegir la carrera o el tipo de beca y quitar a alguien de la campaña
 * hablan con él.
 */
export function EquipoVista({ datos, acciones }: { datos: DatosEquipoPorCiudad; acciones: AccionesEquipo }) {
  const [ambito, setAmbito] = useState<Ambito>(AMBITO_TODAS);
  const [vista, setVista] = useState<VistaEquipo>("zonas");
  const [listaAbierta, setListaAbierta] = useState(true);
  const [historialesAbiertos, setHistorialesAbiertos] = useState<ReadonlySet<string>>(new Set());
  const [registrandoId, setRegistrandoId] = useState<string | null>(null);
  const [registrados, setRegistrados] = useState<Record<string, AcompanamientoDeColportor[]>>({});
  const [dadosDeBaja, setDadosDeBaja] = useState(false);
  // La ficha abierta (vista 33 · F): a la derecha, en lugar de la tabla; la lista de ciudades, la pestaña y el filtro quedan como estaban.
  // Tiene su propia dirección (`/equipo?ficha=<id>`): «Atrás» la cierra y recargar la deja abierta.
  const leidos = useQuitadosDeLaCampania(datos, acciones);
  const quitadosDeLaCampania = leidos.quitados;
  const quienEs = useCallback(
    (id: string) => {
      const c = [...datos.colportores, ...(quitadosDeLaCampania ?? [])].find((x) => x.id === id);
      return c && acciones.obtenerFicha ? { id: c.id, nombre: c.nombre } : null;
    },
    [datos.colportores, quitadosDeLaCampania, acciones.obtenerFicha],
  );
  const { ficha, abrir: abrirLaFicha, cerrar: cerrarLaFicha, noDisponible: fichaNoDisponible } = useFichaEnLaUrl(quienEs, acciones.obtenerFicha !== undefined);
  const [unidad, elegirUnidad] = useUnidadDeAvance();
  const becas = useBecas(datos.becas, acciones);
  const vistaDeBecas = useVistaDeBecas();
  // Sin las becas conectadas el botón «Becas» no se ofrece (`becasDeEquipoVisibles`): nadie llega a una pestaña que no anda.
  const vistas = becasDeEquipoVisibles(datos.becas !== null) ? VISTAS : VISTAS.filter(({ valor }) => valor !== "becas");
  const raiz = useRef<HTMLDivElement>(null);
  // Al apagar el botón que tenía el foco (contraer la lista, cerrar el registro) el foco se devuelve a su par.
  const focoPendiente = useRef<string | null>(null);
  const enLinea = useEnLinea();
  const quitar = useQuitarDeCampania(acciones, (foco: FocoTrasQuitar) => {
    focoPendiente.current = foco.tipo === "aviso" ? "aviso-quitar" : `quitar:${foco.colportorId}`;
  });
  // La fila ofrece «Quitar de la campaña» solo si la fuente lo sabe hacer (la de las RPC espera backend-supabase#273).
  const puedeQuitar = datos.sePuedeQuitar === true && acciones.quitarDeCampania !== undefined;

  const actuales = useMemo(
    () => soloDeBaja(conRegistrados(sinQuitados(datos, quitar.quitados), registrados), dadosDeBaja, vista === "zonas" ? quitadosDeLaCampania : undefined),
    [datos, quitar.quitados, registrados, dadosDeBaja, vista, quitadosDeLaCampania],
  );
  const resuelto = useMemo(() => resolverAmbito(actuales, ambito), [actuales, ambito]);
  const lista = useMemo(() => construirLista(actuales, resuelto), [actuales, resuelto]);
  const riel = useMemo(() => construirRiel(lista), [lista]);

  useEffect(() => {
    const clave = focoPendiente.current;
    if (!clave) return;
    focoPendiente.current = null;
    Array.from(raiz.current?.querySelectorAll<HTMLElement>("[data-foco]") ?? [])
      .find((el) => el.dataset.foco === clave)
      ?.focus();
  });

  const obtenerFicha = acciones.obtenerFicha;
  const abrirFicha = useMemo<AlAbrirFicha | undefined>(() => (obtenerFicha ? abrirLaFicha : undefined), [obtenerFicha, abrirLaFicha]);
  const volverDeLaFicha = () => {
    if (ficha) focoPendiente.current = `ficha:${ficha.id}`;
    cerrarLaFicha();
  };

  // Elegir una ciudad con la ficha abierta vuelve a la tabla de esa elección.
  const elegir = (destino: Ambito) => {
    cerrarLaFicha();
    if (mismoAmbito(ambito, destino)) return;
    setAmbito(destino);
    setRegistrandoId(null);
  };

  const alternarHistorial = useCallback((colportorId: string) => {
    setHistorialesAbiertos((abiertos) => {
      const siguientes = new Set(abiertos);
      if (!siguientes.delete(colportorId)) siguientes.add(colportorId);
      return siguientes;
    });
  }, []);

  const cerrarRegistro = () => {
    if (registrandoId) focoPendiente.current = `registrar:${registrandoId}`;
    setRegistrandoId(null);
  };

  const alRegistrar = useCallback((colportorId: string, { jornada, dia, acompanante, acompananteEsVos, origen, cargadoPor, nota }: AcompanamientoRegistrado) => {
    setRegistrados((anteriores) => {
      const delColportor = anteriores[colportorId] ?? [];
      const registrado = { jornadaId: jornada.id, dia, horas: jornada.horas, acompanante, acompananteEsVos, origen, cargadoPor, nota };
      if (delColportor.some((r) => esElMismo(r, registrado))) return anteriores;
      return { ...anteriores, [colportorId]: [registrado, ...delColportor] };
    });
  }, []);

  const total = resuelto.colportores.length;
  const sinZona = resuelto.sinZona.map((c) => c.nombre);
  // Una cuenta suspendida sin zona no es un pendiente: no se le puede asignar zona hasta que la reactiven (#167). Tampoco la que
  // dio de baja su cuenta (#242): lo que corresponde es decidir si se la quita de la campaña.
  const porAsignar = resuelto.sinZona.filter((c) => !c.suspendido && !c.cuentaDadaDeBaja).map((c) => c.nombre);
  const totalAcompanamientos = resuelto.colportores.reduce((suma, c) => suma + jornadasAcompanadas(c), 0);
  const subtitulo = [
    pluralColportores(resuelto.conZona) + (sinZona.length > 0 ? ` + ${sinZona.length} sin zona` : ""),
    resuelto.departamento ? `Departamento ${resuelto.departamento}` : null,
    vista === "acompanamientos" ? `${pluralAcompanamientos(totalAcompanamientos)} en la campaña` : null,
    vista === "acompanamientos" ? "ordenado por días sin acompañar" : null,
  ]
    .filter((parte): parte is string => parte !== null)
    .join(" · ");

  return (
    <div
      ref={raiz}
      className={cn("grid min-h-0 flex-1 bg-fondo", listaAbierta ? "grid-cols-[320px_minmax(0,1fr)]" : "grid-cols-[68px_minmax(0,1fr)]")}
    >
      {listaAbierta ? (
        <ListaDeCiudades
          lista={lista}
          alElegir={elegir}
          alContraer={() => {
            focoPendiente.current = "alternar";
            setListaAbierta(false);
          }}
        />
      ) : (
        <RielDeCiudades
          items={riel}
          alElegir={elegir}
          alExpandir={() => {
            focoPendiente.current = "alternar";
            setListaAbierta(true);
          }}
        />
      )}

      {ficha && obtenerFicha ? (
        <FichaDelColportor
          // La ficha de otra persona es otra pantalla: se vuelve a pedir y el foco empieza de nuevo.
          key={ficha.id}
          colportor={ficha}
          origen="equipo"
          textoVolver={dadosDeBaja ? "‹ Volver a Equipo · Dados de baja" : "‹ Volver a Equipo"}
          acciones={{ obtenerFicha }}
          alVolver={volverDeLaFicha}
        />
      ) : (
      <div className="flex min-h-0 min-w-0 flex-col gap-3 overflow-hidden px-[22px] pt-[18px] pb-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-[3px]">
            <h2 className="font-serif text-[22px] font-semibold wrap-anywhere text-tinta">{resuelto.titulo}</h2>
            <p className="text-chico text-tinta-suave">{subtitulo}</p>
          </div>
          <div className="flex flex-none flex-wrap items-center justify-end gap-2">
            <Link
              href="/equipo/anadir"
              className="inline-flex min-h-8 items-center rounded-control border border-borde bg-superficie px-3.5 text-chico font-semibold text-tinta-2 hover:bg-fondo focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento"
            >
              + Añadir colportor
            </Link>
            {obtenerFicha && (
              <button
                type="button"
                aria-pressed={dadosDeBaja}
                onClick={() => setDadosDeBaja((v) => !v)}
                className={cn(
                  "inline-flex min-h-8 cursor-pointer items-center rounded-control border border-borde px-3.5 text-chico font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento",
                  dadosDeBaja ? "bg-marca text-superficie" : "bg-superficie text-tinta-2 hover:bg-fondo",
                )}
              >
                Dados de baja
              </button>
            )}
            {vista === "becas" && datos.becas !== null && (
              <div className="flex items-center gap-2">
                <span id="ver-avance-en" className="text-chico text-tinta-suave">
                  Ver avance en
                </span>
                <div role="group" aria-labelledby="ver-avance-en" className="flex overflow-hidden rounded-control border border-borde bg-superficie">
                  {UNIDADES.map(({ valor, etiqueta }) => {
                    const activa = valor === unidad;
                    return (
                      <button
                        key={valor}
                        type="button"
                        aria-pressed={activa}
                        onClick={() => elegirUnidad(valor)}
                        className={cn(
                          "inline-flex min-h-8 items-center border-r border-borde px-3 text-chico font-semibold last:border-r-0 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-acento",
                          activa ? "bg-marca text-superficie" : "bg-superficie text-tinta-2 hover:bg-marca-clara",
                        )}
                      >
                        {etiqueta}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div role="group" aria-label="Ver" className="flex overflow-hidden rounded-control border border-borde bg-superficie">
              {vistas.map(({ valor, etiqueta }) => {
                const activa = valor === vista;
                return (
                  <button
                    key={valor}
                    type="button"
                    aria-pressed={activa}
                    onClick={() => {
                      setVista(valor);
                      setRegistrandoId(null);
                    }}
                    className={cn(
                      "inline-flex min-h-8 items-center border-r border-borde px-3.5 text-chico font-semibold last:border-r-0 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-acento",
                      activa ? "bg-marca text-superficie" : "bg-superficie text-tinta-2 hover:bg-marca-clara",
                    )}
                  >
                    {etiqueta}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <FranjaPendientes pendientes={pendientesDe(porAsignar, datos.solicitudesPendientes, vista)} />

        {/* Siempre montado: el lector de pantalla anuncia el aviso cuando cambia (la vista ya tiene su único `role=status`). */}
        <div aria-live="polite">
          {quitar.aviso && (
            <p
              data-foco="aviso-quitar"
              tabIndex={-1}
              className="rounded-control bg-exito-fondo px-3 py-2 text-cuerpo font-medium wrap-anywhere text-exito focus:outline-none"
            >
              {quitar.aviso}
            </p>
          )}
          {fichaNoDisponible && (
            <p className="rounded-control bg-alerta-fondo px-3 py-2 text-cuerpo font-medium wrap-anywhere text-alerta">{TEXTO_FICHA_NO_DISPONIBLE}</p>
          )}
        </div>

        {/* Solo el filtro «Dados de baja» usa a los quitados: si no se pudieron leer, Equipo carga igual y este aviso ofrece repetir la lectura. */}
        {dadosDeBaja && leidos.noLeidos && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-control border border-borde bg-superficie px-3 py-2 text-cuerpo text-tinta">
            <p className="min-w-0 flex-1 wrap-anywhere">{leidos.falla ?? TEXTO_QUITADOS_NO_LEIDOS}</p>
            {leidos.reintentar && (
              <button
                type="button"
                disabled={leidos.leyendo}
                onClick={leidos.reintentar}
                className={cn(CLASE_BOTON_SECUNDARIO, "cursor-pointer disabled:cursor-wait disabled:opacity-60")}
              >
                {leidos.leyendo ? "Leyendo…" : "Reintentar"}
              </button>
            )}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-auto rounded-tarjeta border border-borde bg-superficie">
          {total === 0 ? (
            <p role="status" className="px-[18px] py-6 text-center text-chico text-tinta-suave">
              {dadosDeBaja
                ? textoSinDadosDeBaja(resuelto.ambito.tipo === "todas" ? null : resuelto.titulo, vista, quitadosDeLaCampania)
                : resuelto.ambito.tipo === "todas"
                ? "Todavía no hay colportores en esta campaña. Añadilos con «+ Añadir colportor»."
                : `Todavía no hay colportores en ${resuelto.titulo}. Cuando asignes alguno a una de sus zonas, aparece acá.`}
            </p>
          ) : vista === "zonas" ? (
            <TablaZonas resuelto={resuelto} alQuitar={puedeQuitar ? quitar.abrir : undefined} alAbrirFicha={abrirFicha} />
          ) : vista === "becas" ? (
            <TablaBecas resuelto={resuelto} becas={datos.becas} estado={becas} unidad={unidad} vista={vistaDeBecas} permanente={esCampaniaPermanente(datos)} alAbrirFicha={abrirFicha} />
          ) : (
            <TablaAcompanamientos
              resuelto={resuelto}
              datos={actuales}
              acciones={acciones}
              historialesAbiertos={historialesAbiertos}
              registrandoId={registrandoId}
              alAlternarHistorial={alternarHistorial}
              alAbrirRegistro={setRegistrandoId}
              alCerrarRegistro={cerrarRegistro}
              alRegistrar={alRegistrar}
              alAbrirFicha={abrirFicha}
            />
          )}
        </div>
      </div>
      )}

      {quitar.abierto && (
        <DialogoQuitarDeCampania
          nombre={quitar.abierto.nombre}
          campania={datos.campania}
          paso={quitar.paso}
          quitando={quitar.quitando}
          falla={quitar.falla}
          enLinea={enLinea}
          alSeguir={quitar.seguir}
          alVolver={quitar.volver}
          alCancelar={quitar.cancelar}
          alConfirmar={quitar.confirmar}
        />
      )}
    </div>
  );
}
