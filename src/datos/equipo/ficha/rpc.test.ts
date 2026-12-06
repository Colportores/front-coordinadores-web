import { describe, expect, it, vi } from "vitest";

import type { FuenteDatosZonas, CasaDeCiudad, ZonaDeCiudad } from "@/datos/equipo/zonas/contrato";
import type { FuenteDatosInicio, TableroDelDia } from "@/datos/inicio/contrato";
import { ErrorSupabase, type ClienteRpc } from "@/datos/supabase/cliente";
import { RespuestaInesperada } from "@/datos/supabase/respuesta";

import { crearFuenteFichaRpc } from "./rpc";

const CAMPANIA = "11111111-1111-4111-8111-111111111111";
const LUCIA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTRA = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ZONA = "22222222-2222-4222-8222-222222222222";
const CIUDAD = "33333333-3333-4333-8333-333333333333";
/** Martes 20/10/2026, 12:00 en Montevideo. */
const AHORA = new Date("2026-10-20T15:00:00.000Z");

type Respuestas = Record<string, unknown>;

/** Un cliente que contesta por nombre de RPC: el valor tal cual, o lo que tire si es una función o un error. */
function clienteCon(respuestas: Respuestas) {
  const llamarRpc = vi.fn<(nombre: string, argumentos: Record<string, unknown>) => Promise<unknown>>(async (nombre, argumentos) => {
    const respuesta = respuestas[nombre];
    if (typeof respuesta === "function") return (respuesta as (a: Record<string, unknown>) => unknown)(argumentos);
    if (respuesta instanceof Error) throw respuesta;
    return respuesta;
  });
  return { cliente: { llamarRpc } as unknown as ClienteRpc, llamarRpc };
}

const campanias = [{ id: CAMPANIA, nombre: "Primavera 2026", tipo: "VERANO", fecha_inicio: "2026-09-01", fecha_fin: "2026-12-19" }];

const inscripto = (sobre: Record<string, unknown> = {}) => ({
  colportor_id: LUCIA,
  nombre: "Lucía",
  apellido: "Fernández",
  ciudad_id: CIUDAD,
  ciudad_nombre: "Rivera",
  zona_id: ZONA,
  zona_nombre: "Centro",
  zona_desde: "2026-09-01",
  zona_desde_inicial: false,
  zonas_anteriores: [],
  casas_registradas: 212,
  ...sobre,
});

const venta = (periodo: string, sobre: Record<string, unknown> = {}) => ({
  periodo_inicio: periodo,
  periodo_fin: periodo,
  ciudad_id: CIUDAD,
  colportor_id: LUCIA,
  ventas: 0,
  monto_total: 0,
  presentaciones: 0,
  visitas: 0,
  casas: 0,
  cobrado: null,
  ...sobre,
});
const hora = (periodo: string, horas: number, jornadas = 1) => ({ periodo_inicio: periodo, colportor_id: LUCIA, horas, jornadas });

const zona = { id: ZONA, nombre: "Centro" } as ZonaDeCiudad;
const casa = (id: string, estado: CasaDeCiudad["estado"], zonaIds = [ZONA]): CasaDeCiudad => ({ id, lon: -55.5, lat: -30.9, tipo: "CASA", estado, zonaIds });

function zonas(casas: CasaDeCiudad[] = [casa("c1", "VENTA_COMPLETA"), casa("c2", "SIN_VISITA"), casa("c3", "RECHAZO", ["otra"])]) {
  const casasDeLaCiudad = vi.fn(async () => casas);
  const fuente = {
    obtenerZonas: vi.fn(async () => ({ campaniaId: CAMPANIA, campania: "Primavera 2026", ciudades: [{ id: "cc", catalogoId: "cat", nombre: "Rivera", centro: { lon: -55.5, lat: -30.9 }, zoom: 13, zonas: [zona, { ...zona, id: "otra" }], colportores: [] }] })),
    casasDeLaCiudad,
  } as unknown as FuenteDatosZonas;
  return { fuente, casasDeLaCiudad };
}

