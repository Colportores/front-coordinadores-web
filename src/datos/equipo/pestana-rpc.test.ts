import { describe, expect, it, vi } from "vitest";

import { crearFuentePestanaRpc } from "@/datos/equipo/pestana-rpc";
import { ErrorSupabase, type ClienteRpc } from "@/datos/supabase/cliente";
import { RespuestaInesperada } from "@/datos/supabase/respuesta";

const CAMPANIA = "11111111-1111-4111-8111-111111111111";
const EMILIANO = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ROCIO = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SANTIAGO = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const JORNADA = "22222222-2222-4222-8222-222222222222";
const RIVERA = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ARTIGAS = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

// 22:30 del 21/10 en Montevideo = 01:30 UTC del 22/10.
const AHORA = () => new Date("2026-10-22T01:30:00Z");

const campania = { id: CAMPANIA, nombre: "Primavera 2026", tipo: "PRIMAVERA", fecha_inicio: "2026-09-01", fecha_fin: "2026-12-19" };

const ciudades = [
  { campania_ciudad_id: "x1", ciudad_id: RIVERA, nombre: "Rivera", departamento: "Rivera", lat_centro: 0, lon_centro: 0, zoom_inicial: 12, cantidad_zonas: 3 },
  { campania_ciudad_id: "x2", ciudad_id: ARTIGAS, nombre: "Artigas", departamento: "Artigas", lat_centro: 0, lon_centro: 0, zoom_inicial: 12, cantidad_zonas: 1 },
];

/** Una fila de `zonas_por_colportor()` (migración 0062). */
function zonas(parcial: Record<string, unknown> = {}) {
  return {
    colportor_id: EMILIANO,
    nombre: "Emiliano",
    apellido: "Sosa",
    ciudad_id: RIVERA,
    ciudad_nombre: "Rivera",
    zona_id: "z-1",
    zona_nombre: "Santa Isabel",
    zona_desde: "2026-10-06",
    zona_desde_inicial: false,
    zonas_anteriores: [{ zona_id: "z-0", nombre: "Bisso", ciudad_id: RIVERA, ciudad_nombre: "Rivera", desde: "2026-09-01", hasta: "2026-10-05", inicial: false, eliminada: false }],
    casas_registradas: 340,
    ...parcial,
  };
}

/** Una fila de `acompaniamientos_por_colportor()` (migración 0100): de acá solo sale `contado_desde`. */
function tabla(parcial: Record<string, unknown> = {}) {
  return {
    colportor_id: EMILIANO,
    nombre: "Emiliano",
    apellido: "Sosa",
    ciudad_id: RIVERA,
    ciudad_nombre: "Rivera",
    acompaniamientos: 1,
    ultimo_dia: "2026-10-02",
    dias_sin_acompaniar: 19,
    contado_desde: "2026-09-01",
    ...parcial,
  };
}

/** Una fila de `historial_de_acompaniamientos()` (migración 0043; el origen y la nota, 0100). */
function historial(parcial: Record<string, unknown> = {}) {
  return {
    jornada_id: JORNADA,
    colportor_id: EMILIANO,
    nombre: "Emiliano",
    apellido: "Sosa",
    dia: "2026-10-02",
    horas: 4.5,
    en_curso: false,
    acompaniante_id: "m",
    acompaniante_nombre: "Mariana",
    acompaniante_apellido: "Pérez",
    acompaniamiento_origen: "COORDINADOR",
    acompaniamiento_nota: null,
    // Quién lo cargó desde el panel (0116, #173): sin dato en las filas anteriores.
    acompaniamiento_cargado_por: null,
    acompaniamiento_cargado_por_nombre: null,
    acompaniamiento_cargado_por_apellido: null,
    ...parcial,
  };
}

type Respuestas = Record<string, unknown>;

function clienteCon(respuestas: Respuestas) {
  const llamarRpc = vi.fn<(nombre: string, argumentos: Record<string, unknown>) => Promise<unknown>>(async (nombre) => {
    const respuesta = respuestas[nombre];
    if (typeof respuesta === "function") return (respuesta as () => unknown)();
    if (respuesta instanceof Error) throw respuesta;
    return respuesta;
  });
  return { cliente: { llamarRpc } as unknown as ClienteRpc, llamarRpc };
}

const perfil = [{ usuario_id: "m", nombre: "Mariana", apellido: "Pérez" }];

const completas = (cambios: Respuestas = {}): Respuestas => ({
  mi_perfil: perfil,
  campanias_del_coordinador: [campania],
  ciudades_de_campania: ciudades,
  zonas_por_colportor: [zonas()],
  historial_de_acompaniamientos: [historial()],
  acompaniamientos_por_colportor: [tabla()],
  colportores_de_campania: [],
  // Sin la 0224 publicada (los quitados de la campaña): el filtro «Dados de baja» queda con las cuentas dadas de baja, como antes.
  inscripciones_dadas_de_baja_de_la_campania: new ErrorSupabase("Could not find the function", 404, "PGRST202"),
  // Sin las RPC de becas publicadas (`becas-rpc.test.ts` prueba el mapeo): la vista queda sin pestaña «Becas».
  carreras_de_beca: new ErrorSupabase("Could not find the function", 404, "PGRST202"),
  becas_de_campania: new ErrorSupabase("Could not find the function", 404, "PGRST202"),
  ...cambios,
});

const rechazo = (codigo: string, mensaje: string, estado = 400) => new ErrorSupabase(mensaje, estado, codigo);

