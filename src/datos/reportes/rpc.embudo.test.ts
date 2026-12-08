import { describe, expect, it, vi } from "vitest";

import { SIN_PREFERENCIAS } from "@/datos/reportes/preferencias";
import { crearFuenteReportesRpc } from "@/datos/reportes/rpc";
import { ErrorSupabase, type ClienteRpc } from "@/datos/supabase/cliente";
import { RespuestaInesperada } from "@/datos/supabase/respuesta";

/**
 * Las cifras nuevas de Reportes (vista 32 · K, HU-REP-002, backend-supabase 0215): visitas, casas, % de rechazo, % de «no contesta» y
 * libros bonificables, que la base cuenta por período (no se arman sumando días), y cómo ve Reportes cada coordinador (0212).
 */

const CAMPANIA = "11111111-1111-4111-8111-111111111111";
const RIVERA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const sinElegir = async () => null;
const hoy = () => new Date("2026-10-21T13:00:00Z");

const filaDeHoras = (extra: Record<string, unknown> = {}) => ({
  periodo_inicio: "2026-10-20",
  periodo_fin: "2026-10-20",
  ciudad_id: RIVERA,
  ciudad_nombre: "Rivera",
  colportor_id: "u-1",
  nombre: "Lucía",
  apellido: "Fernández",
  horas: 4.5,
  jornadas: 1,
  dias_trabajados: 1,
  jornadas_acompaniadas: 0,
  en_curso: false,
  horas_anterior: 0,
  jornadas_anterior: 0,
  ...extra,
});

/** Una fila de `ventas_por_ciudad_y_colportor()` con las cinco columnas de la 0215 al final. */
const filaDeVentas = (extra: Record<string, unknown> = {}) => ({
  periodo_inicio: "2026-10-20",
  periodo_fin: "2026-10-20",
  ciudad_id: RIVERA,
  ciudad_nombre: "Rivera",
  colportor_id: "u-1",
  nombre: "Lucía",
  apellido: "Fernández",
  ventas: 2,
  monto_total: 380000,
  presentaciones: 7,
  en_curso: false,
  ventas_anterior: 0,
  monto_anterior: 0,
  presentaciones_anterior: 0,
  cobrado: null,
  cobrado_anterior: null,
  visitas: 12,
  casas: 10,
  porcentajeRechazo: 20,
  porcentajeNoContesta: 30.5,
  bonificables: 3,
  ...extra,
});

function clienteCon(ventas: (a: Record<string, unknown>) => unknown[], extra: Record<string, unknown> = {}) {
  const llamarRpc = vi.fn(async (nombre: string, argumentos: Record<string, unknown>) => {
    if (nombre in extra) {
      const respuesta = extra[nombre];
      if (respuesta instanceof Error) throw respuesta;
      return typeof respuesta === "function" ? (respuesta as (a: Record<string, unknown>) => unknown)(argumentos) : respuesta;
    }
    if (nombre === "campanias_del_coordinador") return [{ id: CAMPANIA, nombre: "Primavera", fecha_inicio: "2026-09-01", fecha_fin: null }];
    if (nombre === "ciudades_de_campania") return [{ campania_ciudad_id: "cc-1", ciudad_id: RIVERA, nombre: "Rivera", departamento: "Rivera" }];
    if (nombre === "horas_por_ciudad_y_colportor") return [filaDeHoras({ periodo_inicio: "2026-10-19" }), filaDeHoras()];
    if (nombre === "ventas_por_ciudad_y_colportor") return ventas(argumentos);
    if (nombre === "zonas_por_colportor") return [];
    throw new Error(`Sin respuesta preparada para ${nombre}`);
  });
  return { cliente: { llamarRpc } as unknown as ClienteRpc, llamarRpc };
}

const colportor = async (cliente: ClienteRpc) => (await crearFuenteReportesRpc(cliente, sinElegir, hoy).obtenerHoras())!.ciudades[0].colportores[0];

