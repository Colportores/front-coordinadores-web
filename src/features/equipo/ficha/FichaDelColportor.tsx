"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { AccionNoDisponible } from "@/components/AccionNoDisponible";
import { pestanaVisible } from "@/config/flags";
import type {
  AccionesFicha,
  ColportorDeFicha,
  FichaDelColportor as Ficha,
  OrigenDeFicha,
  PeriodoDeFicha,
  ResultadoFicha,
} from "@/datos/equipo/ficha/contrato";
import { diaYMes } from "@/lib/dias";
import { hrefAsignarZona } from "@/features/equipo/zonas/preseleccion";
import { ultimosDatosTexto } from "@/features/inicio/modelo";
import { textoDeBaja } from "@/lib/baja-de-cuenta";
import { useEnLinea } from "@/lib/en-linea";
import { fechaYHoraEnMontevideo } from "@/lib/momento";
import { cn } from "@/lib/utils";

import { MapaDeLaFicha } from "./MapaDeLaFicha";
import {
  chipsDe,
  finDeLaFicha,
  kpisDe,
  notaDelPeriodo,
  primerNombre,
  subtituloDe,
  type TonoDeChip,
} from "./modelo";
import { TablaDeActividad } from "./TablaDeActividad";

const CHIP: Record<TonoDeChip, string> = {
  jor: "border-exito/40 bg-exito-fondo text-exito",
  fin: "border-borde bg-superficie-suave text-tinta-2",
  sin: "border-alerta-punto bg-alerta-fondo text-alerta",
  baja: "border-peligro/30 bg-peligro-fondo text-peligro",
  sync: "border-borde bg-superficie text-tinta-suave",
};

const CLASE_ENLACE =
  "inline-flex min-h-9 items-center rounded-control border border-borde bg-superficie px-3.5 text-cuerpo font-semibold whitespace-nowrap text-marca-media hover:bg-fondo focus-visible:ring-[3px] focus-visible:ring-acento/50 focus-visible:outline-none";

function EnlaceDeFicha({
  pestana,
  children,
}: {
  pestana: "reportes" | "cuentas";
  children: string;
}) {
  if (!pestanaVisible(pestana))
    return (
      <AccionNoDisponible className={CLASE_ENLACE}>
        {children}
      </AccionNoDisponible>
    );
  return (
    <Link href={`/${pestana}`} className={CLASE_ENLACE}>
      {children}
    </Link>
  );
}

type Carga =
  | { tipo: "cargando" }
  | { tipo: "listo" }
  | { tipo: "sin-ficha" }
  | {
      tipo: "error";
      causa: "sin-conexion" | "error" | "rechazo";
      mensaje?: string;
    };

/**
 * Pide la ficha al abrirse y la guarda mientras se mira. Si más adelante falla por conexión, sigue mostrando lo último que llegó
 * (con su hora, vista 33 · F · 06) y se vuelve a pedir sola cuando vuelve la conexión. Una respuesta vieja nunca pisa a una nueva.
 */