describe("obtenerEquipoPorCiudad", () => {
  it("arma la vista con la campaña, las ciudades, las zonas y los acompañamientos de cada colportor", async () => {
    const { cliente, llamarRpc } = clienteCon(completas());

    const datos = await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad();

    expect(datos).toEqual({
      sePuedeQuitar: true,
      campaniaId: CAMPANIA,
      campania: "Primavera 2026",
      campaniaInicio: "2026-09-01",
      campaniaFin: "2026-12-19",
      campaniaTipo: "PRIMAVERA",
      hoy: "2026-10-21",
      ciudades: [
        { id: ARTIGAS, nombre: "Artigas", departamento: "Artigas" },
        { id: RIVERA, nombre: "Rivera", departamento: "Rivera" },
      ],
      colportores: [
        {
          id: EMILIANO,
          nombre: "Emiliano Sosa",
          ciudadId: RIVERA,
          zonaActual: { id: "z-1", nombre: "Santa Isabel", desde: "2026-10-06", desdeInicial: false },
          zonasAnteriores: [{ nombre: "Bisso", desde: "2026-09-01", hasta: "2026-10-05", eliminada: false, inicial: false }],
          casasRegistradas: 340,
          acompanamientos: [
            { jornadaId: JORNADA, dia: "2026-10-02", horas: 4.5, acompanante: "Mariana Pérez", acompananteEsVos: true, origen: "COORDINADOR", cargadoPor: null, nota: null },
          ],
          contadoDesde: "2026-09-01",
        },
      ],
      solicitudesPendientes: 0,
      // Sin las RPC de becas publicadas no hay becas: la vista no ofrece la pestaña.
      becas: null,
    });
    expect(llamarRpc).toHaveBeenCalledWith("zonas_por_colportor", expect.objectContaining({ p_campania_id: CAMPANIA }));
    expect(llamarRpc).toHaveBeenCalledWith("historial_de_acompaniamientos", expect.objectContaining({ p_campania_id: CAMPANIA, p_colportor_id: null }));
    expect(llamarRpc).toHaveBeenCalledWith("ciudades_de_campania", expect.objectContaining({ p_campania_id: CAMPANIA }));
    expect(llamarRpc).toHaveBeenCalledWith("acompaniamientos_por_colportor", expect.objectContaining({ p_campania_id: CAMPANIA }));
  });

  it("quién lo cargó (0116): «vos» si es quien tiene la sesión, el nombre si fue otra persona y nada si la base no lo dice", async () => {
    const { cliente } = clienteCon(
      completas({
        historial_de_acompaniamientos: [
          historial({ jornada_id: "j-4", dia: "2026-10-22", acompaniamiento_cargado_por: "m", acompaniamiento_cargado_por_nombre: "Mariana", acompaniamiento_cargado_por_apellido: "Pérez" }),
          historial({ jornada_id: "j-3", dia: "2026-10-21", acompaniamiento_cargado_por: "t", acompaniamiento_cargado_por_nombre: "Tomás", acompaniamiento_cargado_por_apellido: "Ibarra" }),
          // Quien lo cargó no tiene nombre ni apellido: no se inventa, queda como «cargado desde el panel».
          historial({ jornada_id: "j-2", dia: "2026-10-02", acompaniamiento_cargado_por: "t", acompaniamiento_cargado_por_nombre: "", acompaniamiento_cargado_por_apellido: "" }),
          // Lo marcó el colportor, o es anterior a la 0116.
          historial({ jornada_id: "j-1", dia: "2026-09-08", acompaniamiento_origen: "COLPORTOR" }),
          // Una base sin las columnas nuevas.
          { ...historial({ jornada_id: "j-0", dia: "2026-09-01" }), acompaniamiento_cargado_por: undefined },
        ],
      }),
    );

    const datos = await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad();

    expect(datos?.colportores[0].acompanamientos.map((a) => [a.jornadaId, a.cargadoPor])).toEqual([
      ["j-4", { esVos: true }],
      ["j-3", { esVos: false, nombre: "Tomás Ibarra" }],
      ["j-2", null],
      ["j-1", null],
      ["j-0", null],
    ]);
  });

  it("sin `mi_perfil` nadie es «vos»: quien lo cargó figura con su nombre", async () => {
    const { cliente } = clienteCon(
      completas({
        mi_perfil: [],
        historial_de_acompaniamientos: [historial({ acompaniamiento_cargado_por: "m", acompaniamiento_cargado_por_nombre: "Mariana", acompaniamiento_cargado_por_apellido: "Pérez" })],
      }),
    );

    const datos = await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad();

    expect(datos?.colportores[0].acompanamientos[0].cargadoPor).toEqual({ esVos: false, nombre: "Mariana Pérez" });
  });

  it("el origen y la nota de cada acompañamiento vienen del historial; una fila anterior al dato queda sin origen", async () => {
    const respuestas = completas({
      historial_de_acompaniamientos: [
        historial({ jornada_id: "j-3", dia: "2026-10-21", acompaniamiento_origen: "COORDINADOR", acompaniamiento_nota: "Trabajamos juntos el sector norte." }),
        historial({ jornada_id: "j-2", dia: "2026-10-02", acompaniamiento_origen: "COLPORTOR", acompaniamiento_nota: null }),
        historial({ jornada_id: "j-1", dia: "2026-09-08", acompaniamiento_origen: null, acompaniamiento_nota: null }),
      ],
    });
    const { cliente } = clienteCon(respuestas);

    const datos = await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad();

    expect(datos?.colportores[0].acompanamientos.map((a) => [a.jornadaId, a.origen, a.nota])).toEqual([
      ["j-3", "COORDINADOR", "Trabajamos juntos el sector norte."],
      ["j-2", "COLPORTOR", null],
      ["j-1", null, null],
    ]);
  });

  it("`contado_desde` sale de la tabla de acompañamientos; a quien la tabla no trae se le cuenta desde el inicio de la campaña", async () => {
    const sinZona = zonas({ colportor_id: ROCIO, nombre: "Rocío", apellido: "Benítez", ciudad_id: null, ciudad_nombre: null, zona_id: null, zona_nombre: null, zona_desde: null, zona_desde_inicial: null, zonas_anteriores: [], casas_registradas: 0 });
    const { cliente } = clienteCon(
      completas({
        zonas_por_colportor: [zonas(), sinZona],
        acompaniamientos_por_colportor: [tabla({ contado_desde: "2026-10-01" })],
      }),
    );

    const datos = await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad();

    expect(datos?.colportores.map((c) => [c.nombre, c.contadoDesde])).toEqual([
      ["Emiliano Sosa", "2026-10-01"],
      ["Rocío Benítez", "2026-09-01"],
    ]);
  });

  it("un colportor sin zona ni acompañamientos: sin ciudad, sin zona y lista vacía", async () => {
    const sinZona = zonas({
      colportor_id: ROCIO,
      nombre: "Rocío",
      apellido: "Benítez",
      ciudad_id: null,
      ciudad_nombre: null,
      zona_id: null,
      zona_nombre: null,
      zona_desde: null,
      zona_desde_inicial: null,
      zonas_anteriores: [],
      casas_registradas: 0,
    });
    const { cliente } = clienteCon(completas({ zonas_por_colportor: [sinZona], historial_de_acompaniamientos: [] }));

    const datos = await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad();

    expect(datos?.colportores).toEqual([
      { id: ROCIO, nombre: "Rocío Benítez", ciudadId: null, zonaActual: null, zonasAnteriores: [], casasRegistradas: 0, acompanamientos: [], contadoDesde: "2026-09-01" },
    ]);
  });

  it("marca la cuenta suspendida con `colportores_de_campania()` (#167): sin zona no es un pendiente de acción", async () => {
    const sinZona = zonas({ colportor_id: ROCIO, nombre: "Rocío", apellido: "Benítez", ciudad_id: null, ciudad_nombre: null, zona_id: null, zona_nombre: null, zona_desde: null, zona_desde_inicial: null, zonas_anteriores: [], casas_registradas: 0 });
    const { cliente, llamarRpc } = clienteCon(
      completas({
        zonas_por_colportor: [zonas(), sinZona],
        colportores_de_campania: [
          { usuario_id: EMILIANO, nombre: "Emiliano", apellido: "Sosa", zona_id: "z-1", zona_nombre: "Santa Isabel", suspendido: false, email: "e@x.uy", estado: "ACTIVA" },
          { usuario_id: ROCIO, nombre: "Rocío", apellido: "Benítez", zona_id: null, zona_nombre: null, suspendido: true, email: "r@x.uy", estado: "SUSPENDIDA" },
        ],
      }),
    );

    const datos = await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad();

    expect(llamarRpc).toHaveBeenCalledWith("colportores_de_campania", expect.objectContaining({ p_campania_id: CAMPANIA }));
    expect(datos?.colportores.map((c) => [c.nombre, c.suspendido ?? false])).toEqual([
      ["Emiliano Sosa", false],
      ["Rocío Benítez", true],
    ]);
  });

  it("una campaña terminada se sigue leyendo aunque `colportores_de_campania()` la rechace (CZ011): nadie queda marcado", async () => {
    const { cliente } = clienteCon(completas({ colportores_de_campania: rechazo("CZ011", "La campaña ya terminó.") }));

    const datos = await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad();

    expect(datos?.colportores.map((c) => c.suspendido ?? false)).toEqual([false]);
  });

  it("una falla al leer quién está suspendido sale como excepción (no se toma por «nadie suspendido»)", async () => {
    const { cliente } = clienteCon(completas({ colportores_de_campania: new TypeError("fetch failed") }));

    await expect(crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad()).rejects.toThrow("fetch failed");
  });

  it("junta los acompañamientos de cada colportor en el orden en que los manda la base y deja las horas nulas de una jornada abierta", async () => {
    const respuestas = completas({
      historial_de_acompaniamientos: [
        historial({ jornada_id: "j-3", dia: "2026-10-21", horas: null, en_curso: true }),
        historial({ jornada_id: "j-2", dia: "2026-10-02" }),
        historial({ jornada_id: "j-1", dia: "2026-09-08", acompaniante_nombre: "", acompaniante_apellido: "" }),
        historial({ jornada_id: "j-x", colportor_id: ROCIO, dia: "2026-09-10" }),
      ],
    });
    const { cliente } = clienteCon(respuestas);

    const datos = await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad();

    expect(datos?.colportores[0].acompanamientos).toEqual([
      { jornadaId: "j-3", dia: "2026-10-21", horas: null, acompanante: "Mariana Pérez", acompananteEsVos: true, origen: "COORDINADOR", cargadoPor: null, nota: null },
      { jornadaId: "j-2", dia: "2026-10-02", horas: 4.5, acompanante: "Mariana Pérez", acompananteEsVos: true, origen: "COORDINADOR", cargadoPor: null, nota: null },
      // Sin nombre ni apellido, la fila no queda sin acompañante.
      { jornadaId: "j-1", dia: "2026-09-08", horas: 4.5, acompanante: "Cuenta sin nombre", acompananteEsVos: true, origen: "COORDINADOR", cargadoPor: null, nota: null },
    ]);
  });

  it("0177: una jornada con dos acompañantes trae una fila por cada uno, cada una con su origen y su nota", async () => {
    const { cliente } = clienteCon(
      completas({
        historial_de_acompaniamientos: [
          historial({ acompaniante_id: "t", acompaniante_nombre: "Tomás", acompaniante_apellido: "Ibarra", acompaniamiento_origen: "COLPORTOR" }),
          historial({ acompaniante_id: "g", acompaniante_nombre: "Marta", acompaniante_apellido: "Gómez", acompaniamiento_nota: "Vino de Salto." }),
        ],
      }),
    );

    const datos = await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad();

    expect(datos?.colportores[0].acompanamientos.map((a) => [a.jornadaId, a.acompanante, a.origen, a.nota])).toEqual([
      [JORNADA, "Tomás Ibarra", "COLPORTOR", null],
      [JORNADA, "Marta Gómez", "COORDINADOR", "Vino de Salto."],
    ]);
  });

  it("«(vos)» solo donde acompañó quien tiene la sesión (`mi_perfil`); sin perfil, en ninguno", async () => {
    const otro = historial({ jornada_id: "j-otro", acompaniante_id: "t", acompaniante_nombre: "Tomás", acompaniante_apellido: "Ibarra" });
    const { cliente } = clienteCon(completas({ historial_de_acompaniamientos: [historial(), otro] }));
    const datos = await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad();
    expect(datos?.colportores[0].acompanamientos.map((a) => [a.acompanante, a.acompananteEsVos])).toEqual([
      ["Mariana Pérez", true],
      ["Tomás Ibarra", false],
    ]);

    const sinPerfil = clienteCon(completas({ mi_perfil: [], historial_de_acompaniamientos: [historial()] }));
    const otroDatos = await crearFuentePestanaRpc(sinPerfil.cliente, AHORA).obtenerEquipoPorCiudad();
    expect(otroDatos?.colportores[0].acompanamientos[0].acompananteEsVos).toBe(false);
  });

  it("el departamento de cada ciudad es el de la base; una ciudad vieja sin cargar queda en null (sin inventarlo)", async () => {
    const sinCargar = { ...ciudades[0], departamento: null };
    const sinColumna = { ...ciudades[1] } as Record<string, unknown>;
    delete sinColumna.departamento;
    const { cliente } = clienteCon(completas({ ciudades_de_campania: [sinCargar, sinColumna] }));

    const datos = await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad();

    expect(datos?.ciudades.map((c) => [c.nombre, c.departamento])).toEqual([
      ["Artigas", null],
      ["Rivera", null],
    ]);
  });

  it("un departamento que no es un texto es una respuesta inesperada", async () => {
    const { cliente } = clienteCon(completas({ ciudades_de_campania: [{ ...ciudades[0], departamento: 7 }] }));

    await expect(crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad()).rejects.toBeInstanceOf(RespuestaInesperada);
  });

  it("una zona de una ciudad que la lista de la campaña no trae suma esa ciudad", async () => {
    const { cliente } = clienteCon(completas({ ciudades_de_campania: [ciudades[1]] }));

    const datos = await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad();

    expect(datos?.ciudades.map((c) => c.nombre)).toEqual(["Artigas", "Rivera"]);
  });

  it("sin campaña que no haya terminado es null y no pide nada más", async () => {
    const { cliente, llamarRpc } = clienteCon(completas({ campanias_del_coordinador: [] }));

    expect(await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad()).toBeNull();
    expect(llamarRpc).toHaveBeenCalledTimes(1);
  });

  it.each(["CZ001", "CZ011"])("si la campaña se terminó o se dio de baja mientras se pedía (%s) es como no tener campaña", async (codigo) => {
    const { cliente } = clienteCon(completas({ zonas_por_colportor: rechazo(codigo, "La campaña ya terminó.") }));

    expect(await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad()).toBeNull();
  });

  it("una falla de conexión, de servicio o de permiso no se toma por un equipo vacío", async () => {
    for (const error of [new TypeError("fetch failed"), rechazo("", "Bad gateway", 502), rechazo("42501", "Sin permiso", 403)]) {
      const { cliente } = clienteCon(completas({ historial_de_acompaniamientos: error }));
      await expect(crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad()).rejects.toBe(error);
    }
  });

  it("una respuesta que no es la del contrato falla en vez de mostrar datos a medias", async () => {
    const malas: Respuestas[] = [
      { zonas_por_colportor: { no: "es una lista" } },
      { zonas_por_colportor: [zonas({ casas_registradas: "340" })] },
      { zonas_por_colportor: [zonas({ zona_desde: "06/10/2026" })] },
      { zonas_por_colportor: [zonas({ zonas_anteriores: "no" })] },
      { zonas_por_colportor: [zonas({ zonas_anteriores: [{ nombre: "Bisso" }] })] },
      { historial_de_acompaniamientos: [historial({ dia: "ayer" })] },
      { historial_de_acompaniamientos: [historial({ horas: "4" })] },
      { historial_de_acompaniamientos: [historial({ acompaniamiento_origen: "OTRO" })] },
      { acompaniamientos_por_colportor: [tabla({ contado_desde: "ayer" })] },
      { campanias_del_coordinador: [{ ...campania, fecha_inicio: "septiembre" }] },
      { campanias_del_coordinador: [{ ...campania, fecha_fin: "fin" }] },
    ];
    for (const cambio of malas) {
      const { cliente } = clienteCon(completas(cambio));
      await expect(crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad()).rejects.toBeInstanceOf(RespuestaInesperada);
    }
  });

  it("el tipo de la campaña viaja tal cual, sin deducirlo de la fecha de fin", async () => {
    const permanente = completas({ campanias_del_coordinador: [{ ...campania, tipo: "PERMANENTE" }] });
    const sinFin = completas({ campanias_del_coordinador: [{ ...campania, tipo: "VERANO", fecha_fin: null }] });

    expect((await crearFuentePestanaRpc(clienteCon(permanente).cliente, AHORA).obtenerEquipoPorCiudad())?.campaniaTipo).toBe("PERMANENTE");
    const datos = await crearFuentePestanaRpc(clienteCon(sinFin).cliente, AHORA).obtenerEquipoPorCiudad();
    expect(datos).toMatchObject({ campaniaTipo: "VERANO", campaniaFin: null });
  });

  it("una campaña sin fecha de fin la deja en null", async () => {
    const { cliente } = clienteCon(completas({ campanias_del_coordinador: [{ ...campania, fecha_fin: null }] }));

    expect((await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad())?.campaniaFin).toBeNull();
  });
});