function inicio(estado: TableroDelDia["ciudades"][number]["colportores"][number]["estado"] = "en-jornada") {
  return {
    obtenerTablero: vi.fn(async () => ({
      ciudades: [
        {
          id: CIUDAD,
          nombre: "Rivera",
          departamento: "Rivera",
          colportores: [{ id: LUCIA, nombre: "Lucía Fernández", estado, horas: 3, presentaciones: 1, ventas: 1, montoCentavos: 100, ultimoPushAt: "2026-10-20T14:48:00.000Z" }],
        },
      ],
      sinZona: [],
    })),
  } as unknown as FuenteDatosInicio;
}

const semanasS6S7S8 = [
  venta("2026-10-05", { ventas: 9, monto_total: 2015000, presentaciones: 30, visitas: 77, casas: 59, cobrado: 1500000 }),
  venta("2026-10-12", { ventas: 9, monto_total: 2140000, presentaciones: 29, visitas: 81, casas: 64, cobrado: 1670000 }),
  venta("2026-10-19", { ventas: 5, monto_total: 1175000, presentaciones: 12, visitas: 40, casas: 33 }),
];

function respuestasBase(sobre: Respuestas = {}): Respuestas {
  return {
    campanias_del_coordinador: campanias,
    zonas_por_colportor: [inscripto(), inscripto({ colportor_id: OTRA, nombre: "Bruno", apellido: "Techera" })],
    ventas_por_ciudad_y_colportor: ({ p_agrupar }: Record<string, unknown>) =>
      p_agrupar === "semana" ? semanasS6S7S8 : [venta("2026-10-20", { ventas: 2, monto_total: 460000, presentaciones: 5, visitas: 14, casas: 14 }), venta("2026-10-19", { ventas: 3, monto_total: 715000, presentaciones: 7, visitas: 19, casas: 19 })],
    horas_por_ciudad_y_colportor: ({ p_agrupar }: Record<string, unknown>) =>
      p_agrupar === "semana" ? [hora("2026-10-05", 28.4), hora("2026-10-12", 27.1), hora("2026-10-19", 9.3)] : [hora("2026-10-20", 3.5), hora("2026-10-19", 5.8)],
    ...sobre,
  };
}

function crear(respuestas: Respuestas, { z = zonas().fuente, i = inicio() }: { z?: FuenteDatosZonas; i?: FuenteDatosInicio } = {}) {
  const { cliente, llamarRpc } = clienteCon(respuestas);
  const fuente = crearFuenteFichaRpc(cliente, { campaniaElegida: async () => CAMPANIA, zonas: z, inicio: i, ahora: () => AHORA });
  return { fuente, llamarRpc };
}