function useFicha(colportor: ColportorDeFicha, acciones: AccionesFicha) {
  const [carga, setCarga] = useState<Carga>({ tipo: "cargando" });
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [desactualizada, setDesactualizada] = useState(false);
  const pedido = useRef(0);
  const tieneFicha = useRef(false);
  const enLinea = useEnLinea();
  const estabaEnLinea = useRef(enLinea);

  // Lo último que recibió: quien la abre puede armar `acciones` en cada render, y eso no tiene que volver a pedir la ficha.
  const ultimos = useRef({ acciones, colportor });
  useEffect(() => {
    ultimos.current = { acciones, colportor };
  });

  const pedir = useCallback(async (): Promise<ResultadoFicha> => {
    try {
      return await ultimos.current.acciones.obtenerFicha(ultimos.current.colportor);
    } catch {
      return { ok: false, causa: "sin-conexion" };
    }
  }, []);

  const aplicar = useCallback((resultado: ResultadoFicha) => {
    if (resultado.ok && resultado.ficha) {
      tieneFicha.current = true;
      setFicha(resultado.ficha);
      setDesactualizada(false);
      setCarga({ tipo: "listo" });
    } else if (resultado.ok) {
      tieneFicha.current = false;
      setFicha(null);
      setCarga({ tipo: "sin-ficha" });
    } else if (tieneFicha.current && resultado.causa === "sin-conexion") {
      // Lo último que llegó se sigue viendo, con su hora.
      setDesactualizada(true);
      setCarga({ tipo: "listo" });
    } else {
      setCarga({ tipo: "error", causa: resultado.causa, mensaje: resultado.mensaje });
    }
  }, []);

  /** Un pedido nuevo: la respuesta de uno anterior que llega tarde no lo pisa. */
  const pedirYAplicar = useCallback(
    (vigente: () => boolean = () => true) => {
      const numero = ++pedido.current;
      void pedir().then((resultado) => {
        if (numero === pedido.current && vigente()) aplicar(resultado);
      });
    },
    [pedir, aplicar],
  );

  const colportorId = colportor.id;
  useEffect(() => {
    // Arranca en «cargando». Pedir de nuevo solo si es otra persona; salir de la ficha descarta lo que todavía no llegó.
    let vigente = true;
    pedirYAplicar(() => vigente);
    return () => {
      vigente = false;
    };
  }, [colportorId, pedirYAplicar]);

  // Vuelve la conexión: se actualiza sola, sin tapar lo que ya se ve.
  useEffect(() => {
    if (enLinea && !estabaEnLinea.current && tieneFicha.current) pedirYAplicar();
    estabaEnLinea.current = enLinea;
  }, [enLinea, pedirYAplicar]);

  const reintentar = () => {
    setCarga({ tipo: "cargando" });
    pedirYAplicar();
  };

  return { carga, ficha, sinConexion: ficha !== null && (desactualizada || !enLinea), reintentar };
}

function Aviso({
  tono,
  simbolo,
  rol,
  children,
}: {
  tono: "info" | "off";
  simbolo: string;
  rol: "status" | "alert";
  children: ReactNode;
}) {
  return (
    <div
      role={rol}
      className={cn(
        "flex items-center gap-3 rounded-tarjeta border-[1.5px] border-l-[5px] bg-superficie px-3.5 py-2.5",
        tono === "info" ? "border-tinta-2" : "border-dashed border-tinta-suave",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "grid size-[22px] flex-none place-items-center rounded-full text-chico font-bold text-superficie",
          tono === "info" ? "bg-tinta-2" : "bg-tinta-suave",
        )}
      >
        {simbolo}
      </span>
      <p className="flex-1 text-nav leading-[1.45] text-tinta text-pretty">
        {children}
      </p>
    </div>
  );
}

function Esqueleto({ nombre }: { nombre: string }) {
  const bloque = "rounded-tarjeta bg-superficie-suave animate-pulse";
  return (
    <div
      role="status"
      aria-label="Cargando la ficha"
      className="flex min-h-0 flex-1 flex-col gap-3"
    >
      <span
        aria-hidden
        className={cn(bloque, "h-8 w-[180px] rounded-control")}
      />
      <div aria-hidden className="grid grid-cols-5 gap-3">
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={cn(bloque, "h-[86px]")} />
        ))}
      </div>
      <div
        aria-hidden
        className="grid min-h-[200px] flex-1 grid-cols-[minmax(0,600px)_minmax(0,1fr)] gap-3.5"
      >
        <span className={bloque} />
        <span className={bloque} />
      </div>
      <p className="text-cuerpo text-tinta-suave">
        Cargando la ficha de {nombre}…
      </p>
    </div>
  );
}

function Hero({
  simbolo,
  tono,
  titulo,
  texto,
  accion,
  rol,
}: {
  simbolo: string;
  tono: "marca" | "peligro";
  titulo: string;
  texto: string;
  accion?: ReactNode;
  /** El error se anuncia (`alert`, como el de Inicio). */
  rol?: "alert";
}) {
  return (
    <div role={rol} className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 rounded-tarjeta border border-borde bg-superficie p-10 text-center">
      <span
        aria-hidden
        className={cn(
          "grid size-16 place-items-center rounded-full text-[26px] font-bold",
          tono === "marca"
            ? "bg-marca-clara text-marca"
            : "bg-peligro-fondo text-peligro",
        )}
      >
        {simbolo}
      </span>
      <h3 className="max-w-[560px] font-serif text-[22px] font-semibold text-balance text-tinta">
        {titulo}
      </h3>
      <p className="max-w-[560px] text-nav leading-[1.5] text-tinta-2 text-pretty">
        {texto}
      </p>
      {accion}
    </div>
  );
}