describe("jornadasParaAcompanar", () => {
  const jornada = (parcial: Record<string, unknown> = {}) => ({
    jornada_id: JORNADA,
    dia: "2026-10-20",
    horas: 5.5,
    acompaniante_id: null,
    acompaniante_nombre: null,
    acompaniante_apellido: null,
    ...parcial,
  });

  it("devuelve las jornadas terminadas con quién las acompañó, o null si nadie", async () => {
    const { cliente, llamarRpc } = clienteCon({
      mi_perfil: perfil,
      jornadas_cerradas_de_colportor: [
        jornada(),
        jornada({ jornada_id: "otra", acompaniante_id: "t", acompaniante_nombre: "Tomás", acompaniante_apellido: "Ibarra" }),
        jornada({ jornada_id: "mia", acompaniante_id: "m", acompaniante_nombre: "Mariana", acompaniante_apellido: "Pérez" }),
      ],
    });

    const r = await crearFuentePestanaRpc(cliente).jornadasParaAcompanar(CAMPANIA, EMILIANO);

    expect(r).toEqual({
      ok: true,
      jornadas: [
        { id: JORNADA, dia: "2026-10-20", horas: 5.5, acompanante: null, acompananteEsVos: false },
        { id: "otra", dia: "2026-10-20", horas: 5.5, acompanante: "Tomás Ibarra", acompananteEsVos: false, acompanantes: [{ nombre: "Tomás Ibarra", esVos: false }] },
        { id: "mia", dia: "2026-10-20", horas: 5.5, acompanante: "Mariana Pérez", acompananteEsVos: true, acompanantes: [{ nombre: "Mariana Pérez", esVos: true }] },
      ],
    });
    expect(llamarRpc).toHaveBeenCalledWith("jornadas_cerradas_de_colportor", expect.objectContaining({ p_campania_id: CAMPANIA, p_colportor_id: EMILIANO }));
  });

  it("0177: una jornada con varios acompañantes viene en varias filas y sale una sola vez, con todos los nombres", async () => {
    const { cliente } = clienteCon({
      mi_perfil: perfil,
      jornadas_cerradas_de_colportor: [
        jornada({ jornada_id: "dos", acompaniante_id: "t", acompaniante_nombre: "Tomás", acompaniante_apellido: "Ibarra" }),
        jornada({ jornada_id: "dos", acompaniante_id: "m", acompaniante_nombre: "Mariana", acompaniante_apellido: "Pérez" }),
        jornada({ jornada_id: "tres", acompaniante_id: "t", acompaniante_nombre: "Tomás", acompaniante_apellido: "Ibarra" }),
        jornada({ jornada_id: "tres", acompaniante_id: "g", acompaniante_nombre: "Marta", acompaniante_apellido: "Gómez" }),
        jornada({ jornada_id: "tres", acompaniante_id: "d", acompaniante_nombre: "Daniel", acompaniante_apellido: "Ruiz" }),
        jornada({ jornada_id: "una", acompaniante_id: "m", acompaniante_nombre: "Mariana", acompaniante_apellido: "Pérez" }),
        jornada({ jornada_id: "nadie" }),
      ],
    });

    const r = await crearFuentePestanaRpc(cliente).jornadasParaAcompanar(CAMPANIA, EMILIANO);

    expect(r).toEqual({
      ok: true,
      jornadas: [
        // Con varios, el «(vos)» va en el nombre de quien tiene la sesión y la vista no agrega otro.
        {
          id: "dos",
          dia: "2026-10-20",
          horas: 5.5,
          acompanante: "Tomás Ibarra y Mariana Pérez (vos)",
          acompananteEsVos: false,
          acompanantes: [
            { nombre: "Tomás Ibarra", esVos: false },
            { nombre: "Mariana Pérez", esVos: true },
          ],
        },
        {
          id: "tres",
          dia: "2026-10-20",
          horas: 5.5,
          acompanante: "Tomás Ibarra, Marta Gómez y Daniel Ruiz",
          acompananteEsVos: false,
          acompanantes: [
            { nombre: "Tomás Ibarra", esVos: false },
            { nombre: "Marta Gómez", esVos: false },
            { nombre: "Daniel Ruiz", esVos: false },
          ],
        },
        // Con uno solo, como siempre: la vista pone el «(vos)».
        { id: "una", dia: "2026-10-20", horas: 5.5, acompanante: "Mariana Pérez", acompananteEsVos: true, acompanantes: [{ nombre: "Mariana Pérez", esVos: true }] },
        { id: "nadie", dia: "2026-10-20", horas: 5.5, acompanante: null, acompananteEsVos: false },
      ],
    });
  });

  it("un colportor que no es de la campaña da la lista vacía", async () => {
    const { cliente } = clienteCon({ mi_perfil: perfil, jornadas_cerradas_de_colportor: [] });

    expect(await crearFuentePestanaRpc(cliente).jornadasParaAcompanar(CAMPANIA, EMILIANO)).toEqual({ ok: true, jornadas: [] });
  });

  it("un id que no es una cuenta se frena antes de llamar", async () => {
    const { cliente, llamarRpc } = clienteCon({});

    const r = await crearFuentePestanaRpc(cliente).jornadasParaAcompanar(CAMPANIA, "no-es-uuid");

    expect(r).toEqual({ ok: false, mensaje: "El colportor no está en esta campaña." });
    expect(llamarRpc).not.toHaveBeenCalled();
  });

  it("traduce los rechazos y deja pasar las caídas", async () => {
    const sinPermiso = clienteCon({ mi_perfil: perfil, jornadas_cerradas_de_colportor: rechazo("42501", "x", 403) });
    expect(await crearFuentePestanaRpc(sinPermiso.cliente).jornadasParaAcompanar(CAMPANIA, EMILIANO)).toEqual({
      ok: false,
      mensaje: "Solo el coordinador de la campaña puede ver las jornadas de su equipo.",
    });

    const inexistente = clienteCon({ mi_perfil: perfil, jornadas_cerradas_de_colportor: rechazo("CZ001", "La campaña no existe.") });
    expect(await crearFuentePestanaRpc(inexistente.cliente).jornadasParaAcompanar(CAMPANIA, EMILIANO)).toEqual({ ok: false, mensaje: "La campaña no existe." });

    const rarisimo = clienteCon({ mi_perfil: perfil, jornadas_cerradas_de_colportor: rechazo("XX999", "interno") });
    expect(await crearFuentePestanaRpc(rarisimo.cliente).jornadasParaAcompanar(CAMPANIA, EMILIANO)).toEqual({
      ok: false,
      mensaje: "No se pudieron traer las jornadas. Probá de nuevo más tarde.",
    });

    const caida = new TypeError("fetch failed");
    await expect(crearFuentePestanaRpc(clienteCon({ mi_perfil: perfil, jornadas_cerradas_de_colportor: caida }).cliente).jornadasParaAcompanar(CAMPANIA, EMILIANO)).rejects.toBe(caida);
  });
});

