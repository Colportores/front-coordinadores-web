"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

import { AvisoDeBaja } from "@/components/AvisoDeBaja";
import type { DatosHoras, GuardarPreferencias } from "@/datos/reportes/contrato";
import { informeNoDisponible, type DescargarInforme } from "@/datos/reportes/informe";
import { SIN_PREFERENCIAS, type PreferenciasDeReporte } from "@/datos/reportes/preferencias";
import { SeccionHu } from "@/dev/SeccionHu";
import { cn } from "@/lib/utils";

import { AvisoDeExportacion, BotonesDeExportar } from "../exportar/BotonesDeExportar";
import { useExportacion } from "../exportar/useExportacion";
import { AMBITO_TODAS, colportoresElegibles, construirLista, construirRiel, mismoAmbito, resolverAmbito, type Ambito } from "./ambito";
import { armarReporte, armarReporteDeRango, textoSinDatosDesde } from "./armado";
import type { ModoDeReporte } from "./calculo";
import { EditorDeColumnas } from "./EditorDeColumnas";
import { EditorDeGrafico } from "./EditorDeGrafico";
import { ListaDeCiudades, RielDeCiudades } from "./ListaDeCiudades";
import { MOSTRAR_POR_COBRAR } from "./metricas";
import { limitesDelRango, rangoInicial } from "./rango";
import { SelectorDeColportores } from "./SelectorDeColportores";
import { SelectorDeRango } from "./SelectorDeRango";
import { TablaDeReporte } from "./TablaDeReporte";
import { TarjetaDeCifra } from "./TarjetaDeCifra";
import { useVistaPropia } from "./useVistaPropia";
import { cambiarGrafico, esVistaPropia, graficosParaEditar, normalizar, quitarGrafico, sePuedeQuitar, sePuedeSumar, sumarGrafico } from "./vista-propia";

const GRANULARIDADES: { valor: ModoDeReporte; etiqueta: string }[] = [
  { valor: "dia", etiqueta: "Días" },
  { valor: "semana", etiqueta: "Semanas" },
  { valor: "mes", etiqueta: "Meses" },
  { valor: "rango", etiqueta: "Rango" },
];

/** Dónde se guarda en este navegador «Mostrar promedio del grupo»: la elección se recuerda (vista 32 · K · 02). */
const CLAVE_DEL_PROMEDIO = "reportes.promedio-del-grupo";

/** Lo que explica las cifras nuevas, debajo de la tabla (vista 32 · K · 01, tal cual el diseño). */
const PIE_DE_LAS_CIFRAS_NUEVAS =
  "«—» quiere decir que no hubo visitas en el período: no hay porcentaje para calcular, y no es un cero. % de rechazo y % de «no contesta» se cuentan sobre las casas visitadas (CASAS): una casa con varias visitas cuenta una vez. Bonificables son los libros bonificables vendidos. Sin datos de clientes.";
const COLUMNAS_DEL_EMBUDO = new Set(["visitas", "casas", "porcentajeRechazo", "porcentajeNoContesta", "bonificables"]);

/** Sin servidor detrás (el desarrollo sin Supabase): dice la verdad en vez de contestar «guardado». */
const preferenciasNoDisponibles: GuardarPreferencias = async () => ({
  ok: false,
  causa: "rechazado",
  mensaje: "Esta versión de prueba no guarda cómo ves Reportes. Entrá al panel con tu cuenta para guardarlo.",
});

const TEXTO_NO_SE_PUDO_GUARDAR =
  "No pudimos guardar cómo ves Reportes. Lo ves así hasta que cierres el panel; tocá «Reintentar» para guardarlo.";

/** Qué editor está abierto: el de las columnas o el de un gráfico (su lugar en la lista). */
type EditorAbierto = { tipo: "columnas" } | { tipo: "grafico"; indice: number } | null;

/** Las cifras de ventas son de HU-REP-002; las demás (horas, promedio, acompañamiento) son del reporte de horas, HU-REP-001. */
const CIFRAS_DE_VENTAS = new Set(["presentaciones", "ventas", "porCobrar"]);