describe("la ficha del colportor contra las RPC", () => {
  it("pide las cifras de ese colportor solo, por semana desde el inicio y por día los últimos siete", async () => {
    const { fuente, llamarRpc } = crear(respuestasBase());

    await fuente.obtenerFicha({ id: LUCIA, nombre: "Lucía Fernández" });

    const pedidos = llamarRpc.mock.calls.filter(([n]) => n === "ventas_por_ciudad_y_colportor" || n === "horas_por_ciudad_y_colportor");
    expect(pedidos).toHaveLength(4);
    for (const [, args] of pedidos) expect(args).toMatchObject({ p_campania_id: CAMPANIA, p_hasta: "2026-10-20", p_ciudad_id: null, p_colportor_ids: [LUCIA] });
    expect(pedidos.map(([n, a]) => [n, a.p_agrupar, a.p_desde])).toEqual(
      expect.arrayContaining([
        ["ventas_por_ciudad_y_colportor", "semana", "2026-09-01"],
        ["horas_por_ciudad_y_colportor", "semana", "2026-09-01"],
        ["ventas_por_ciudad_y_colportor", "dia", "2026-10-13"],
        ["horas_por_ciudad_y_colportor", "dia", "2026-10-13"],
      ]),
    );
  });

  it("«Esta semana» es la última semana COMPLETA contra la anterior; la que sigue en curso se nombra aparte", async () => {
    const { fuente } = crear(respuestasBase());

    const ficha = await fuente.obtenerFicha({ id: LUCIA, nombre: "Lucía Fernández" });

    expect(ficha?.semana.semana).toEqual({ numero: 7, desde: "2026-10-12", hasta: "2026-10-17", enCurso: false, actual: 8 });
    expect(ficha?.semana.cifras).toMatchObject({
      casasVisitadas: 64,
      casasEnLaZona: 2,
      visitas: 81,
      presentaciones: 29,
      ventas: 9,
      montoPesos: 21400,
      porCobrarPesos: 4700,
      porCobrarPorcentaje: 22,
      anterior: { casasVisitadas: 59, visitas: 77, presentaciones: 30, ventas: 9, porCobrarPorcentaje: 26 },
    });
  });

  it("«Campaña» suma las semanas; las casas visitadas son las de su zona que ya no están en «Sin visita»", async () => {
    const { fuente } = crear(respuestasBase());

    const ficha = await fuente.obtenerFicha({ id: LUCIA, nombre: "Lucía Fernández" });

    expect(ficha?.campania.cifras).toMatchObject({ casasVisitadas: 1, casasEnLaZona: 2, visitas: 198, presentaciones: 71, ventas: 23, montoPesos: 53300, anterior: null });
    // La tabla va de la semana más nueva a la más vieja, con las semanas sin fila en cero.
    expect(ficha?.campania.filas.map((f) => [f.semana, f.desde, f.enCurso])).toEqual([
      [8, "2026-10-19", true],
      [7, "2026-10-12", false],
      [6, "2026-10-05", false],
      [5, "2026-09-28", false],
      [4, "2026-09-21", false],
      [3, "2026-09-14", false],
      [2, "2026-09-07", false],
      [1, "2026-08-31", false],
    ]);
    const s5 = ficha?.campania.filas[3];
    expect(s5).toMatchObject({ sinJornada: true, horas: null, ventas: 0 });
  });

  it("junta la primera semana por su lunes aunque la RPC la marque desde el primer día", async () => {
    const respuestas = respuestasBase({
      ventas_por_ciudad_y_colportor: ({ p_agrupar }: Record<string, unknown>) => (p_agrupar === "semana" ? [venta("2026-09-01", { ventas: 4, visitas: 10, casas: 8, monto_total: 100000 })] : []),
      horas_por_ciudad_y_colportor: () => [],
    });
    const { fuente } = crear(respuestas);

    const ficha = await fuente.obtenerFicha({ id: LUCIA, nombre: "Lucía Fernández" });

    expect(ficha?.campania.filas.at(-1)).toMatchObject({ semana: 1, desde: "2026-08-31", ventas: 4, casas: 8 });
  });

  it("las últimas jornadas: hoy primero, sin domingos; un día sin fila es un día sin jornada", async () => {
    const { fuente } = crear(respuestasBase());

    const ficha = await fuente.obtenerFicha({ id: LUCIA, nombre: "Lucía Fernández" });

    expect(ficha?.semana.filas.map((f) => [f.desde, f.enCurso, f.sinJornada])).toEqual([
      ["2026-10-20", true, false],
      ["2026-10-19", false, false],
      ["2026-10-17", false, true],
      ["2026-10-16", false, true],
      ["2026-10-15", false, true],
      ["2026-10-14", false, true],
      ["2026-10-13", false, true],
    ]);
    expect(ficha?.semana.filas[0]).toMatchObject({ horas: 3.5, casas: 14, presentaciones: 5, ventas: 2, montoPesos: 4600 });
  });

  it("lo cobrado es V2: sin cobros no hay «% por cobrar» ni cifra inventada", async () => {
    const respuestas = respuestasBase({
      ventas_por_ciudad_y_colportor: ({ p_agrupar }: Record<string, unknown>) => (p_agrupar === "semana" ? [venta("2026-10-12", { ventas: 9, monto_total: 2140000 })] : []),
    });
    const { fuente } = crear(respuestas);

    const ficha = await fuente.obtenerFicha({ id: LUCIA, nombre: "Lucía Fernández" });

    expect(ficha?.semana.cifras).toMatchObject({ porCobrarPesos: null, porCobrarPorcentaje: null });
    expect(ficha?.campania.cifras).toMatchObject({ porCobrarPesos: null, porCobrarPorcentaje: null });
  });

  it("arma la zona con sus casas (solo las de ella), la ciudad, el estado de hoy y la última sincronización", async () => {
    const { fuente: z, casasDeLaCiudad } = zonas();
    const { fuente } = crear(respuestasBase(), { z });

    const ficha = await fuente.obtenerFicha({ id: LUCIA, nombre: "Lucía Fernández" });

    expect(casasDeLaCiudad).toHaveBeenCalledWith(CAMPANIA, "cc");
    expect(ficha?.mapa?.casas.map((c) => c.id)).toEqual(["c1", "c2"]);
    expect(ficha?.mapa?.zona.id).toBe(ZONA);
    expect(ficha?.mapa?.ciudad.zonas).toHaveLength(1);
    expect(ficha?.mapa?.zonaDesde).toBe("2026-09-01");
    expect(ficha).toMatchObject({
      id: LUCIA,
      nombre: "Lucía Fernández",
      ciudad: "Rivera",
      departamento: "Rivera",
      nombreDeLaCampania: "Primavera 2026",
      enLaCampaniaDesde: "2026-09-01",
      estadoDeJornada: "en-jornada",
      ultimoPushAt: "2026-10-20T14:48:00.000Z",
      cuentaDadaDeBaja: null,
      sinJornadas: false,
      calculadaA: AHORA.toISOString(),
    });
  });

  it("sin zona no hay mapa, y sin nada de jornadas es la ficha «todavía no tiene jornadas»", async () => {
    const respuestas = respuestasBase({
      zonas_por_colportor: [inscripto({ zona_id: null, zona_nombre: null, zona_desde: null, ciudad_id: null, ciudad_nombre: null })],
      ventas_por_ciudad_y_colportor: [],
      horas_por_ciudad_y_colportor: [],
    });
    const { fuente } = crear(respuestas, { i: inicio("sin-iniciar") });

    const ficha = await fuente.obtenerFicha({ id: LUCIA, nombre: "Lucía Fernández" });

    expect(ficha).toMatchObject({ mapa: null, sinJornadas: true, ciudad: null, estadoDeJornada: "sin-iniciar" });
    expect(ficha?.semana.cifras).toMatchObject({ casasEnLaZona: null, ventas: 0 });
  });

  it("la cuenta dada de baja viaja con quién la dio y cuándo", async () => {
    const respuestas = respuestasBase({
      zonas_por_colportor: [inscripto({ cuenta_dada_de_baja_en: "2026-10-13T15:00:00+00:00", cuenta_dada_de_baja_origen: "ADMIN" })],
    });
    const { fuente } = crear(respuestas);

    const ficha = await fuente.obtenerFicha({ id: LUCIA, nombre: "Lucía Fernández" });

    expect(ficha?.cuentaDadaDeBaja).toEqual({ origen: "ADMIN", en: "2026-10-13" });
  });

  it("quien ya no figura entre los inscriptos no tiene ficha", async () => {
    const { fuente } = crear(respuestasBase({ zonas_por_colportor: [inscripto({ colportor_id: OTRA })] }));

    expect(await fuente.obtenerFicha({ id: LUCIA, nombre: "Lucía Fernández" })).toBeNull();
  });

  it("sin campaña, con la campaña ya terminada o por empezar, no hay ficha", async () => {
    expect(await crear(respuestasBase({ campanias_del_coordinador: [] })).fuente.obtenerFicha({ id: LUCIA, nombre: "L" })).toBeNull();
    const terminada = crear(respuestasBase({ ventas_por_ciudad_y_colportor: new ErrorSupabase("terminó", 400, "CZ011") }));
    expect(await terminada.fuente.obtenerFicha({ id: LUCIA, nombre: "L" })).toBeNull();
    const porEmpezar = crear(respuestasBase({ campanias_del_coordinador: [{ ...campanias[0], fecha_inicio: "2026-11-01" }] }));
    expect(await porEmpezar.fuente.obtenerFicha({ id: LUCIA, nombre: "L" })).toBeNull();
    expect(porEmpezar.llamarRpc).toHaveBeenCalledTimes(1);
  });

  it("una falla nunca se toma por «sin ficha»: sale como excepción", async () => {
    const caida = crear(respuestasBase({ horas_por_ciudad_y_colportor: new ErrorSupabase("caído", 503) }));
    await expect(caida.fuente.obtenerFicha({ id: LUCIA, nombre: "L" })).rejects.toThrow("caído");

    const sinPermiso = crear(respuestasBase({ zonas_por_colportor: new ErrorSupabase("Solo el coordinador", 403, "42501") }));
    await expect(sinPermiso.fuente.obtenerFicha({ id: LUCIA, nombre: "L" })).rejects.toMatchObject({ codigo: "42501" });

    const rara = crear(respuestasBase({ ventas_por_ciudad_y_colportor: () => [{ ...venta("2026-10-12"), visitas: "muchas" }] }));
    await expect(rara.fuente.obtenerFicha({ id: LUCIA, nombre: "L" })).rejects.toBeInstanceOf(RespuestaInesperada);
  });

  it("una campaña de más de un año se mira por su último año", async () => {
    const { fuente, llamarRpc } = crear(respuestasBase({ campanias_del_coordinador: [{ ...campanias[0], fecha_inicio: "2024-01-01", fecha_fin: null }] }));

    await fuente.obtenerFicha({ id: LUCIA, nombre: "L" });

    const semanal = llamarRpc.mock.calls.find(([n, a]) => n === "ventas_por_ciudad_y_colportor" && a.p_agrupar === "semana");
    expect(semanal?.[1].p_desde).toBe("2025-10-20");
  });

  it("quien cambió de ciudad a mitad de semana (una fila por ciudad) suma las filas, no las pisa", async () => {
    const OTRA_CIUDAD = "44444444-4444-4444-8444-444444444444";
    const respuestas = respuestasBase({
      ventas_por_ciudad_y_colportor: ({ p_agrupar }: Record<string, unknown>) =>
        p_agrupar === "semana"
          ? [
              venta("2026-10-12", { ventas: 4, monto_total: 1000000, presentaciones: 10, visitas: 30, casas: 25, cobrado: 400000 }),
              venta("2026-10-12", { ciudad_id: OTRA_CIUDAD, ventas: 9, monto_total: 2000000, presentaciones: 12, visitas: 20, casas: 15, cobrado: 100000 }),
            ]
          : [venta("2026-10-20", { ventas: 1, visitas: 3, casas: 3, monto_total: 100000 }), venta("2026-10-20", { ciudad_id: OTRA_CIUDAD, ventas: 2, visitas: 4, casas: 4, monto_total: 200000 })],
      horas_por_ciudad_y_colportor: ({ p_agrupar }: Record<string, unknown>) =>
        p_agrupar === "semana" ? [hora("2026-10-12", 10), hora("2026-10-12", 7.5)] : [hora("2026-10-20", 2), hora("2026-10-20", 1.5)],
    });
    const { fuente } = crear(respuestas);

    const ficha = await fuente.obtenerFicha({ id: LUCIA, nombre: "Lucía Fernández" });

    expect(ficha?.semana.cifras).toMatchObject({ ventas: 13, visitas: 50, casasVisitadas: 40, presentaciones: 22, montoPesos: 30000, porCobrarPesos: 25000 });
    expect(ficha?.campania.filas.find((f) => f.semana === 7)).toMatchObject({ horas: 17.5, ventas: 13, casas: 40 });
    expect(ficha?.semana.filas[0]).toMatchObject({ horas: 3.5, ventas: 3, casas: 7, montoPesos: 3000 });
  });
});