describe("registrarAcompanamiento", () => {
  const confirmacion = (parcial: Record<string, unknown> = {}) => [
    {
      jornada_id: JORNADA,
      colportor_id: EMILIANO,
      dia: "2026-10-20",
      acompaniante_id: "m",
      acompaniante_nombre: "Mariana",
      acompaniante_apellido: "Pérez",
      ya_estaba: false,
      acompaniamiento_origen: "COORDINADOR",
      acompaniamiento_nota: null,
      ...parcial,
    },
  ];

  it("registra y devuelve el día y quién quedó como acompañante", async () => {
    const { cliente, llamarRpc } = clienteCon({ agregar_acompaniamiento: confirmacion() });

    const r = await crearFuentePestanaRpc(cliente).registrarAcompanamiento(CAMPANIA, JORNADA);

    expect(r).toEqual({ ok: true, dia: "2026-10-20", acompanante: "Mariana Pérez", yaEstaba: false, origen: "COORDINADOR", nota: null });
    // «Yo» y sin nota: ni `p_acompaniante_id` ni `p_nota`, como antes de la 0100.
    expect(llamarRpc).toHaveBeenCalledWith("agregar_acompaniamiento", { p_campania_id: CAMPANIA, p_jornada_id: JORNADA });
  });

  it("con otro colportor y una nota los manda, la nota recortada, y devuelve el origen y la nota guardados", async () => {
    const { cliente, llamarRpc } = clienteCon({
      agregar_acompaniamiento: confirmacion({
        acompaniante_id: SANTIAGO,
        acompaniante_nombre: "Santiago",
        acompaniante_apellido: "Pereira",
        acompaniamiento_nota: "Trabajamos juntos el sector norte.",
      }),
    });

    const r = await crearFuentePestanaRpc(cliente).registrarAcompanamiento(CAMPANIA, JORNADA, {
      acompananteId: SANTIAGO,
      nota: "  Trabajamos juntos el sector norte.\n ",
    });

    expect(r).toEqual({
      ok: true,
      dia: "2026-10-20",
      acompanante: "Santiago Pereira",
      yaEstaba: false,
      origen: "COORDINADOR",
      nota: "Trabajamos juntos el sector norte.",
    });
    expect(llamarRpc).toHaveBeenCalledWith("agregar_acompaniamiento", {
      p_campania_id: CAMPANIA,
      p_jornada_id: JORNADA,
      p_acompaniante_id: SANTIAGO,
      p_nota: "Trabajamos juntos el sector norte.",
    });
  });

  it("una nota de solo espacios no se manda", async () => {
    const { cliente, llamarRpc } = clienteCon({ agregar_acompaniamiento: confirmacion() });

    await crearFuentePestanaRpc(cliente).registrarAcompanamiento(CAMPANIA, JORNADA, { nota: "   \n " });

    expect(llamarRpc).toHaveBeenCalledWith("agregar_acompaniamiento", { p_campania_id: CAMPANIA, p_jornada_id: JORNADA });
  });

  it("si ya figuraba, devuelve el origen y la nota que quedaron guardados (la que se mandó no se guarda)", async () => {
    const { cliente } = clienteCon({
      agregar_acompaniamiento: confirmacion({ ya_estaba: true, acompaniamiento_origen: "COLPORTOR", acompaniamiento_nota: null }),
    });

    expect(await crearFuentePestanaRpc(cliente).registrarAcompanamiento(CAMPANIA, JORNADA, { nota: "Escrita tarde" })).toEqual({
      ok: true,
      dia: "2026-10-20",
      acompanante: "Mariana Pérez",
      yaEstaba: true,
      origen: "COLPORTOR",
      nota: null,
    });
  });

  it("una nota de 500 caracteres pasa y una de 501 se frena antes de llamar (se cuentan letras, no unidades de UTF-16)", async () => {
    const { cliente, llamarRpc } = clienteCon({ agregar_acompaniamiento: confirmacion() });
    const fuente = crearFuentePestanaRpc(cliente);

    // «🙂» ocupa dos unidades de UTF-16 pero es un solo carácter: 500 de ellos entran.
    expect(await fuente.registrarAcompanamiento(CAMPANIA, JORNADA, { nota: "🙂".repeat(500) })).toMatchObject({ ok: true });
    expect(llamarRpc).toHaveBeenCalledTimes(1);

    const r = await fuente.registrarAcompanamiento(CAMPANIA, JORNADA, { nota: "a".repeat(501) });
    expect(r).toEqual({ ok: false, mensaje: "La nota admite hasta 500 caracteres. Acortala; no pongas datos de clientes." });
    expect(llamarRpc).toHaveBeenCalledTimes(1);
  });

  it("un acompañante que no es una cuenta se frena antes de llamar", async () => {
    const { cliente, llamarRpc } = clienteCon({});

    const r = await crearFuentePestanaRpc(cliente).registrarAcompanamiento(CAMPANIA, JORNADA, { acompananteId: "no-es-uuid" });

    expect(r).toEqual({ ok: false, mensaje: "Ese colportor no está inscripto en esta campaña. Elegí a alguien de su equipo." });
    expect(llamarRpc).not.toHaveBeenCalled();
  });

  it("JO005 (ese colportor no está en la campaña) y el tope de la nota de la base (22023) muestran el texto de la base", async () => {
    for (const [codigo, mensaje] of [
      ["JO005", "Ese colportor no está inscripto en esta campaña. Elegí a alguien de su equipo."],
      ["22023", "La nota admite hasta 280 caracteres y esta tiene 301. Acortala; no pongas datos de clientes."],
    ]) {
      const { cliente } = clienteCon({ agregar_acompaniamiento: rechazo(codigo, mensaje) });
      expect(await crearFuentePestanaRpc(cliente).registrarAcompanamiento(CAMPANIA, JORNADA, { acompananteId: SANTIAGO })).toEqual({ ok: false, mensaje });
    }
  });

  it("si ya figuraba a nombre del coordinador (un reintento) lo dice", async () => {
    const { cliente } = clienteCon({ agregar_acompaniamiento: confirmacion({ ya_estaba: true }) });

    expect(await crearFuentePestanaRpc(cliente).registrarAcompanamiento(CAMPANIA, JORNADA)).toMatchObject({ ok: true, yaEstaba: true });
  });

  it.each([
    ["JO001", "La jornada no existe o no es de un colportor de esta campaña.", true],
    ["JO002", "La jornada todavía no terminó.", true],
    ["JO003", "Esta jornada ya figura acompañada por Lorena Gil.", true],
    ["JO004", "No podés registrarte como acompañante de tu propia jornada.", false],
    ["CZ011", "La campaña ya terminó y sus acompañamientos quedan como están.", false],
  ])("un rechazo %s muestra el texto de la base (%s) y pide recargar solo si la jornada cambió", async (codigo, mensaje, recargar) => {
    const { cliente } = clienteCon({ agregar_acompaniamiento: rechazo(codigo, mensaje) });

    const r = await crearFuentePestanaRpc(cliente).registrarAcompanamiento(CAMPANIA, JORNADA);

    expect(r).toEqual(recargar ? { ok: false, mensaje, recargar: true } : { ok: false, mensaje });
  });

  it("sin permiso o con un código que el panel no conoce, un texto propio", async () => {
    const sinPermiso = clienteCon({ agregar_acompaniamiento: rechazo("42501", "x", 403) });
    expect(await crearFuentePestanaRpc(sinPermiso.cliente).registrarAcompanamiento(CAMPANIA, JORNADA)).toEqual({
      ok: false,
      mensaje: "Solo el coordinador de la campaña puede registrar acompañamientos en ella.",
    });

    const desconocido = clienteCon({ agregar_acompaniamiento: rechazo("P0001", "Algo raro") });
    expect(await crearFuentePestanaRpc(desconocido.cliente).registrarAcompanamiento(CAMPANIA, JORNADA)).toEqual({
      ok: false,
      mensaje: "No se pudo registrar el acompañamiento. Probá de nuevo más tarde.",
    });
  });

  it("un rechazo sin mensaje usa el texto de la regla", async () => {
    const { cliente } = clienteCon({ agregar_acompaniamiento: rechazo("JO003", "") });

    expect(await crearFuentePestanaRpc(cliente).registrarAcompanamiento(CAMPANIA, JORNADA)).toEqual({
      ok: false,
      mensaje: "No se pudo registrar el acompañamiento. Probá de nuevo más tarde.",
      recargar: true,
    });
  });

  it("un id que no es una jornada se frena antes de llamar, con la lista por recargar", async () => {
    const { cliente, llamarRpc } = clienteCon({});

    const r = await crearFuentePestanaRpc(cliente).registrarAcompanamiento(CAMPANIA, "no-es-uuid");

    expect(r).toMatchObject({ ok: false, recargar: true });
    expect(llamarRpc).not.toHaveBeenCalled();
  });

  it("una caída no es un rechazo: llega como excepción para mostrar «sin conexión»", async () => {
    const caida = new TypeError("fetch failed");
    const { cliente } = clienteCon({ agregar_acompaniamiento: caida });

    await expect(crearFuentePestanaRpc(cliente).registrarAcompanamiento(CAMPANIA, JORNADA)).rejects.toBe(caida);
  });

  it("una respuesta vacía o con otra forma es inesperada", async () => {
    for (const respuesta of [[], { no: "es una lista" }, confirmacion({ dia: "hoy" }), confirmacion({ ya_estaba: "no" })]) {
      const { cliente } = clienteCon({ agregar_acompaniamiento: respuesta });
      await expect(crearFuentePestanaRpc(cliente).registrarAcompanamiento(CAMPANIA, JORNADA)).rejects.toBeInstanceOf(RespuestaInesperada);
    }
  });
});