const CLASE_PRIMARIO =
  "mt-1 inline-flex min-h-10 items-center rounded-control bg-marca px-[18px] text-nav font-semibold text-superficie hover:bg-marca-media focus-visible:ring-[3px] focus-visible:ring-acento/50 focus-visible:outline-none";

/** «hoy a las 14:20» o, si es de otro día, «el 22/10 a las 18:30» (hora de Montevideo). */
export function momentoDeLaFicha(
  iso: string,
  ahora: Date = new Date(),
): string {
  const completo = fechaYHoraEnMontevideo(iso, ahora);
  const hoy = fechaYHoraEnMontevideo(ahora.toISOString(), ahora);
  if (completo === null) return "la última vez";
  const [dia, hora] = completo.split(" a las ");
  return hoy?.startsWith(`${dia} `)
    ? `hoy a las ${hora}`
    : `el ${dia} a las ${hora}`;
}

/** Lo que dice el lugar del mapa cuando no hay zona que dibujar. */
function textoSinMapa(ficha: Ficha): string {
  if (!ficha.quitadoDeLaCampania) return "Todavía no tiene zona asignada.";
  if (ficha.ultimaZona?.eliminada)
    return `Su última zona, ${ficha.ultimaZona.nombre}, se dio de baja: ya no hay mapa que mostrar.`;
  return "No llegó a tener zona asignada.";
}

function CuerpoDeLaFicha({
  ficha,
  origen,
  sinConexion,
}: {
  ficha: Ficha;
  origen: OrigenDeFicha;
  sinConexion: boolean;
}) {
  const baja = ficha.cuentaDadaDeBaja;
  const quitado = ficha.quitadoDeLaCampania ?? null;
  const deBaja = baja !== null || quitado !== null;
  const fin = finDeLaFicha(ficha);
  // Equipo abre en «Esta semana»; Inicio, en «Campaña» (decisión de Cristian, 30/11, «33F · 02»). La ficha de quien se dio de baja
  // abre en «Campaña»: lo que importa es lo que dejó.
  const [elegido, elegir] = useState<PeriodoDeFicha | null>(null);
  const periodo: PeriodoDeFicha =
    elegido ?? (origen === "inicio" || deBaja ? "campania" : "semana");
  const datos = periodo === "campania" ? ficha.campania : ficha.semana;
  const kpis = kpisDe(periodo, datos, ficha.enLaCampaniaDesde);
  const nota = notaDelPeriodo(
    periodo,
    datos,
    ficha.nombreDeLaCampania,
    ficha.enLaCampaniaDesde,
    fin,
    quitado !== null,
  );
  const mapa = ficha.mapa;

  return (
    <>
      {deBaja && (
        <Aviso tono="info" simbolo="i" rol="status">
          {quitado &&
            `Se quitó a ${ficha.nombre} de la campaña el ${diaYMes(quitado.baja)}. `}
          {baja && `${textoDeBaja(ficha.nombre, baja)}. `}
          La ficha es de solo lectura: sus casas, visitas, ventas y cobros se
          conservan y siguen contando en Reportes y en Cuentas.
        </Aviso>
      )}
      {sinConexion && (
        <Aviso tono="off" simbolo="✕" rol="status">
          Sin conexión. Ves la ficha como estaba{" "}
          {momentoDeLaFicha(ficha.calculadaA)}. Se actualiza sola cuando vuelva
          la conexión.
        </Aviso>
      )}
      <div className="flex flex-wrap items-center gap-2.5">
        <div
          role="group"
          aria-label="Período"
          className="flex overflow-hidden rounded-control border border-borde bg-superficie"
        >
          {(
            [
              ["semana", "Esta semana"],
              ["campania", "Campaña"],
            ] as const
          ).map(([valor, etiqueta]) => (
            <button
              key={valor}
              type="button"
              aria-pressed={periodo === valor}
              onClick={() => elegir(valor)}
              className={cn(
                "inline-flex min-h-8 items-center border-r border-borde px-3.5 text-chico font-semibold last:border-r-0 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-acento",
                periodo === valor
                  ? "bg-marca text-superficie"
                  : "bg-superficie text-tinta-2 hover:bg-marca-clara",
              )}
            >
              {etiqueta}
            </button>
          ))}
        </div>
        <span className="text-chico text-tinta-suave">{nota}</span>
      </div>
      <dl className="grid grid-cols-5 gap-3">
        {kpis.map((k) => (
          <div
            key={k.clave}
            className="flex min-w-0 flex-col gap-0.5 rounded-tarjeta border border-borde bg-superficie px-3.5 py-[11px]"
          >
            <dt className="truncate text-etiqueta font-semibold tracking-etiqueta text-tinta-suave">
              {k.rotulo}
            </dt>
            <dd className="flex flex-wrap items-baseline gap-2 font-serif text-[26px] font-semibold text-marca">
              {k.valor}
              {k.cambio && (
                <span className="font-mono text-cuerpo font-normal whitespace-nowrap text-tinta">
                  {k.cambio}
                </span>
              )}
            </dd>
            <dd className="truncate text-mini text-tinta-suave" title={k.nota}>
              {k.nota}
            </dd>
          </div>
        ))}
      </dl>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,600px)_minmax(0,1fr)] gap-3.5">
        <MapaDeLaFicha
          key={`${mapa?.zona.id ?? "sin-zona"}`}
          mapa={mapa}
          textoSinMapa={textoSinMapa(ficha)}
          titulo={
            mapa
              ? deBaja
                ? `SU ÚLTIMA ZONA · ${mapa.zona.nombre.toUpperCase()}`
                : `SU ZONA · ${mapa.zona.nombre.toUpperCase()}`
              : "SU ZONA"
          }
          subtitulo={
            deBaja
              ? "cómo quedó cada casa al darse de baja"
              : "estado de cada casa en la campaña"
          }
        />
        <TablaDeActividad
          periodo={periodo}
          filas={datos.filas}
          diaDeBaja={fin}
        />
      </div>
    </>
  );
}