/**
 * Vista 32 (HU-REP-001 y HU-REP-002): el reporte de horas, presentaciones y ventas por ciudad y colportor. A la
 * izquierda la lista de ciudades por departamento (que se contrae); a la derecha las cifras con su tendencia y la
 * tabla, en días, semanas o meses. Todo se calcula en el navegador a partir de lo que pasó cada día: cambiar de
 * ámbito o de período no pide nada al servidor, así que no hay nada que pueda quedar a medias. Además de días, semanas y
 * meses hay un rango de fechas libre («Rango») y se puede elegir uno o varios colportores del ámbito (issue #107). El % por
 * cobrar es V2 y no se muestra hasta que se conecte (`mostrarPorCobrar`).
 */
export function ReporteHoras({
  datos,
  mostrarPorCobrar = MOSTRAR_POR_COBRAR,
  descargarInforme = informeNoDisponible,
  preferencias = SIN_PREFERENCIAS,
  guardarPreferencias = preferenciasNoDisponibles,
  preferenciasSinLeer = false,
}: {
  datos: DatosHoras;
  mostrarPorCobrar?: boolean;
  /** Pide el «Informe PDF» al servidor (issue #84). Sin servidor detrás (sitio de prueba) avisa que no está disponible. */
  descargarInforme?: DescargarInforme;
  /** Cómo ve Reportes quien entra (sus columnas y sus gráficos); vacío = lo de todos. */
  preferencias?: PreferenciasDeReporte;
  /** Guarda cómo ve Reportes (vista 32 · K · 08): lo de quien llama, nunca de la campaña ni de la ciudad. */
  guardarPreferencias?: GuardarPreferencias;
  /** No se pudo leer lo que el coordinador guardó: se ve lo de todos y se avisa. */
  preferenciasSinLeer?: boolean;
}) {
  const [ambito, setAmbito] = useState<Ambito>(AMBITO_TODAS);
  const [granularidad, setGranularidad] = useState<ModoDeReporte>("semana");
  const limites = useMemo(() => limitesDelRango(datos), [datos]);
  // Lo que se escribió en «desde» y «hasta», tal cual (puede estar vacío o ser inválido: el reporte lo dice).
  const [rango, setRango] = useState(() => rangoInicial(limitesDelRango(datos)));
  // Los colportores elegidos del ámbito; vacío = todos. Al cambiar de ámbito se vacía.
  const [elegidos, setElegidos] = useState<string[]>([]);
  const idDelAvisoDeRango = useId();
  const vista = useVistaPropia(preferencias, guardarPreferencias);
  const [editor, setEditor] = useState<EditorAbierto>(null);
  // «Mostrar promedio del grupo»: la elección se recuerda en este navegador. Arranca apagado y se lee al montar (el servidor no la sabe).
  const [promedioDelGrupo, setPromedioDelGrupo] = useState(false);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- se lee de localStorage, que el servidor no tiene
      if (window.localStorage.getItem(CLAVE_DEL_PROMEDIO) === "1") setPromedioDelGrupo(true);
    } catch {
      // Sin almacenamiento (modo privado): el promedio funciona igual, solo que no se recuerda.
    }
  }, []);
  const alternarPromedio = () => {
    const nuevo = !promedioDelGrupo;
    setPromedioDelGrupo(nuevo);
    try {
      window.localStorage.setItem(CLAVE_DEL_PROMEDIO, nuevo ? "1" : "0");
    } catch {
      // No se pudo recordar: el cambio se ve igual.
    }
  };
  const esRango = granularidad === "rango";
  const vistaPropia = esVistaPropia(vista.preferencias);
  const cambiarVista = (nuevas: PreferenciasDeReporte) => vista.cambiar(normalizar(nuevas, mostrarPorCobrar));
  const [listaAbierta, setListaAbierta] = useState(true);
  const raiz = useRef<HTMLDivElement>(null);
  // Al apagar el botón que tenía el foco (volver a la ciudad, contraer la lista) el foco se devuelve a su par.
  const focoPendiente = useRef<string | null>(null);
  // «+ Sumar un gráfico» es una tarjeta más en la fila de los gráficos cuando entra (hasta cuatro); si no entra, está en el «⋯» de cada
  // gráfico: no le saca lugar a la tabla, que es lo central de Reportes.
  const sumarUnGrafico = () => {
    const nuevo = sumarGrafico(vista.preferencias, mostrarPorCobrar);
    if (!nuevo) return;
    cambiarVista(nuevo.preferencias);
    setEditor({ tipo: "grafico", indice: nuevo.indice });
  };
  const cerrarEditor = (foco: string | null) => {
    focoPendiente.current = foco;
    setEditor(null);
  };

  // El ámbito de la lista, sin acotar a los colportores elegidos: la lista y las casillas salen de acá.
  const base = useMemo(() => resolverAmbito(datos, ambito), [datos, ambito]);
  const opciones = useMemo(
    () =>
      base.ambito.tipo === "colportor"
        ? []
        : colportoresElegibles(base).map(({ colportor, ciudad }) => ({ id: colportor.id, nombre: colportor.nombre, ciudad: ciudad.nombre, baja: colportor.cuentaDadaDeBaja ?? null })),
    [base],
  );
  // Una elección vieja (colportores que ya no están en el ámbito) no cuenta.
  const elegidosVigentes = useMemo(() => elegidos.filter((id) => opciones.some((o) => o.id === id)), [elegidos, opciones]);

  const { columnas, graficos } = vista.preferencias;
  const reporte = useMemo(
    () =>
      granularidad === "rango"
        ? armarReporteDeRango(datos, ambito, rango, { porCobrar: mostrarPorCobrar, elegidos: elegidosVigentes, promedioDelGrupo })
        : armarReporte(datos, ambito, granularidad, {
            porCobrar: mostrarPorCobrar,
            elegidos: elegidosVigentes,
            columnas,
            graficos,
            promedioDelGrupo,
          }),
    [datos, ambito, granularidad, rango, mostrarPorCobrar, elegidosVigentes, columnas, graficos, promedioDelGrupo],
  );
  const sumarEnLaFila = !esRango && sePuedeSumar(vista.preferencias) && reporte.tarjetas.length < 4;
  const lista = useMemo(() => construirLista(datos, base, textoSinDatosDesde), [datos, base]);
  const riel = useMemo(() => construirRiel(datos, base), [datos, base]);
  const { desde, hasta } = rango;
  const contextoDeExportacion = useMemo(
    () => ({ granularidad, hoy: datos.hoy, rango: granularidad === "rango" ? { desde, hasta } : null, ambito, elegidos: elegidosVigentes }),
    [granularidad, datos.hoy, desde, hasta, ambito, elegidosVigentes],
  );
  const exportacion = useExportacion(reporte, contextoDeExportacion, descargarInforme);

  useEffect(() => {
    const clave = focoPendiente.current;
    if (!clave) return;
    focoPendiente.current = null;
    const destino = Array.from(raiz.current?.querySelectorAll<HTMLElement>("[data-foco]") ?? []).find(
      (el) => el.dataset.foco === clave,
    );
    destino?.focus();
  });

  const elegir = (destino: Ambito) => {
    if (mismoAmbito(ambito, destino)) return;
    setElegidos([]);
    setAmbito(destino);
  };

  return (
    <div
      ref={raiz}
      className={cn(
        "grid min-h-0 flex-1 bg-fondo",
        listaAbierta ? "grid-cols-[320px_minmax(0,1fr)]" : "grid-cols-[68px_minmax(0,1fr)]",
      )}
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

      <div className="relative flex min-h-0 min-w-0 flex-col gap-3.5 overflow-auto px-[22px] pt-[18px] pb-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-[3px]">
            {reporte.volverA && (
              <button
                type="button"
                onClick={() => {
                  if (!reporte.volverA) return;
                  const destino = reporte.volverA.ambito;
                  // El botón desaparece al volver: el foco pasa a la ciudad, en la lista o en la lista contraída.
                  focoPendiente.current = destino.tipo === "ciudad" ? `ciudad:${destino.ciudadId}` : null;
                  setElegidos([]);
                  setAmbito(destino);
                }}
                className="inline-flex min-h-6 w-fit items-center text-chico font-semibold text-marca-media hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento"
              >
                ‹ {reporte.volverA.nombre}
              </button>
            )}
            <h2 className="font-serif text-[22px] font-semibold wrap-anywhere text-tinta">{reporte.titulo}</h2>
            <p className="text-chico text-tinta-suave">{reporte.subtitulo}</p>
            {reporte.bajaDelElegido && <AvisoDeBaja nombre={reporte.bajaDelElegido.nombre} baja={reporte.bajaDelElegido.baja} />}
            {reporte.avisoDelPeriodo && <p className="text-chico text-tinta-suave">{reporte.avisoDelPeriodo}</p>}
          </div>
          <div className="flex flex-none flex-col items-end gap-1.5">
            <div className="flex flex-wrap items-center justify-end gap-2">
              {vistaPropia && !esRango && (
                <span className="inline-flex min-h-8 items-center gap-1.5 rounded-control bg-superficie-suave px-2.5 text-chico text-tinta-2">
                  Vista tuya ·
                  <button
                    type="button"
                    onClick={() => {
                      setEditor(null);
                      // El chip desaparece al usarlo: el foco pasa al botón de al lado, no al <body>.
                      focoPendiente.current = "editar-columnas";
                      vista.restablecer();
                    }}
                    className="font-semibold text-marca-media underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento"
                  >
                    Restablecer
                  </button>
                </span>
              )}
              {!esRango && (
                <button
                  type="button"
                  data-foco="editar-columnas"
                  aria-haspopup="dialog"
                  aria-expanded={editor?.tipo === "columnas"}
                  onClick={() => setEditor((e) => (e?.tipo === "columnas" ? null : { tipo: "columnas" }))}
                  className={cn(
                    "inline-flex min-h-8 items-center gap-1.5 rounded-control border px-3 text-chico font-semibold text-marca focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento",
                    editor?.tipo === "columnas" ? "border-marca bg-marca-clara" : "border-grafico-neutro bg-superficie",
                  )}
                >
                  ✎ Editar columnas
                </button>
              )}
              <button
                type="button"
                role="switch"
                aria-checked={promedioDelGrupo}
                onClick={alternarPromedio}
                className={cn(
                  "inline-flex min-h-8 items-center gap-2 rounded-control border py-0 pr-3 pl-2 text-chico font-semibold text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento",
                  promedioDelGrupo ? "border-marca bg-superficie-suave" : "border-grafico-neutro bg-superficie",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "grid size-4 place-items-center rounded-[4px] border-2 border-marca text-[10px] font-bold",
                    promedioDelGrupo ? "bg-marca text-superficie" : "bg-superficie",
                  )}
                >
                  {promedioDelGrupo ? "✓" : ""}
                </span>
                Mostrar promedio del grupo
              </button>
              <div role="group" aria-label="Agrupar por" className="flex overflow-hidden rounded-control border border-borde bg-superficie">
                {GRANULARIDADES.map(({ valor, etiqueta }) => {
                  const activa = valor === granularidad;
                  return (
                    <button
                      key={valor}
                      type="button"
                      aria-pressed={activa}
                      onClick={() => {
                        setEditor(null);
                        setGranularidad(valor);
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
              <SeccionHu hu="HU-REP-005" className="flex items-center gap-2">
                <BotonesDeExportar estado={exportacion} />
              </SeccionHu>
            </div>
            <AvisoDeExportacion estado={exportacion} rangoSinCorregir={reporte.problemaDeRango !== null} />
          </div>
        </div>

        {preferenciasSinLeer && (
          <p role="status" className="text-chico text-tinta-suave">
            No pudimos leer cómo ves Reportes y mostramos lo de todos. Si lo cambiás, se guarda para vos; si no, recargá la pestaña para volver a intentarlo.
          </p>
        )}
        {esRango && (
          <p className="text-chico text-tinta-suave">
            El rango de fechas muestra las cifras de horas y de ventas. Visitas, casas y los porcentajes de rechazo y de «no contesta» se ven en Días, Semanas y
            Meses (una casa visitada dos días cuenta una vez, así que no se suman entre días){vistaPropia ? "; tus columnas y tus gráficos vuelven al elegirlos" : ""}.
          </p>
        )}
        {vista.guardado.tipo === "error" && (
          <div role="alert" className="flex items-center gap-2.5 rounded-tarjeta border-[1.5px] border-peligro bg-superficie px-3.5 py-2 text-chico text-tinta">
            <span aria-hidden="true" className="grid size-5 flex-none place-items-center rounded-full bg-peligro text-chico font-bold text-superficie">
              !
            </span>
            <span className="flex-1">
              {TEXTO_NO_SE_PUDO_GUARDAR}
              {vista.guardado.mensaje ? ` ${vista.guardado.mensaje}` : ""}
            </span>
            <button
              type="button"
              onClick={() => {
                // El aviso desaparece mientras guarda: el foco queda en un control cercano, no en el <body>.
                focoPendiente.current = "editar-columnas";
                vista.reintentar();
              }}
              className="inline-flex min-h-8 flex-none items-center rounded-control bg-marca px-3 text-chico font-semibold text-superficie focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento"
            >
              Reintentar
            </button>
          </div>
        )}

        {(opciones.length > 1 || granularidad === "rango") && (
          <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
            {granularidad === "rango" && (
              <SelectorDeRango
                desde={rango.desde}
                hasta={rango.hasta}
                limites={limites}
                hayProblema={reporte.problemaDeRango !== null}
                idDelAviso={idDelAvisoDeRango}
                alCambiar={(cambio) => setRango((actual) => ({ ...actual, ...cambio }))}
              />
            )}
            {opciones.length > 1 && <SelectorDeColportores opciones={opciones} elegidos={elegidosVigentes} alCambiar={setElegidos} />}
          </div>
        )}

        {reporte.problemaDeRango !== null ? (
          <p
            id={idDelAvisoDeRango}
            role="alert"
            className="rounded-tarjeta border border-peligro bg-peligro-fondo px-4 py-3 text-cuerpo font-medium text-peligro"
          >
            {reporte.problemaDeRango}
          </p>
        ) : (
          <>
            <div
              className="grid gap-3.5"
              style={{
                gridTemplateColumns:
                  reporte.tarjetas.length > 3
                    ? "repeat(auto-fit, minmax(176px, 1fr))"
                    : `repeat(${reporte.tarjetas.length + (sumarEnLaFila ? 1 : 0)}, minmax(0, 1fr))`,
              }}
            >
              {reporte.tarjetas.map(({ clave, indice, ...tarjeta }, posicion) => {
                const abierto = editor?.tipo === "grafico" && editor.indice === indice;
                const editable = !esRango && indice >= 0;
                const grafico = editable ? graficosParaEditar(vista.preferencias)[indice] : undefined;
                const contenido = (
                  <TarjetaDeCifra
                    {...tarjeta}
                    editando={abierto}
                    menu={
                      editable ? (
                        <button
                          type="button"
                          data-foco={`grafico:${indice}`}
                          aria-label={`Editar el gráfico ${tarjeta.etiqueta}`}
                          aria-haspopup="dialog"
                          aria-expanded={abierto}
                          title="Editar gráfico"
                          onClick={() => setEditor(abierto ? null : { tipo: "grafico", indice })}
                          className={cn(
                            "-mt-1.5 -mr-2 grid size-7 flex-none place-items-center rounded-control border text-[15px] leading-none text-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento",
                            abierto ? "border-marca-media bg-marca-clara" : "border-transparent hover:border-grafico-neutro",
                          )}
                        >
                          ⋯
                        </button>
                      ) : null
                    }
                  />
                );
                // El contenedor es el mismo para todas las cifras (clave = su lugar en la lista): al cambiar la cifra del gráfico que se
                // está editando, el editor no se vuelve a montar y el foco se queda donde estaba.
                return (
                  <div key={indice >= 0 ? indice : clave} className="relative flex min-w-0 *:min-w-0 *:flex-1">
                    {CIFRAS_DE_VENTAS.has(clave) ? (
                      // Presentaciones, ventas y % por cobrar son de HU-REP-002: en modo dev se marcan aparte de las horas.
                      <SeccionHu hu="HU-REP-002" className="flex min-w-0 *:min-w-0 *:flex-1">
                        {contenido}
                      </SeccionHu>
                    ) : (
                      contenido
                    )}
                    {abierto && grafico && (
                      <EditorDeGrafico
                        grafico={grafico}
                        porCobrar={mostrarPorCobrar}
                        sePuedeQuitar={sePuedeQuitar(vista.preferencias, mostrarPorCobrar)}
                        alCambiar={(cambio) => cambiarVista(cambiarGrafico(vista.preferencias, indice, cambio))}
                        anclaje={posicion === 0 ? "izquierda" : "derecha"}
                        alSumar={!sumarEnLaFila && !esRango && sePuedeSumar(vista.preferencias) ? sumarUnGrafico : undefined}
                        alQuitar={() => {
                          cambiarVista(quitarGrafico(vista.preferencias, indice, mostrarPorCobrar));
                          cerrarEditor(reporte.tarjetas.length - 1 < 4 ? "sumar-grafico" : "editar-columnas");
                        }}
                        alCerrar={() => cerrarEditor(`grafico:${indice}`)}
                      />
                    )}
                  </div>
                );
              })}
              {sumarEnLaFila && (
                <button
                  type="button"
                  data-foco="sumar-grafico"
                  onClick={sumarUnGrafico}
                  className="grid place-items-center rounded-tarjeta border-[1.5px] border-dashed border-grafico-neutro text-cuerpo font-semibold text-marca-media focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento"
                >
                  + Sumar un gráfico
                </button>
              )}
            </div>

            <TablaDeReporte
              descripcion={reporte.tabla.descripcion}
              primeraColumna={reporte.tabla.primeraColumna}
              columnas={reporte.tabla.columnas}
              filas={reporte.tabla.filas}
              promedio={reporte.tabla.promedio}
              pie={reporte.tabla.columnas.some((c) => COLUMNAS_DEL_EMBUDO.has(c.clave)) ? PIE_DE_LAS_CIFRAS_NUEVAS : null}
              mensajeVacio="Todavía no hay colportores para mostrar acá."
            />
          </>
        )}
        {editor?.tipo === "columnas" && !esRango && (
          <EditorDeColumnas
            columnas={columnas}
            porCobrar={mostrarPorCobrar}
            alCambiar={(nuevas) => cambiarVista({ ...vista.preferencias, columnas: nuevas })}
            alRestablecer={() => cambiarVista({ ...vista.preferencias, columnas: [] })}
            alCerrar={() => cerrarEditor("editar-columnas")}
          />
        )}
      </div>
      {/* El aviso de «guardado» se anuncia al lector de pantalla y se queda hasta que se cierra o se cambia otra cosa (sin plazo). */}
      {vista.guardado.tipo === "guardado" && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-tarjeta bg-tinta px-4 py-2.5 text-chico text-superficie shadow-[0_10px_24px_rgba(14,26,43,0.25)]"
        >
          <span>Guardamos cómo ves Reportes. Solo cambia para vos.</span>
          <button
            type="button"
            onClick={vista.cerrarAviso}
            className="font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-superficie"
          >
            Cerrar
          </button>
        </div>
      )}
    </div>
  );
}