describe("becas", () => {
  const catalogo = [{ carrera_id: SANTIAGO, nombre: "Teología", meta_media: 100, meta_media_monto: 15000000, meta_completa: 200, meta_completa_monto: 30000000 }];
  const beca = {
    usuario_id: EMILIANO,
    nombre: "Emiliano",
    apellido: "Sosa",
    carrera_id: SANTIAGO,
    carrera_nombre: "Teología",
    carrera_elegida_en: "2026-09-01T13:00:00+00:00",
    tipo_beca: "MEDIA",
    meta_libros: 100,
    meta_monto_ces: 15000000,
    meta_configurada: true,
    meta_recalculada_en: null,
    libros_bonificables: 40,
    compra_ces: 6000050,
    estado_beca: "EN_PROGRESO",
    beca_alcanzada_tipo: null,
  };

  it("con las RPC publicadas, Equipo trae el catálogo y la beca de cada inscripto de la campaña", async () => {
    const { cliente, llamarRpc } = clienteCon(completas({ carreras_de_beca: catalogo, becas_de_campania: [beca] }));

    const datos = await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad();

    expect(datos?.becas).toEqual({
      carreras: [{ id: SANTIAGO, nombre: "Teología", metaMedia: { libros: 100, monto: 150000 }, metaCompleta: { libros: 200, monto: 300000 } }],
      porColportor: {
        [EMILIANO]: {
          carrera: { id: SANTIAGO, nombre: "Teología", elegidaEl: "2026-09-01" },
          apuntaA: "media",
          meta: { libros: 100, monto: 150000 },
          avance: { libros: 40, monto: 60000.5 },
        },
      },
    });
    expect(llamarRpc).toHaveBeenCalledWith("carreras_de_beca", { p_campania_id: CAMPANIA });
    expect(llamarRpc).toHaveBeenCalledWith("becas_de_campania", expect.objectContaining({ p_campania_id: CAMPANIA }));
  });

  it("una campaña terminada (BC001) se sigue viendo, sin becas; una caída de las becas no se toma por «sin becas»", async () => {
    const terminada = rechazo("BC001", "La campaña ya terminó y sus becas quedan como estaban.");
    const { cliente } = clienteCon(completas({ carreras_de_beca: catalogo, becas_de_campania: terminada }));
    expect((await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad())?.becas).toBeNull();

    const caida = new ErrorSupabase("upstream", 503);
    const conCaida = clienteCon(completas({ carreras_de_beca: catalogo, becas_de_campania: caida }));
    await expect(crearFuentePestanaRpc(conCaida.cliente, AHORA).obtenerEquipoPorCiudad()).rejects.toBe(caida);
  });

  it("elegir la carrera y el tipo llaman a la base y devuelven la beca como quedó", async () => {
    const { cliente, llamarRpc } = clienteCon({ elegir_carrera: [{ usuario_id: EMILIANO, carrera_id: SANTIAGO, cambio: true }], asignar_beca: [], becas_de_campania: [beca] });
    const fuente = crearFuentePestanaRpc(cliente);

    await expect(fuente.elegirCarrera(CAMPANIA, EMILIANO, SANTIAGO)).resolves.toMatchObject({ ok: true, beca: { apuntaA: "media" } });
    await expect(fuente.asignarTipoDeBeca(CAMPANIA, EMILIANO, "media")).resolves.toMatchObject({ ok: true });
    expect(llamarRpc).toHaveBeenCalledWith("elegir_carrera", { p_campania_id: CAMPANIA, p_usuario_id: EMILIANO, p_carrera_id: SANTIAGO });
    expect(llamarRpc).toHaveBeenCalledWith("asignar_beca", { p_campania_id: CAMPANIA, p_usuarios: [EMILIANO], p_tipo: "MEDIA" });
  });
});