/**
 * La ficha de un colportor (vista 33 · F, HU-CAM-008, front-coordinadores-web#82): mapa de su zona, casas, visitas, presentaciones,
 * ventas y «% por cobrar», con enlaces a Reportes y a Cuentas. Se abre tocando su nombre en Equipo o en Inicio, en la misma área, con
 * «‹ Volver». Del cliente, solo la dirección de la casa que se toca. Pasa por cargando, error («Reintentar»), sin jornadas todavía,
 * sin conexión (lo último que llegó, con su hora) y la cuenta dada de baja (solo lectura).
 */
export function FichaDelColportor({
  colportor,
  origen,
  textoVolver,
  acciones,
  alVolver,
}: {
  colportor: ColportorDeFicha;
  origen: OrigenDeFicha;
  /** «‹ Volver a Equipo» (o «‹ Volver a Inicio»); lo escribe quien la abre. */
  textoVolver: string;
  acciones: AccionesFicha;
  alVolver: () => void;
}) {
  const { carga, ficha, sinConexion, reintentar } = useFicha(
    colportor,
    acciones,
  );
  const titulo = useRef<HTMLHeadingElement>(null);
  // «Reintentar» se desmonta al tocarlo: el foco pasa al título (con el nombre) y no cae al <body>.
  const alReintentar = () => {
    titulo.current?.focus();
    reintentar();
  };
  const lista = carga.tipo === "listo" && ficha !== null;
  const nombre = ficha?.nombre ?? colportor.nombre;
  const chips = ficha
    ? chipsDe(ficha, (iso) => ultimosDatosTexto(iso, ficha.calculadaA))
    : [];
  const primero = primerNombre(nombre);
  const sinZona = ficha !== null && ficha.mapa === null;

  // Al abrirse (y al terminar de cargar) el foco queda en el título: el lector de pantalla dice de quién es la ficha.
  const yaEnfocado = useRef(false);
  useEffect(() => {
    if (carga.tipo === "cargando" || yaEnfocado.current) return;
    yaEnfocado.current = true;
    titulo.current?.focus();
  }, [carga.tipo]);

  const enlaces = (
    <div className="flex flex-none items-center gap-2">
      {!(lista && ficha.sinJornadas && sinZona) && (
        <EnlaceDeFicha pestana="reportes">Ver en Reportes →</EnlaceDeFicha>
      )}
      <EnlaceDeFicha pestana="cuentas">Ver en Cuentas →</EnlaceDeFicha>
    </div>
  );

  return (
    <div
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-auto px-[22px] pt-4 pb-[18px]"
      aria-busy={carga.tipo === "cargando"}
    >
      <div className="flex items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-[3px]">
          <button
            type="button"
            onClick={alVolver}
            className="inline-flex min-h-6 w-fit items-center text-chico font-semibold text-marca-media focus-visible:ring-[3px] focus-visible:ring-acento/50 focus-visible:outline-none"
          >
            {textoVolver}
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              ref={titulo}
              tabIndex={-1}
              data-foco="titulo-ficha"
              className="font-serif text-2xl font-semibold wrap-anywhere text-tinta outline-none"
            >
              {nombre}
            </h2>
            {chips.map((c) => (
              <span
                key={c.texto}
                className={cn(
                  "rounded-pastilla border px-2.5 py-[3px] text-[11.5px] font-semibold whitespace-nowrap",
                  CHIP[c.tono],
                )}
              >
                {c.texto}
              </span>
            ))}
          </div>
          {ficha && (
            <p className="text-chico text-tinta-suave">{subtituloDe(ficha)}</p>
          )}
        </div>
        {enlaces}
      </div>

      {carga.tipo === "cargando" && <Esqueleto nombre={nombre} />}

      {carga.tipo === "error" && (
        <Hero
          simbolo="!"
          rol="alert"
          tono="peligro"
          titulo={`No pudimos traer la ficha de ${primero}`}
          texto={
            carga.causa === "rechazo" && carga.mensaje
              ? carga.mensaje
              : `Puede ser la conexión o el servidor. Lo que ${primero} ya cargó no se pierde: está guardado. Revisá la conexión y tocá «Reintentar».`
          }
          accion={
            <button
              type="button"
              onClick={alReintentar}
              className={cn(CLASE_PRIMARIO, "cursor-pointer")}
            >
              Reintentar
            </button>
          }
        />
      )}

      {carga.tipo === "sin-ficha" && (
        <Hero
          simbolo="◎"
          tono="marca"
          titulo={`${primero} ya no está en esta campaña`}
          texto="Su ficha ya no se puede abrir desde acá. Volvé y elegí a otra persona."
          accion={
            <button
              type="button"
              onClick={alVolver}
              className={cn(CLASE_PRIMARIO, "cursor-pointer")}
            >
              {textoVolver.replace("‹ ", "")}
            </button>
          }
        />
      )}

      {lista && ficha.sinJornadas && (
        <Hero
          simbolo="◎"
          tono="marca"
          titulo={
            ficha.quitadoDeLaCampania
              ? `${primero} no llegó a tener jornadas`
              : `${primero} todavía no tiene jornadas`
          }
          texto={
            ficha.quitadoDeLaCampania
              ? `Se quitó a ${nombre} de la campaña el ${diaYMes(ficha.quitadoDeLaCampania.baja)} antes de su primera jornada. La ficha es de solo lectura y no tiene mapa, casas, visitas, ventas ni cobranza que mostrar.`
              : sinZona
              ? `Cuando inicie su primera jornada vas a ver acá su mapa, sus casas, visitas, ventas y cobranza. Para que pueda salir a trabajar, primero asignale una zona.`
              : `Cuando inicie su primera jornada vas a ver acá su mapa, sus casas, visitas, ventas y cobranza.`
          }
          accion={
            sinZona && !ficha.cuentaDadaDeBaja && !ficha.quitadoDeLaCampania ? (
              pestanaVisible("ciudades") ? (
                <Link
                  href={hrefAsignarZona(ficha.id)}
                  className={CLASE_PRIMARIO}
                >
                  Asignar zona
                </Link>
              ) : (
                <AccionNoDisponible className={CLASE_PRIMARIO}>
                  Asignar zona
                </AccionNoDisponible>
              )
            ) : undefined
          }
        />
      )}

      {lista && !ficha.sinJornadas && (
        <CuerpoDeLaFicha
          ficha={ficha}
          origen={origen}
          sinConexion={sinConexion}
        />
      )}
    </div>
  );
}