describe("fuente de Reportes · las cifras del embudo (0215)", () => {
  it("pide las ventas por día, por semana y por mes: las casas y los porcentajes no se arman sumando días", async () => {
    const { cliente, llamarRpc } = clienteCon(() => []);

    await colportor(cliente);

    const agrupaciones = llamarRpc.mock.calls.filter(([n]) => n === "ventas_por_ciudad_y_colportor").map(([, a]) => a.p_agrupar);
    expect(agrupaciones.sort()).toEqual(["dia", "mes", "semana"]);
  });

  it("guarda el embudo de cada día, semana (clave: su lunes) y mes (clave: su día 1); los porcentajes vuelven a ser casas", async () => {
    const { cliente } = clienteCon((a) => {
      if (a.p_agrupar === "dia") return [filaDeVentas()];
      if (a.p_agrupar === "semana") return [filaDeVentas({ periodo_inicio: "2026-10-19", periodo_fin: "2026-10-25", visitas: 40, casas: 30, porcentajeRechazo: 33.3, porcentajeNoContesta: 10, bonificables: 9 })];
      return [filaDeVentas({ periodo_inicio: "2026-10-01", periodo_fin: "2026-10-31", visitas: 90, casas: 60, porcentajeRechazo: null, porcentajeNoContesta: 0, bonificables: 20 })];
    });

    const lucia = await colportor(cliente);

    expect(lucia.embudoPorDia?.["2026-10-20"]).toEqual({ visitas: 12, casas: 10, rechazadas: 2, noContestan: 3, bonificables: 3 });
    expect(lucia.embudoPorSemana?.["2026-10-19"]).toEqual({ visitas: 40, casas: 30, rechazadas: 10, noContestan: 3, bonificables: 9 });
    expect(lucia.embudoPorMes?.["2026-10-01"]).toEqual({ visitas: 90, casas: 60, rechazadas: 0, noContestan: 0, bonificables: 20 });
  });

  it("un día con horas y sin visitas es un día de ceros (no «sin datos»); sus porcentajes salen sin casas", async () => {
    const { cliente } = clienteCon((a) => (a.p_agrupar === "dia" ? [filaDeVentas({ periodo_inicio: "2026-10-20" })] : []));

    const lucia = await colportor(cliente);

    // El 19/10 tuvo horas y la base no trae visitas ese día.
    expect(lucia.embudoPorDia?.["2026-10-19"]).toEqual({ visitas: 0, casas: 0, rechazadas: 0, noContestan: 0, bonificables: 0 });
    expect(lucia.embudoPorSemana?.["2026-10-19"]).toEqual({ visitas: 0, casas: 0, rechazadas: 0, noContestan: 0, bonificables: 0 });
    expect(lucia.embudoPorMes?.["2026-10-01"]).toEqual({ visitas: 0, casas: 0, rechazadas: 0, noContestan: 0, bonificables: 0 });
  });

  it("un colportor que solo tiene visitas (rechazos, sin ventas) figura igual, con su embudo", async () => {
    const { cliente } = clienteCon(
      (a) =>
        a.p_agrupar === "dia"
          ? [filaDeVentas({ colportor_id: "u-5", nombre: "Ana", apellido: "Zapata", ventas: 0, monto_total: 0, presentaciones: 0, visitas: 4, casas: 4, porcentajeRechazo: 100, porcentajeNoContesta: 0, bonificables: 0 })]
          : [],
      { horas_por_ciudad_y_colportor: [] },
    );

    const datos = await crearFuenteReportesRpc(cliente, sinElegir, hoy).obtenerHoras();
    const ana = datos!.ciudades[0].colportores[0];

    expect(ana.nombre).toBe("Ana Zapata");
    expect(ana.embudoPorDia?.["2026-10-20"]).toEqual({ visitas: 4, casas: 4, rechazadas: 4, noContestan: 0, bonificables: 0 });
    expect(ana.ventasPorDia).toEqual({});
  });

  it("una base sin la 0215 (sin las columnas nuevas) no inventa nada: el panel muestra «—», no ceros", async () => {
    const vieja = filaDeVentas();
    for (const campo of ["visitas", "casas", "porcentajeRechazo", "porcentajeNoContesta", "bonificables"]) delete (vieja as Record<string, unknown>)[campo];
    const { cliente } = clienteCon(() => [vieja]);

    const lucia = await colportor(cliente);

    expect(lucia).not.toHaveProperty("embudoPorDia");
    expect(lucia).not.toHaveProperty("embudoPorSemana");
    expect(lucia.ventasPorDia["2026-10-20"].ventas).toBe(2);
  });

  it("un porcentaje que no es un número ni null es una respuesta que el panel no entiende, no datos a medias", async () => {
    const { cliente } = clienteCon(() => [filaDeVentas({ porcentajeRechazo: "veinte" })]);

    await expect(colportor(cliente)).rejects.toBeInstanceOf(RespuestaInesperada);
  });

  it("una semana pedida en dos tramos (la campaña pasa de un año) no se cuenta dos veces", async () => {
    const { cliente } = clienteCon(
      (a) => (a.p_agrupar === "semana" ? [filaDeVentas({ periodo_inicio: "2026-10-19", visitas: 8, casas: 6, porcentajeRechazo: 50, porcentajeNoContesta: 0, bonificables: 1 })] : []),
      { campanias_del_coordinador: [{ id: CAMPANIA, nombre: "Larga", fecha_inicio: "2025-09-01", fecha_fin: null }] },
    );

    const lucia = await colportor(cliente);

    // Cada tramo trae la misma semana con las mismas cifras: queda una.
    expect(lucia.embudoPorSemana?.["2026-10-19"]).toEqual({ visitas: 8, casas: 6, rechazadas: 3, noContestan: 0, bonificables: 1 });
  });
});