describe("los quitados de la campaña (0224, #254)", () => {
  /** Una fila de `inscripciones_dadas_de_baja_de_la_campania()`. */
  const quitado = (parcial: Record<string, unknown> = {}) => ({
    usuario_id: SANTIAGO,
    nombre: "Agustín",
    apellido: "Barreto",
    alta_en: "2026-09-01T13:00:00+00:00",
    baja_en: "2026-10-13T20:00:00+00:00",
    ciudad_id: RIVERA,
    ciudad_nombre: "Rivera",
    zona_id: "z-9",
    zona_nombre: "Lagunón",
    zona_eliminada: false,
    cuenta_dada_de_baja_en: null,
    cuenta_dada_de_baja_origen: null,
    ...parcial,
  });

  it("vienen aparte de los inscriptos, como filas de Equipo: sin zona de hoy, con la última como zona anterior, sin casas ni acompañamientos que contar", async () => {
    const { cliente, llamarRpc } = clienteCon(completas({ inscripciones_dadas_de_baja_de_la_campania: [quitado()] }));

    const datos = await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad();

    expect(datos?.colportores.map((c) => c.id)).toEqual([EMILIANO]);
    expect(datos?.quitados).toEqual([
      {
        id: SANTIAGO,
        nombre: "Agustín Barreto",
        ciudadId: RIVERA,
        zonaActual: null,
        zonasAnteriores: [{ nombre: "Lagunón", desde: "2026-09-01", hasta: "2026-10-13", eliminada: false, inicial: false }],
        casasRegistradas: 0,
        acompanamientos: [],
        contadoDesde: "2026-09-01",
        quitadoDeLaCampania: { alta: "2026-09-01", baja: "2026-10-13" },
      },
    ]);
    expect(llamarRpc).toHaveBeenCalledWith("inscripciones_dadas_de_baja_de_la_campania", expect.objectContaining({ p_campania_id: CAMPANIA }));
  });

  it("la zona dada de baja figura igual, quien nunca tuvo zona no tiene ninguna, y la cuenta dada de baja viaja con su origen", async () => {
    const { cliente } = clienteCon(
      completas({
        inscripciones_dadas_de_baja_de_la_campania: [
          quitado({ zona_eliminada: true }),
          quitado({ usuario_id: ROCIO, zona_id: null, zona_nombre: null, zona_eliminada: null, ciudad_id: null, ciudad_nombre: null, cuenta_dada_de_baja_en: "2026-11-02T15:00:00+00:00", cuenta_dada_de_baja_origen: "ADMIN" }),
        ],
      }),
    );

    const datos = await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad();

    expect(datos?.quitados?.[0].zonasAnteriores[0]).toMatchObject({ nombre: "Lagunón", eliminada: true });
    expect(datos?.quitados?.[1]).toMatchObject({ ciudadId: null, zonasAnteriores: [], cuentaDadaDeBaja: { origen: "ADMIN", en: "2026-11-02" } });
  });

  it("sin la función publicada no hay `quitados` (el filtro queda con las cuentas dadas de baja); sin nadie quitado, la lista va vacía", async () => {
    const sinFuncion = clienteCon(completas());
    expect((await crearFuentePestanaRpc(sinFuncion.cliente, AHORA).obtenerEquipoPorCiudad())?.quitados).toBeUndefined();

    const nadie = clienteCon(completas({ inscripciones_dadas_de_baja_de_la_campania: [] }));
    expect((await crearFuentePestanaRpc(nadie.cliente, AHORA).obtenerEquipoPorCiudad())?.quitados).toEqual([]);
  });

  it.each([
    ["una caída del servidor", new ErrorSupabase("upstream", 503)],
    ["un permiso negado", new ErrorSupabase("Solo el coordinador", 403, "42501")],
    ["una falla de red", new TypeError("fetch failed")],
  ])("%s al leerlos no tira la pestaña ni se toma por «nadie»: Equipo carga y marca que no se pudieron leer", async (_caso, falla) => {
    const { cliente } = clienteCon(completas({ inscripciones_dadas_de_baja_de_la_campania: falla }));

    const datos = await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad();

    expect(datos?.colportores.map((c) => c.id)).toEqual([EMILIANO]);
    expect(datos?.quitados).toBeUndefined();
    expect(datos?.quitadosNoLeidos).toBe(true);
  });

  it("una sesión vencida sí es de toda la pestaña: sale como excepción", async () => {
    const vencida = new ErrorSupabase("JWT expired", 401, "PGRST301");
    const { cliente } = clienteCon(completas({ inscripciones_dadas_de_baja_de_la_campania: vencida }));

    await expect(crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad()).rejects.toBe(vencida);
  });

  it("leídos o sin la función, no marca `quitadosNoLeidos`", async () => {
    const leidos = clienteCon(completas({ inscripciones_dadas_de_baja_de_la_campania: [quitado()] }));
    expect((await crearFuentePestanaRpc(leidos.cliente, AHORA).obtenerEquipoPorCiudad())?.quitadosNoLeidos).toBeUndefined();
    const sinFuncion = clienteCon(completas());
    expect((await crearFuentePestanaRpc(sinFuncion.cliente, AHORA).obtenerEquipoPorCiudad())?.quitadosNoLeidos).toBeUndefined();
  });

  describe("quitadosDeLaCampania (el «Reintentar» del filtro)", () => {
    it("vuelve a leerlos de la campaña que se le pasa", async () => {
      const { cliente, llamarRpc } = clienteCon({ inscripciones_dadas_de_baja_de_la_campania: [quitado()] });

      const r = await crearFuentePestanaRpc(cliente, AHORA).quitadosDeLaCampania(CAMPANIA);

      expect(r).toMatchObject({ ok: true, quitados: [{ id: SANTIAGO, nombre: "Agustín Barreto", quitadoDeLaCampania: { alta: "2026-09-01", baja: "2026-10-13" } }] });
      expect(llamarRpc).toHaveBeenCalledWith("inscripciones_dadas_de_baja_de_la_campania", expect.objectContaining({ p_campania_id: CAMPANIA }));
    });

    it.each([
      ["sin conexión", new TypeError("fetch failed"), "sin-conexion"],
      ["un 503", new ErrorSupabase("upstream", 503), "sin-conexion"],
      ["la sesión vencida", new ErrorSupabase("JWT expired", 401, "PGRST301"), "sesion-vencida"],
      ["un permiso negado", new ErrorSupabase("Solo el coordinador", 403, "42501"), "error"],
      ["la función que no existe", new ErrorSupabase("Could not find the function", 404, "PGRST202"), "error"],
    ] as const)("%s vuelve como `ok: false`, no como excepción", async (_caso, falla, causa) => {
      const { cliente } = clienteCon({ inscripciones_dadas_de_baja_de_la_campania: falla });

      expect(await crearFuentePestanaRpc(cliente, AHORA).quitadosDeLaCampania(CAMPANIA)).toEqual({ ok: false, causa });
    });

    it("un id que no es una campaña no llama a la base", async () => {
      const { cliente, llamarRpc } = clienteCon({});

      expect(await crearFuentePestanaRpc(cliente, AHORA).quitadosDeLaCampania("no-es-un-id")).toEqual({ ok: false, causa: "error" });
      expect(llamarRpc).not.toHaveBeenCalled();
    });
  });

  it("una fecha que no es una fecha es una respuesta inesperada", async () => {
    const { cliente } = clienteCon(completas({ inscripciones_dadas_de_baja_de_la_campania: [quitado({ baja_en: "ayer" })] }));

    await expect(crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad()).rejects.toBeInstanceOf(RespuestaInesperada);
  });
});