describe("fuente de Reportes · cómo ve Reportes cada coordinador (0212 y 0223)", () => {
  const guardadas = { columnas: ["pc"], graficos: [], mostrar_promedio_del_grupo: false };

  it("lee las columnas, los gráficos y el promedio de quien llama", async () => {
    const { cliente, llamarRpc } = clienteCon(() => [], {
      preferencias_de_reporte: [
        {
          columnas: ["porCobrar", "visitas"],
          graficos: [{ cifra: "porcentajeRechazo", tipo: "linea", periodo: "ultimas_8" }],
          actualizado_en: "2026-11-30T10:00:00Z",
          mostrar_promedio_del_grupo: true,
        },
      ],
    });

    const preferencias = await crearFuenteReportesRpc(cliente, sinElegir, hoy).obtenerPreferencias();

    expect(preferencias).toEqual({
      columnas: ["porCobrar", "visitas"],
      graficos: [{ cifra: "porcentajeRechazo", tipo: "linea", periodo: "ultimas_8" }],
      mostrarPromedio: true,
    });
    expect(llamarRpc).toHaveBeenCalledWith("preferencias_de_reporte", {});
  });

  it("sin elegir (graficos null) y «ninguno» (graficos []) se leen distinto", async () => {
    const sinElegirGraficos = clienteCon(() => [], {
      preferencias_de_reporte: [{ columnas: [], graficos: null, actualizado_en: null, mostrar_promedio_del_grupo: false }],
    });
    const ninguno = clienteCon(() => [], {
      preferencias_de_reporte: [{ columnas: [], graficos: [], actualizado_en: "2026-12-06T10:00:00Z", mostrar_promedio_del_grupo: false }],
    });

    expect(await crearFuenteReportesRpc(sinElegirGraficos.cliente, sinElegir, hoy).obtenerPreferencias()).toEqual({ columnas: [], graficos: null, mostrarPromedio: false });
    expect(await crearFuenteReportesRpc(ninguno.cliente, sinElegir, hoy).obtenerPreferencias()).toEqual({ columnas: [], graficos: [], mostrarPromedio: false });
  });

  it("una base sin la 0223 (no trae el promedio, y su [] quería decir «los de todos») no se lee a medias: falla y la página avisa", async () => {
    const { cliente } = clienteCon(() => [], { preferencias_de_reporte: [{ columnas: [], graficos: [], actualizado_en: null }] });

    await expect(crearFuenteReportesRpc(cliente, sinElegir, hoy).obtenerPreferencias()).rejects.toBeInstanceOf(RespuestaInesperada);
  });

  it("una elección guardada que el panel no conoce no se muestra a medias: falla y la página avisa", async () => {
    const { cliente } = clienteCon(() => [], { preferencias_de_reporte: [{ ...guardadas, actualizado_en: null }] });

    await expect(crearFuenteReportesRpc(cliente, sinElegir, hoy).obtenerPreferencias()).rejects.toBeInstanceOf(RespuestaInesperada);
  });

  it("guarda las columnas, los gráficos y el promedio enteros y devuelve lo que guardó la base", async () => {
    const preferencias = {
      columnas: ["visitas" as const, "horas" as const],
      graficos: [{ cifra: "ventas" as const, tipo: "barras" as const, periodo: "ultimas_12" as const }],
      mostrarPromedio: true,
    };
    const { cliente, llamarRpc } = clienteCon(() => [], {
      guardar_preferencias_reporte: [
        { columnas: preferencias.columnas, graficos: preferencias.graficos, actualizado_en: "2026-11-30T10:00:00Z", mostrar_promedio_del_grupo: true },
      ],
    });

    const resultado = await crearFuenteReportesRpc(cliente, sinElegir, hoy).guardarPreferencias(preferencias);

    expect(resultado).toEqual({ ok: true, preferencias });
    expect(llamarRpc).toHaveBeenCalledWith("guardar_preferencias_reporte", {
      p_columnas: ["visitas", "horas"],
      p_graficos: preferencias.graficos,
      p_mostrar_promedio_del_grupo: true,
    });
  });

  it("«ninguno» (graficos []) se guarda como [] y no como null, y el promedio viaja aparte", async () => {
    const { cliente, llamarRpc } = clienteCon(() => [], {
      guardar_preferencias_reporte: [{ columnas: [], graficos: [], actualizado_en: "2026-12-06T10:00:00Z", mostrar_promedio_del_grupo: true }],
    });

    const resultado = await crearFuenteReportesRpc(cliente, sinElegir, hoy).guardarPreferencias({ columnas: [], graficos: [], mostrarPromedio: true });

    expect(resultado).toEqual({ ok: true, preferencias: { columnas: [], graficos: [], mostrarPromedio: true } });
    expect(llamarRpc).toHaveBeenCalledWith("guardar_preferencias_reporte", { p_columnas: [], p_graficos: [], p_mostrar_promedio_del_grupo: true });
  });

  it("«Restablecer» guarda [], null y false (la fila queda vacía, no se borra)", async () => {
    const { cliente, llamarRpc } = clienteCon(() => [], {
      guardar_preferencias_reporte: [{ columnas: [], graficos: null, actualizado_en: "2026-11-30T10:00:00Z", mostrar_promedio_del_grupo: false }],
    });

    expect(await crearFuenteReportesRpc(cliente, sinElegir, hoy).guardarPreferencias(SIN_PREFERENCIAS)).toEqual({ ok: true, preferencias: SIN_PREFERENCIAS });
    expect(llamarRpc).toHaveBeenCalledWith("guardar_preferencias_reporte", { p_columnas: [], p_graficos: null, p_mostrar_promedio_del_grupo: false });
  });

  it("una elección que la base rechazaría no sale del panel", async () => {
    const { cliente, llamarRpc } = clienteCon(() => []);

    const resultado = await crearFuenteReportesRpc(cliente, sinElegir, hoy).guardarPreferencias({ columnas: ["horas", "horas"], graficos: [], mostrarPromedio: false });

    expect(resultado).toMatchObject({ ok: false, causa: "rechazado" });
    expect(llamarRpc).not.toHaveBeenCalledWith("guardar_preferencias_reporte", expect.anything());
  });

  it.each([
    ["sin red", new ErrorSupabase("fetch failed", 0), { ok: false, causa: "sin-conexion" }],
    ["el servicio cae (5xx)", new ErrorSupabase("Bad gateway", 502), { ok: false, causa: "sin-conexion" }],
    ["límite de tráfico (429)", new ErrorSupabase("Too many", 429), { ok: false, causa: "sin-conexion" }],
    ["la sesión venció", new ErrorSupabase("JWT expired", 401, "PGRST301"), { ok: false, causa: "rechazado", mensaje: "Tu sesión venció. Volvé a entrar para seguir." }],
    ["sin permiso (42501): el texto de la base", new ErrorSupabase("Esta cuenta no es de coordinador.", 403, "42501"), { ok: false, causa: "rechazado", mensaje: "Esta cuenta no es de coordinador." }],
    ["PR004: el texto de la base", new ErrorSupabase("No pudimos guardar si mostrar el promedio.", 400, "PR004"), { ok: false, causa: "rechazado", mensaje: "No pudimos guardar si mostrar el promedio." }],
    ["PR003: el texto de la base", new ErrorSupabase("Tenés más gráficos de los que se pueden guardar.", 400, "PR003"), { ok: false, causa: "rechazado", mensaje: "Tenés más gráficos de los que se pueden guardar." }],
  ])("guardar falla: %s → resultado, nunca una excepción", async (_caso, error, esperado) => {
    const { cliente } = clienteCon(() => [], { guardar_preferencias_reporte: error });

    expect(await crearFuenteReportesRpc(cliente, sinElegir, hoy).guardarPreferencias({ columnas: ["horas"], graficos: [], mostrarPromedio: false })).toEqual(esperado);
  });

  it("una respuesta que no se entiende después de guardar se dice como falla (se puede reintentar), no como guardado", async () => {
    const { cliente } = clienteCon(() => [], { guardar_preferencias_reporte: [] });

    expect(await crearFuenteReportesRpc(cliente, sinElegir, hoy).guardarPreferencias({ columnas: ["horas"], graficos: [], mostrarPromedio: false })).toEqual({ ok: false, causa: "sin-conexion" });
  });
});
