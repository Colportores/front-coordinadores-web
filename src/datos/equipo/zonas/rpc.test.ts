import { describe, expect, it, vi } from "vitest";

import type { FormaZona } from "@/datos/equipo/zonas/contrato";
import { COLOR_ZONA_SIN_COLOR } from "@/datos/equipo/zonas/paleta";
import { crearFuenteZonasRpc } from "@/datos/equipo/zonas/rpc";
import { ErrorSupabase, type ClienteRpc } from "@/datos/supabase/cliente";
import { RespuestaInesperada } from "@/datos/supabase/respuesta";
import { crearClienteRpc } from "@/datos/supabase/sdk";
import { crearSupabasePrueba, json, respuestaDeSesion } from "@/test/supabase";

const CAMPANIA = "11111111-1111-4111-8111-111111111111";
const MVD = "22222222-2222-4222-8222-222222222222";
const MVD_CATALOGO = "33333333-3333-4333-8333-333333333333";
const LAS_PIEDRAS = "44444444-4444-4444-8444-444444444444";
const LAS_PIEDRAS_CATALOGO = "55555555-5555-4555-8555-555555555555";
const ZONA_RADIAL = "66666666-6666-4666-8666-666666666666";
const ZONA_ESQUINAS = "77777777-7777-4777-8777-777777777777";
const DIEGO = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ANA = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SERGIO = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const CIRCULO = {
  type: "Polygon",
  coordinates: [
    [
      [-56.26, -34.87],
      [-56.25, -34.87],
      [-56.25, -34.86],
      [-56.26, -34.87],
    ],
  ],
};

type Respuesta = unknown | ((argumentos: Record<string, unknown>) => unknown);

/** Un cliente que contesta por nombre de RPC: el valor tal cual, el error que sea una excepción, o lo que devuelva la función. */
function clienteCon(respuestas: Record<string, Respuesta>) {
  const llamarRpc = vi.fn<(nombre: string, argumentos: Record<string, unknown>) => Promise<unknown>>(async (nombre, argumentos) => {
    if (!(nombre in respuestas)) throw new Error(`Sin respuesta preparada para ${nombre}`);
    const respuesta = respuestas[nombre];
    if (typeof respuesta === "function") return (respuesta as (a: Record<string, unknown>) => unknown)(argumentos);
    if (respuesta instanceof Error) throw respuesta;
    return respuesta;
  });
  return { cliente: { llamarRpc } as unknown as ClienteRpc, llamarRpc };
}

const rechazo = (codigo: string, mensaje: string, estado = 400) => new ErrorSupabase(mensaje, estado, codigo);

const campanias = [{ id: CAMPANIA, nombre: "Verano 2026", tipo: "VERANO", fecha_inicio: "2026-09-01", fecha_fin: "2026-12-31" }];

const ciudades = [
  { campania_ciudad_id: MVD, ciudad_id: MVD_CATALOGO, nombre: "Montevideo", lat_centro: -34.87, lon_centro: -56.26, zoom_inicial: 13, cantidad_zonas: 2 },
  { campania_ciudad_id: LAS_PIEDRAS, ciudad_id: LAS_PIEDRAS_CATALOGO, nombre: "Las Piedras", lat_centro: -34.73, lon_centro: -56.22, zoom_inicial: 14, cantidad_zonas: 0 },
];

const inscriptos = [
  { usuario_id: DIEGO, nombre: "Diego", apellido: "Rocha", zona_id: ZONA_RADIAL, zona_nombre: "Paso de la Arena", suspendido: false, email: "diego@example.com", estado: "ACTIVA" },
  { usuario_id: ANA, nombre: "Ana", apellido: "Martínez", zona_id: null, zona_nombre: null, suspendido: false, email: "ana@example.com", estado: "ACTIVA" },
  { usuario_id: SERGIO, nombre: "", apellido: "", zona_id: null, zona_nombre: null, suspendido: true, email: "sergio@example.com", estado: "SUSPENDIDA" },
];

const zonaRadial = {
  zona_id: ZONA_RADIAL,
  nombre: "Paso de la Arena",
  tipo_forma: "RADIAL",
  color: "#1F6E3A",
  centro_lat: -34.85,
  centro_lon: -56.24,
  radio_m: 600,
  poligono_geojson: CIRCULO,
  esquinas: null,
  colportores: [{ usuario_id: DIEGO, nombre: "Diego", apellido: "Rocha", suspendido: false }],
  ubicaciones_registradas: 64,
};

const zonaEsquinas = {
  zona_id: ZONA_ESQUINAS,
  nombre: "Belvedere",
  tipo_forma: "ESQUINAS",
  color: "#A98330",
  centro_lat: null,
  centro_lon: null,
  radio_m: null,
  poligono_geojson: CIRCULO,
  esquinas: [
    { orden: 2, lat: -34.88, lon: -56.27, calle_a: "Rusia", calle_b: null },
    { orden: 1, lat: -34.87, lon: -56.26, calle_a: "Pororó", calle_b: "Heredia" },
    { orden: 3, lat: -34.86, lon: -56.25, calle_a: null, calle_b: null },
  ],
  colportores: [],
  ubicaciones_registradas: 21,
};

/** Las cinco lecturas de la vista, con las dos zonas en Montevideo y ninguna en Las Piedras. */
function lecturas(cambios: Record<string, Respuesta> = {}) {
  return clienteCon({
    campanias_del_coordinador: campanias,
    ciudades_de_campania: ciudades,
    colportores_de_campania: inscriptos,
    zonas_de_ciudad: (a: Record<string, unknown>) => (a.p_campania_ciudad_id === MVD ? [zonaRadial, zonaEsquinas] : []),
    ...cambios,
  });
}

describe("fuente de la vista 24 contra las RPC", () => {
  describe("obtenerZonas", () => {
    it("trae la campaña con sus ciudades, zonas, colportores y ubicaciones, con las RPC del contrato", async () => {
      const { cliente, llamarRpc } = lecturas();

      const datos = await crearFuenteZonasRpc(cliente).obtenerZonas();

      expect(datos).toEqual({
        campaniaId: CAMPANIA,
        campania: "Verano 2026",
        ciudades: [
          {
            id: MVD,
            catalogoId: MVD_CATALOGO,
            nombre: "Montevideo",
            centro: { lon: -56.26, lat: -34.87 },
            zoom: 13,
            zonas: [
              {
                id: ZONA_RADIAL,
                nombre: "Paso de la Arena",
                tipoForma: "RADIAL",
                color: "#1F6E3A",
                centro: { lon: -56.24, lat: -34.85 },
                radioM: 600,
                poligonoGeojson: CIRCULO,
                colportores: [{ id: DIEGO, nombre: "Diego Rocha" }],
                ubicacionesRegistradas: 64,
              },
              {
                id: ZONA_ESQUINAS,
                nombre: "Belvedere",
                tipoForma: "ESQUINAS",
                color: "#A98330",
                esquinas: [
                  { lon: -56.26, lat: -34.87, calleA: "Pororó", calleB: "Heredia" },
                  { lon: -56.27, lat: -34.88, calleA: "Rusia", calleB: "" },
                  { lon: -56.25, lat: -34.86, calleA: "", calleB: "" },
                ],
                poligonoGeojson: CIRCULO,
                colportores: [],
                ubicacionesRegistradas: 21,
              },
            ],
            colportores: [
              { id: DIEGO, nombre: "Diego Rocha", zonaId: ZONA_RADIAL, zonaNombre: "Paso de la Arena" },
              { id: ANA, nombre: "Ana Martínez", zonaId: null, zonaNombre: null },
              { id: SERGIO, nombre: "sergio@example.com", zonaId: null, zonaNombre: null, suspendido: true },
            ],
          },
          expect.objectContaining({ id: LAS_PIEDRAS, catalogoId: LAS_PIEDRAS_CATALOGO, nombre: "Las Piedras", zoom: 14, zonas: [] }),
        ],
      });
      expect(llamarRpc.mock.calls).toEqual(
        expect.arrayContaining([
          ["campanias_del_coordinador", {}],
          ["ciudades_de_campania", expect.objectContaining({ p_campania_id: CAMPANIA })],
          ["colportores_de_campania", expect.objectContaining({ p_campania_id: CAMPANIA })],
          ["zonas_de_ciudad", { p_campania_id: CAMPANIA, p_campania_ciudad_id: MVD }],
          ["zonas_de_ciudad", { p_campania_id: CAMPANIA, p_campania_ciudad_id: LAS_PIEDRAS }],
        ]),
      );
      expect(llamarRpc).toHaveBeenCalledTimes(5);
    });

    it("toma la primera campaña del coordinador (las en curso vienen antes)", async () => {
      const otra = "99999999-9999-4999-8999-999999999999";
      const { cliente, llamarRpc } = lecturas({
        campanias_del_coordinador: [...campanias, { id: otra, nombre: "Otoño", tipo: "OTONO", fecha_inicio: "2027-03-01", fecha_fin: null }],
      });

      await crearFuenteZonasRpc(cliente).obtenerZonas();

      expect(llamarRpc).toHaveBeenCalledWith("ciudades_de_campania", expect.objectContaining({ p_campania_id: CAMPANIA }));
      expect(llamarRpc).not.toHaveBeenCalledWith("ciudades_de_campania", expect.objectContaining({ p_campania_id: otra }));
    });

    it("trabaja con la campaña que eligió la coordinadora en el topbar (#70), aunque no sea la primera ni haya empezado", async () => {
      const otra = "99999999-9999-4999-8999-999999999999";
      const { cliente, llamarRpc } = lecturas({
        campanias_del_coordinador: [...campanias, { id: otra, nombre: "Otoño", tipo: "OTONO", fecha_inicio: "2027-03-01", fecha_fin: null }],
      });

      const datos = await crearFuenteZonasRpc(cliente, async () => otra).obtenerZonas();

      expect(datos).toMatchObject({ campaniaId: otra, campania: "Otoño" });
      expect(llamarRpc).toHaveBeenCalledWith("ciudades_de_campania", expect.objectContaining({ p_campania_id: otra }));
      expect(llamarRpc).not.toHaveBeenCalledWith("ciudades_de_campania", expect.objectContaining({ p_campania_id: CAMPANIA }));
    });

    it("una elegida que ya no figura en su lista vuelve a la primera", async () => {
      const { cliente, llamarRpc } = lecturas();

      await crearFuenteZonasRpc(cliente, async () => "99999999-9999-4999-8999-999999999999").obtenerZonas();

      expect(llamarRpc).toHaveBeenCalledWith("ciudades_de_campania", expect.objectContaining({ p_campania_id: CAMPANIA }));
    });

    it("sin campaña (ninguna que no haya terminado) devuelve null y no pide nada más", async () => {
      const { cliente, llamarRpc } = lecturas({ campanias_del_coordinador: [] });

      expect(await crearFuenteZonasRpc(cliente).obtenerZonas()).toBeNull();
      expect(llamarRpc).toHaveBeenCalledTimes(1);
    });

    it("una campaña por empezar se lee: sin colportores inscriptos y con las ciudades y zonas que ya armó", async () => {
      const { cliente } = lecturas({ colportores_de_campania: [] });

      const datos = await crearFuenteZonasRpc(cliente).obtenerZonas();

      expect(datos?.ciudades[0].colportores).toEqual([]);
      expect(datos?.ciudades[0].zonas).toHaveLength(2);
    });

    it("una ciudad sin zonas llega con la lista vacía", async () => {
      const { cliente } = lecturas();

      const datos = await crearFuenteZonasRpc(cliente).obtenerZonas();

      expect(datos?.ciudades[1].zonas).toEqual([]);
    });

    it("«Ciudad colp.» (21/10): quien tiene zona aparece solo en la ciudad de esa zona; quien no tiene, en todas", async () => {
      const { cliente } = lecturas();

      const datos = await crearFuenteZonasRpc(cliente).obtenerZonas();

      const [montevideo, lasPiedras] = datos?.ciudades ?? [];
      expect(montevideo.colportores.map((c) => [c.id, c.zonaId])).toEqual([
        [DIEGO, ZONA_RADIAL],
        [ANA, null],
        [SERGIO, null],
      ]);
      expect(lasPiedras.colportores.map((c) => [c.id, c.zonaId])).toEqual([
        [ANA, null],
        [SERGIO, null],
      ]);
    });

    it("quien tiene zona en Las Piedras no figura en Montevideo", async () => {
      const { cliente } = lecturas({
        zonas_de_ciudad: (a: Record<string, unknown>) => (a.p_campania_ciudad_id === LAS_PIEDRAS ? [zonaRadial] : []),
      });

      const [montevideo, lasPiedras] = (await crearFuenteZonasRpc(cliente).obtenerZonas())?.ciudades ?? [];

      expect(montevideo.colportores.map((c) => c.id)).toEqual([ANA, SERGIO]);
      expect(lasPiedras.colportores.map((c) => c.id)).toEqual([DIEGO, ANA, SERGIO]);
    });

    it("una zona de una ciudad que ya no está en la campaña cuenta como sin zona: la persona figura en todas las ciudades, sin zona (09/12)", async () => {
      const ZONA_DE_CIUDAD_QUITADA = "99999999-9999-4999-8999-999999999999";
      const { cliente } = lecturas({
        colportores_de_campania: [
          { usuario_id: DIEGO, nombre: "Diego", apellido: "Rocha", zona_id: ZONA_DE_CIUDAD_QUITADA, zona_nombre: "Zona vieja", suspendido: false, email: "diego@example.com", estado: "ACTIVA" },
          { usuario_id: ANA, nombre: "Ana", apellido: "Martínez", zona_id: ZONA_RADIAL, zona_nombre: "Paso de la Arena", suspendido: false, email: "ana@example.com", estado: "ACTIVA" },
        ],
      });

      const [montevideo, lasPiedras] = (await crearFuenteZonasRpc(cliente).obtenerZonas())?.ciudades ?? [];

      // Diego: su zona ya no existe en ninguna ciudad de la campaña, así que figura sin zona en las dos. Ana sigue solo donde está su zona.
      expect(montevideo.colportores.map((c) => [c.id, c.zonaId, c.zonaNombre])).toEqual([
        [DIEGO, null, null],
        [ANA, ZONA_RADIAL, "Paso de la Arena"],
      ]);
      expect(lasPiedras.colportores.map((c) => [c.id, c.zonaId, c.zonaNombre])).toEqual([[DIEGO, null, null]]);
    });

    it("al agregar una ciudad, la nueva lista a los sin zona y no a quien ya trabaja en otra ciudad", async () => {
      const { cliente } = lecturas({
        zonas_de_ciudad: (a: Record<string, unknown>) => (a.p_campania_ciudad_id === MVD ? [zonaRadial, zonaEsquinas] : []),
      });

      const [, lasPiedras] = (await crearFuenteZonasRpc(cliente).obtenerZonas())?.ciudades ?? [];

      expect(lasPiedras.colportores.map((c) => c.id)).not.toContain(DIEGO);
    });

    it("una zona que se guardó sin color llega con el color de «sin color» y marcada `sinColor`; uno que no es #RRGGBB, también", async () => {
      const { cliente } = lecturas({
        zonas_de_ciudad: (a: Record<string, unknown>) =>
          a.p_campania_ciudad_id === MVD ? [{ ...zonaRadial, color: null }, { ...zonaEsquinas, color: "rojo" }] : [],
      });

      const datos = await crearFuenteZonasRpc(cliente).obtenerZonas();

      expect(datos?.ciudades[0].zonas.map((z) => z.color)).toEqual([COLOR_ZONA_SIN_COLOR, COLOR_ZONA_SIN_COLOR]);
      expect(datos?.ciudades[0].zonas.map((z) => z.sinColor)).toEqual([true, true]);
    });

    it("una zona con color propio no lleva `sinColor`", async () => {
      const { cliente } = lecturas({
        zonas_de_ciudad: (a: Record<string, unknown>) => (a.p_campania_ciudad_id === MVD ? [{ ...zonaRadial, color: "#1F6E3A" }] : []),
      });

      const [zona] = (await crearFuenteZonasRpc(cliente).obtenerZonas())?.ciudades[0].zonas ?? [];

      expect(zona.color).toBe("#1F6E3A");
      expect(zona).not.toHaveProperty("sinColor");
    });

    it("las esquinas salen por `orden` y una calle nula queda vacía, sin inventar un nombre", async () => {
      const { cliente } = lecturas();

      const datos = await crearFuenteZonasRpc(cliente).obtenerZonas();
      const belvedere = datos?.ciudades[0].zonas[1];

      expect(belvedere?.esquinas?.map((e) => [e.calleA, e.calleB])).toEqual([
        ["Pororó", "Heredia"],
        ["Rusia", ""],
        ["", ""],
      ]);
    });

    it("el colportor de una zona sin nombre ni apellido se nombra con su cuenta de la lista de inscriptos", async () => {
      const { cliente } = lecturas({
        zonas_de_ciudad: (a: Record<string, unknown>) =>
          a.p_campania_ciudad_id === MVD
            ? [{ ...zonaRadial, colportores: [{ usuario_id: SERGIO, nombre: "", apellido: "", suspendido: true }] }]
            : [],
      });

      const datos = await crearFuenteZonasRpc(cliente).obtenerZonas();

      expect(datos?.ciudades[0].zonas[0].colportores).toEqual([{ id: SERGIO, nombre: "sergio@example.com", suspendido: true }]);
    });

    it("si ni así tiene nombre, dice «Cuenta sin nombre» en vez de dejar la fila vacía", async () => {
      const { cliente } = lecturas({
        colportores_de_campania: [],
        zonas_de_ciudad: (a: Record<string, unknown>) =>
          a.p_campania_ciudad_id === MVD
            ? [{ ...zonaRadial, colportores: [{ usuario_id: SERGIO, nombre: " ", apellido: "", suspendido: false }] }]
            : [],
      });

      const datos = await crearFuenteZonasRpc(cliente).obtenerZonas();

      expect(datos?.ciudades[0].zonas[0].colportores).toEqual([{ id: SERGIO, nombre: "Cuenta sin nombre" }]);
    });

    it.each(["campanias_del_coordinador", "ciudades_de_campania", "colportores_de_campania", "zonas_de_ciudad"])(
      "si falla %s por la red NO se toma por una lista vacía: sale como excepción",
      async (rpc) => {
        const caida = new TypeError("fetch failed");
        const { cliente } = lecturas({ [rpc]: caida });

        await expect(crearFuenteZonasRpc(cliente).obtenerZonas()).rejects.toBe(caida);
      },
    );

    it.each([
      ["Supabase caído (500)", new ErrorSupabase("boom", 500)],
      ["límite de tráfico (429)", new ErrorSupabase("Too Many Requests", 429)],
      ["tiempo agotado (408)", new ErrorSupabase("Request Timeout", 408)],
      ["sesión vencida", new ErrorSupabase("JWT expired", 401, "PGRST301")],
      ["sin permiso (42501)", rechazo("42501", "Solo el coordinador de la campaña puede ver sus ciudades y zonas.", 403)],
      ["otro rechazo", rechazo("CZ012", "La ciudad no está en esta campaña.")],
    ])("%s no se toma por una lista vacía: sale como excepción", async (_caso, error) => {
      const { cliente } = lecturas({ ciudades_de_campania: error });

      await expect(crearFuenteZonasRpc(cliente).obtenerZonas()).rejects.toBe(error);
    });

    it.each([
      ["CZ011", "La campaña ya terminó y su mapa queda como estaba."],
      ["CZ001", "La campaña no existe. Elegí otra campaña."],
    ])("%s (la campaña terminó o se dio de baja entre una llamada y otra) es «sin campaña», no una caída", async (codigo, mensaje) => {
      const { cliente } = lecturas({ zonas_de_ciudad: rechazo(codigo, mensaje) });

      expect(await crearFuenteZonasRpc(cliente).obtenerZonas()).toBeNull();
    });

    it.each([
      ["una lista que no es una lista", { campanias_del_coordinador: { id: CAMPANIA } }],
      ["una ciudad sin nombre", { ciudades_de_campania: [{ ...ciudades[0], nombre: null }] }],
      ["un centro de ciudad que no es un número", { ciudades_de_campania: [{ ...ciudades[0], lat_centro: "-34.87" }] }],
      ["una forma desconocida", { zonas_de_ciudad: [{ ...zonaRadial, tipo_forma: "HEXAGONO" }] }],
      ["una zona radial sin centro", { zonas_de_ciudad: [{ ...zonaRadial, centro_lat: null }] }],
      ["una zona por esquinas sin esquinas", { zonas_de_ciudad: [{ ...zonaEsquinas, esquinas: null }] }],
      ["un polígono que no es un polígono", { zonas_de_ciudad: [{ ...zonaRadial, poligono_geojson: { type: "Point" } }] }],
      ["un polígono con una posición rota", { zonas_de_ciudad: [{ ...zonaRadial, poligono_geojson: { type: "Polygon", coordinates: [[[1, "x"]]] } }] }],
      ["sin la cantidad de ubicaciones", { zonas_de_ciudad: [{ ...zonaRadial, ubicaciones_registradas: null }] }],
      ["colportores de zona que no son una lista", { zonas_de_ciudad: [{ ...zonaRadial, colportores: "nadie" }] }],
      ["un inscripto sin email", { colportores_de_campania: [{ ...inscriptos[0], email: null }] }],
    ])("%s es una respuesta inesperada, no datos a medias", async (_caso, cambios) => {
      const { cliente } = lecturas(cambios);

      await expect(crearFuenteZonasRpc(cliente).obtenerZonas()).rejects.toBeInstanceOf(RespuestaInesperada);
    });
  });

  describe("zonas por esquinas conectadas (#179)", () => {
    it("la fuente ya no avisa que no puede dibujarlas", async () => {
      const { cliente } = lecturas();

      expect(await crearFuenteZonasRpc(cliente).obtenerZonas()).not.toHaveProperty("esquinasDisponibles");
    });
  });

  describe("esquinaMasCercana (esquina_mas_cercana, backend-supabase#25)", () => {
    const PUNTO = { lon: -56.2, lat: -34.9 };
    const cruce = { lon: -56.2012345, lat: -34.9001234, calle_a: "Heredia", calle_b: "Pororó", distancia_m: 12.3 };

    it("pide el cruce más cercano de la ciudad y lo devuelve con sus calles", async () => {
      const { cliente, llamarRpc } = clienteCon({ esquina_mas_cercana: [cruce] });

      expect(await crearFuenteZonasRpc(cliente).esquinaMasCercana(MVD, PUNTO)).toEqual({
        lon: -56.2012345,
        lat: -34.9001234,
        calleA: "Heredia",
        calleB: "Pororó",
      });
      expect(llamarRpc).toHaveBeenCalledWith("esquina_mas_cercana", { p_campania_ciudad_id: MVD, p_lon: -56.2, p_lat: -34.9 });
    });

    it("una calle sin nombre en OpenStreetMap queda vacía: no se inventa", async () => {
      const { cliente } = clienteCon({ esquina_mas_cercana: [{ ...cruce, calle_a: null, calle_b: null }] });

      expect(await crearFuenteZonasRpc(cliente).esquinaMasCercana(MVD, PUNTO)).toMatchObject({ calleA: "", calleB: "" });
    });

    it.each([
      ["CZ015", "Todavía no están cargadas las calles de esta ciudad. Pedile a un administrador que las cargue y volvé a intentar."],
      ["CZ011", "La campaña ya terminó y su mapa queda como estaba. Dibujá las zonas en una campaña activa o futura."],
      ["CZ008", "El punto está fuera del mapa. Marcalo de nuevo."],
    ])("%s vuelve como rechazo con el texto de la base, no como excepción", async (codigo, mensaje) => {
      const { cliente } = clienteCon({ esquina_mas_cercana: rechazo(codigo, mensaje) });

      expect(await crearFuenteZonasRpc(cliente).esquinaMasCercana(MVD, PUNTO)).toEqual({ rechazo: mensaje });
    });

    it("42501 dice quién puede cambiar el mapa; un código desconocido, un texto genérico que guía", async () => {
      const permiso = clienteCon({ esquina_mas_cercana: rechazo("42501", "permission denied for function esquina_mas_cercana", 403) });
      const raro = clienteCon({ esquina_mas_cercana: rechazo("PGRST202", "Could not find the function", 404) });

      expect(await crearFuenteZonasRpc(permiso.cliente).esquinaMasCercana(MVD, PUNTO)).toEqual({
        rechazo: "Solo el coordinador de la campaña o un administrador puede cambiar su mapa.",
      });
      expect(await crearFuenteZonasRpc(raro.cliente).esquinaMasCercana(MVD, PUNTO)).toEqual({
        rechazo: "No se pudo ubicar la esquina. Probá de nuevo más tarde.",
      });
    });

    it("una falla de conexión, de servicio o de sesión sigue como excepción", async () => {
      for (const error of [new TypeError("fetch failed"), new ErrorSupabase("boom", 503), new ErrorSupabase("JWT expired", 401, "PGRST301")]) {
        const { cliente } = clienteCon({ esquina_mas_cercana: error });
        await expect(crearFuenteZonasRpc(cliente).esquinaMasCercana(MVD, PUNTO)).rejects.toBe(error);
      }
    });

    it.each([
      ["una lista vacía", []],
      ["algo que no es una lista", cruce],
      ["un cruce sin posición", [{ ...cruce, lon: null }]],
      ["una calle que no es un texto", [{ ...cruce, calle_a: 7 }]],
    ])("%s es una respuesta inesperada, no una esquina inventada", async (_caso, respuesta) => {
      const { cliente } = clienteCon({ esquina_mas_cercana: respuesta });

      await expect(crearFuenteZonasRpc(cliente).esquinaMasCercana(MVD, PUNTO)).rejects.toBeInstanceOf(RespuestaInesperada);
    });

    it("una ciudad que no es un UUID se rechaza sin llamar a la base", async () => {
      const { cliente, llamarRpc } = clienteCon({});

      expect(await crearFuenteZonasRpc(cliente).esquinaMasCercana("montevideo", PUNTO)).toMatchObject({ rechazo: expect.stringContaining("La ciudad no está en esta campaña") });
      expect(llamarRpc).not.toHaveBeenCalled();
    });
  });

  describe("tramoPorCalles (tramo_por_calles, backend-supabase#25)", () => {
    const DESDE = { lon: -56.2, lat: -34.9 };
    const HASTA = { lon: -56.3, lat: -34.8 };

    it("pide el recorrido entre las dos esquinas y lo devuelve en orden, de una a la otra", async () => {
      const { cliente, llamarRpc } = clienteCon({
        tramo_por_calles: [
          { orden: 2, lon: -56.25, lat: -34.85 },
          { orden: 1, lon: -56.2, lat: -34.9 },
          { orden: 3, lon: -56.3, lat: -34.8 },
        ],
      });

      expect(await crearFuenteZonasRpc(cliente).tramoPorCalles(MVD, DESDE, HASTA)).toEqual([
        { lon: -56.2, lat: -34.9 },
        { lon: -56.25, lat: -34.85 },
        { lon: -56.3, lat: -34.8 },
      ]);
      expect(llamarRpc).toHaveBeenCalledWith("tramo_por_calles", {
        p_campania_ciudad_id: MVD,
        p_desde_lon: -56.2,
        p_desde_lat: -34.9,
        p_hasta_lon: -56.3,
        p_hasta_lat: -34.8,
      });
    });

    it.each([
      ["CZ016", "No hay un camino por las calles entre «Heredia y Pororó» y «Rusia». Elegí otra esquina que esté sobre la misma red de calles."],
      ["CZ015", "Todavía no están cargadas las calles de esta ciudad. Pedile a un administrador que las cargue y volvé a intentar."],
    ])("%s vuelve como rechazo con el texto de la base", async (codigo, mensaje) => {
      const { cliente } = clienteCon({ tramo_por_calles: rechazo(codigo, mensaje) });

      // Solo el «sin camino» va marcado: la vista le suma al aviso qué esquinas son (#182).
      expect(await crearFuenteZonasRpc(cliente).tramoPorCalles(MVD, DESDE, HASTA)).toEqual(
        codigo === "CZ016" ? { rechazo: mensaje, sinCamino: true } : { rechazo: mensaje },
      );
    });

    it("un código desconocido da el texto genérico; la red caída sigue como excepción", async () => {
      const raro = clienteCon({ tramo_por_calles: rechazo("57014", "canceling statement due to statement timeout") });
      const caida = new TypeError("fetch failed");
      const sinRed = clienteCon({ tramo_por_calles: caida });

      expect(await crearFuenteZonasRpc(raro.cliente).tramoPorCalles(MVD, DESDE, HASTA)).toEqual({
        rechazo: "No se pudo calcular el borde entre las esquinas. Probá de nuevo más tarde.",
      });
      await expect(crearFuenteZonasRpc(sinRed.cliente).tramoPorCalles(MVD, DESDE, HASTA)).rejects.toBe(caida);
    });

    it("un punto roto es una respuesta inesperada; una ciudad que no es un UUID no llega a la base", async () => {
      const roto = clienteCon({ tramo_por_calles: [{ orden: 1, lon: "x", lat: -34.9 }] });
      const sinLlamar = clienteCon({});

      await expect(crearFuenteZonasRpc(roto.cliente).tramoPorCalles(MVD, DESDE, HASTA)).rejects.toBeInstanceOf(RespuestaInesperada);
      expect(await crearFuenteZonasRpc(sinLlamar.cliente).tramoPorCalles("x", DESDE, HASTA)).toMatchObject({ rechazo: expect.any(String) });
      expect(sinLlamar.llamarRpc).not.toHaveBeenCalled();
    });
  });

  describe("vistaPreviaZona", () => {
    const radial: FormaZona = { tipoForma: "RADIAL", centro: { lon: -56.24, lat: -34.85 }, radioM: 400 };
    const respuestaPrevia = { guardada: false, zona: null, vertices: null, poligono_geojson: CIRCULO, ubicaciones_incluidas: 27 };

    it("llama a guardar_zona con p_vista_previa y devuelve el polígono y «Incluye N ubicaciones»", async () => {
      const { cliente, llamarRpc } = clienteCon({ guardar_zona: respuestaPrevia });

      const previa = await crearFuenteZonasRpc(cliente).vistaPreviaZona({ ciudadId: MVD, forma: radial });

      expect(previa).toEqual({ poligonoGeojson: CIRCULO, ubicacionesIncluidas: 27, superposicion: null, comparteCalle: null });
      expect(llamarRpc).toHaveBeenCalledWith("guardar_zona", {
        p_campania_ciudad_id: MVD,
        p_nombre: expect.stringMatching(/^[0-9a-f-]{36}$/),
        p_tipo_forma: "RADIAL",
        p_centro_lat: -34.85,
        p_centro_lon: -56.24,
        p_radio_m: 400,
        p_zona_id: null,
        p_vista_previa: true,
      });
    });

    it("el nombre que exige la base va distinto cada vez y no se parece al de ninguna zona", async () => {
      const { cliente, llamarRpc } = clienteCon({ guardar_zona: respuestaPrevia });
      const fuente = crearFuenteZonasRpc(cliente);

      await fuente.vistaPreviaZona({ ciudadId: MVD, forma: radial });
      await fuente.vistaPreviaZona({ ciudadId: MVD, forma: radial });

      const [primero, segundo] = llamarRpc.mock.calls.map(([, a]) => a.p_nombre as string);
      expect(primero).not.toBe(segundo);
      expect(primero.length).toBeLessThanOrEqual(40);
    });

    it("al editar manda la zona (no cuenta como repetida consigo misma) y redondea el radio a un entero", async () => {
      const { cliente, llamarRpc } = clienteCon({ guardar_zona: respuestaPrevia });

      await crearFuenteZonasRpc(cliente).vistaPreviaZona({ ciudadId: MVD, zonaId: ZONA_RADIAL, forma: { ...radial, radioM: 400.6 } });

      expect(llamarRpc).toHaveBeenCalledWith("guardar_zona", expect.objectContaining({ p_zona_id: ZONA_RADIAL, p_radio_m: 401 }));
    });

    it("nunca inventa una superposición ni una calle compartida: lo que no se entiende se saltea", async () => {
      const { cliente } = clienteCon({
        guardar_zona: {
          ...respuestaPrevia,
          superposiciones: [{ zona: "X" }, { nombre: "Sin forma", interseccion: { type: "Point", coordinates: [1, 2] } }, "x"],
          calles_compartidas: [{ nombre: "Belvedere", calle: null, punto: { type: "Point", coordinates: [-56.2, -34.9] } }, { calle: "Heredia" }],
        },
      });

      const previa = await crearFuenteZonasRpc(cliente).vistaPreviaZona({ ciudadId: MVD, forma: radial });

      expect(previa).toMatchObject({ superposicion: null, comparteCalle: null });
    });

    it("avisa con qué zona se superpone y da el borde de la parte común para pintarlo (superposiciones, 0038)", async () => {
      const comun = { type: "Polygon", coordinates: [[[-56.26, -34.87], [-56.25, -34.87], [-56.25, -34.86], [-56.26, -34.87]]] };
      const varias = { type: "MultiPolygon", coordinates: [[[[-56.2, -34.8], [-56.1, -34.8], [-56.1, -34.7], [-56.2, -34.8]]]] };
      const una = clienteCon({ guardar_zona: { ...respuestaPrevia, superposiciones: [{ zona_id: ZONA_ESQUINAS, nombre: "Belvedere", interseccion: comun }], calles_compartidas: [] } });
      const partida = clienteCon({ guardar_zona: { ...respuestaPrevia, superposiciones: [{ zona_id: ZONA_ESQUINAS, nombre: "Belvedere", interseccion: varias }] } });

      expect(await crearFuenteZonasRpc(una.cliente).vistaPreviaZona({ ciudadId: MVD, forma: radial })).toMatchObject({
        superposicion: {
          zonaNombre: "Belvedere",
          tramo: [
            { lon: -56.26, lat: -34.87 },
            { lon: -56.25, lat: -34.87 },
            { lon: -56.25, lat: -34.86 },
            { lon: -56.26, lat: -34.87 },
          ],
        },
        comparteCalle: null,
      });
      expect(await crearFuenteZonasRpc(partida.cliente).vistaPreviaZona({ ciudadId: MVD, forma: radial })).toMatchObject({
        superposicion: { zonaNombre: "Belvedere", tramo: expect.arrayContaining([{ lon: -56.2, lat: -34.8 }]) },
      });
    });

    it.each([
      ["CZ011", "La campaña ya terminó y su mapa queda como estaba. Dibujá las zonas en una campaña activa o futura.", 400],
      ["CZ012", "La ciudad no está en esta campaña. Agregala con «+ Agregar ciudad» y volvé a intentar.", 400],
      ["CZ001", "La campaña no existe. Elegí otra campaña.", 400],
      ["CZ004", "La zona no existe o ya se dio de baja. Recargá el mapa.", 400],
      ["CZ008", "El radio de la zona es de 4000 m y el máximo es 3000 m. Achicalo, o dividí el área en varias zonas.", 400],
    ] as const)("%s se devuelve como rechazo con el texto de la base (no como «sin conexión»)", async (codigo, mensaje, estado) => {
      const { cliente } = clienteCon({ guardar_zona: rechazo(codigo, mensaje, estado) });

      expect(await crearFuenteZonasRpc(cliente).vistaPreviaZona({ ciudadId: MVD, forma: radial })).toEqual({ rechazo: mensaje });
    });

    it("42501 dice quién puede cambiar el mapa; un código desconocido, un texto genérico que guía", async () => {
      const permiso = clienteCon({ guardar_zona: rechazo("42501", "permission denied for function guardar_zona", 403) });
      const raro = clienteCon({ guardar_zona: rechazo("22P02", "invalid input syntax for type uuid") });

      expect(await crearFuenteZonasRpc(permiso.cliente).vistaPreviaZona({ ciudadId: MVD, forma: radial })).toEqual({
        rechazo: "Solo el coordinador de la campaña o un administrador puede cambiar su mapa.",
      });
      expect(await crearFuenteZonasRpc(raro.cliente).vistaPreviaZona({ ciudadId: MVD, forma: radial })).toEqual({
        rechazo: "No se pudieron calcular las ubicaciones de la zona. Probá de nuevo más tarde.",
      });
    });

    it("una falla de conexión, de servicio o de sesión sigue como excepción", async () => {
      for (const error of [new TypeError("fetch failed"), new ErrorSupabase("boom", 503), new ErrorSupabase("JWT expired", 401, "PGRST301")]) {
        const { cliente } = clienteCon({ guardar_zona: error });
        await expect(crearFuenteZonasRpc(cliente).vistaPreviaZona({ ciudadId: MVD, forma: radial })).rejects.toBe(error);
      }
    });

    describe("por esquinas (#179)", () => {
      const esquinas: FormaZona = {
        tipoForma: "ESQUINAS",
        esquinas: [
          { lon: -56.26, lat: -34.87, calleA: "Heredia", calleB: "Pororó" },
          { lon: -56.25, lat: -34.87, calleA: "Heredia", calleB: "Rusia" },
          { lon: -56.25, lat: -34.86, calleA: "", calleB: "" },
        ],
        cerrada: true,
      };
      const enganchadas = [
        { orden: 1, lon: -56.2600001, lat: -34.8700001, calle_a: "Heredia", calle_b: "Pororó" },
        { orden: 2, lon: -56.2500001, lat: -34.8700001, calle_a: "Heredia", calle_b: "Rusia" },
        { orden: 3, lon: -56.2500001, lat: -34.8600001, calle_a: null, calle_b: null },
      ];
      const borde = [{ poligono_geojson: CIRCULO, esquinas: enganchadas }];

      it("arma el borde con poligono_por_calles y pide la vista previa con ese borde y las esquinas enganchadas, sin centro ni radio", async () => {
        const { cliente, llamarRpc } = clienteCon({ poligono_por_calles: borde, guardar_zona: respuestaPrevia });

        const previa = await crearFuenteZonasRpc(cliente).vistaPreviaZona({ ciudadId: MVD, zonaId: ZONA_ESQUINAS, forma: esquinas });

        expect(previa).toEqual({ poligonoGeojson: CIRCULO, ubicacionesIncluidas: 27, superposicion: null, comparteCalle: null });
        expect(llamarRpc).toHaveBeenNthCalledWith(1, "poligono_por_calles", {
          p_campania_ciudad_id: MVD,
          p_esquinas: [
            { lon: -56.26, lat: -34.87 },
            { lon: -56.25, lat: -34.87 },
            { lon: -56.25, lat: -34.86 },
          ],
        });
        expect(llamarRpc).toHaveBeenNthCalledWith(2, "guardar_zona", {
          p_campania_ciudad_id: MVD,
          p_nombre: expect.stringMatching(/^[0-9a-f-]{36}$/),
          p_tipo_forma: "ESQUINAS",
          p_vertices: enganchadas,
          p_poligono_geojson: CIRCULO,
          p_zona_id: ZONA_ESQUINAS,
          p_vista_previa: true,
        });
      });

      it("avisa la calle que comparte con otra zona, la primera que tenga nombre (calles_compartidas, 0059)", async () => {
        const { cliente } = clienteCon({
          poligono_por_calles: borde,
          guardar_zona: {
            ...respuestaPrevia,
            superposiciones: [],
            calles_compartidas: [
              { zona_id: ZONA_RADIAL, nombre: "Paso de la Arena", calle: null, punto: { type: "Point", coordinates: [-56.3, -34.9] } },
              { zona_id: ZONA_ESQUINAS, nombre: "Belvedere", calle: "Heredia", punto: { type: "Point", coordinates: [-56.255, -34.87] } },
            ],
          },
        });

        expect(await crearFuenteZonasRpc(cliente).vistaPreviaZona({ ciudadId: MVD, forma: esquinas })).toMatchObject({
          superposicion: null,
          comparteCalle: { calle: "Heredia", zonaNombre: "Belvedere", punto: { lon: -56.255, lat: -34.87 } },
        });
      });

      it("si la base no pudo calcular las calles compartidas (null), no hay aviso y la vista previa sigue", async () => {
        const { cliente } = clienteCon({ poligono_por_calles: borde, guardar_zona: { ...respuestaPrevia, superposiciones: [], calles_compartidas: null } });

        expect(await crearFuenteZonasRpc(cliente).vistaPreviaZona({ ciudadId: MVD, forma: esquinas })).toMatchObject({ comparteCalle: null, ubicacionesIncluidas: 27 });
      });

      it.each([
        ["CZ015", "Todavía no están cargadas las calles de esta ciudad. Pedile a un administrador que las cargue y volvé a intentar."],
        ["CZ016", "No hay un camino por las calles entre «Heredia y Pororó» y «Rusia». Elegí otra esquina que esté sobre la misma red de calles."],
        ["CZ008", "El borde por las calles no forma una zona: se cruza. Mové o quitá una esquina para que el recorrido no se cruce ni vuelva sobre una calle."],
      ])("%s al armar el borde vuelve como rechazo con el texto de la base, sin pedir la vista previa", async (codigo, mensaje) => {
        const { cliente, llamarRpc } = clienteCon({ poligono_por_calles: rechazo(codigo, mensaje) });

        expect(await crearFuenteZonasRpc(cliente).vistaPreviaZona({ ciudadId: MVD, forma: esquinas })).toEqual({ rechazo: mensaje });
        expect(llamarRpc).toHaveBeenCalledTimes(1);
      });

      it("un borde que no llega, o que llega roto, es una respuesta inesperada; la red caída, una excepción", async () => {
        const vacio = clienteCon({ poligono_por_calles: [] });
        const roto = clienteCon({ poligono_por_calles: [{ poligono_geojson: { type: "Point" }, esquinas: enganchadas }] });
        const sinEsquinas = clienteCon({ poligono_por_calles: [{ poligono_geojson: CIRCULO, esquinas: null }] });
        const caida = new TypeError("fetch failed");
        const sinRed = clienteCon({ poligono_por_calles: caida });

        for (const { cliente } of [vacio, roto, sinEsquinas]) {
          await expect(crearFuenteZonasRpc(cliente).vistaPreviaZona({ ciudadId: MVD, forma: esquinas })).rejects.toBeInstanceOf(RespuestaInesperada);
        }
        await expect(crearFuenteZonasRpc(sinRed.cliente).vistaPreviaZona({ ciudadId: MVD, forma: esquinas })).rejects.toBe(caida);
      });
    });

    it("un id que no es un UUID se rechaza sin llamar a la base", async () => {
      const { cliente, llamarRpc } = clienteCon({});
      const fuente = crearFuenteZonasRpc(cliente);

      expect(await fuente.vistaPreviaZona({ ciudadId: "montevideo", forma: radial })).toMatchObject({ rechazo: expect.stringContaining("La ciudad no está en esta campaña") });
      expect(await fuente.vistaPreviaZona({ ciudadId: MVD, zonaId: "x", forma: radial })).toMatchObject({ rechazo: expect.stringContaining("La zona no existe") });
      expect(llamarRpc).not.toHaveBeenCalled();
    });

    it("si la base contesta que guardó la zona en una vista previa, es una respuesta inesperada", async () => {
      const { cliente } = clienteCon({ guardar_zona: { ...respuestaPrevia, guardada: true } });

      await expect(crearFuenteZonasRpc(cliente).vistaPreviaZona({ ciudadId: MVD, forma: radial })).rejects.toBeInstanceOf(RespuestaInesperada);
    });
  });

  describe("guardarZona", () => {
    const radial: FormaZona = { tipoForma: "RADIAL", centro: { lon: -56.24, lat: -34.85 }, radioM: 400 };
    const guardada = {
      guardada: true,
      zona: {
        id: ZONA_RADIAL,
        nombre: "Casabó",
        campania_ciudad_id: MVD,
        tipo_forma: "RADIAL",
        centro_lat: -34.85,
        centro_lon: -56.24,
        radio_m: 400,
        poligono_geojson: CIRCULO,
        color: "#13407A",
        sync_version: 3,
      },
      vertices: [],
      poligono_geojson: CIRCULO,
      ubicaciones_incluidas: 27,
    };

    it("crea la zona con su nombre, forma y color, y devuelve la que quedó guardada", async () => {
      const { cliente, llamarRpc } = clienteCon({ guardar_zona: guardada });

      const resultado = await crearFuenteZonasRpc(cliente).guardarZona({ ciudadId: MVD, nombre: "Casabó", forma: radial, color: "#13407A" });

      expect(resultado).toEqual({
        ok: true,
        zona: {
          id: ZONA_RADIAL,
          nombre: "Casabó",
          tipoForma: "RADIAL",
          color: "#13407A",
          centro: { lon: -56.24, lat: -34.85 },
          radioM: 400,
          poligonoGeojson: CIRCULO,
          colportores: [],
          ubicacionesRegistradas: 27,
        },
      });
      expect(llamarRpc).toHaveBeenCalledWith("guardar_zona", {
        p_campania_ciudad_id: MVD,
        p_nombre: "Casabó",
        p_tipo_forma: "RADIAL",
        p_color: "#13407A",
        p_centro_lat: -34.85,
        p_centro_lon: -56.24,
        p_radio_m: 400,
        p_zona_id: null,
      });
    });

    it("al editar manda la zona y su color: guardar no se lo pisa", async () => {
      const { cliente, llamarRpc } = clienteCon({ guardar_zona: guardada });

      await crearFuenteZonasRpc(cliente).guardarZona({ ciudadId: MVD, zonaId: ZONA_RADIAL, nombre: "Casabó", forma: radial, color: "#1F6E3A" });

      expect(llamarRpc).toHaveBeenCalledWith("guardar_zona", expect.objectContaining({ p_zona_id: ZONA_RADIAL, p_color: "#1F6E3A" }));
    });

    it("sin un color válido no manda ninguno: la base lo permite y no se inventa uno", async () => {
      const { cliente, llamarRpc } = clienteCon({ guardar_zona: guardada });
      const fuente = crearFuenteZonasRpc(cliente);

      await fuente.guardarZona({ ciudadId: MVD, nombre: "Casabó", forma: radial });
      await fuente.guardarZona({ ciudadId: MVD, nombre: "Casabó", forma: radial, color: "azul" });

      for (const [, argumentos] of llamarRpc.mock.calls) expect(argumentos).not.toHaveProperty("p_color");
    });

    it("el radio va entero (la base pide un integer) y el nombre tal cual lo escribió: lo recorta y lo valida la base", async () => {
      const { cliente, llamarRpc } = clienteCon({ guardar_zona: guardada });

      await crearFuenteZonasRpc(cliente).guardarZona({ ciudadId: MVD, nombre: "  Casabó ", forma: { ...radial, radioM: 399.5 } });

      expect(llamarRpc).toHaveBeenCalledWith("guardar_zona", expect.objectContaining({ p_nombre: "  Casabó ", p_radio_m: 400 }));
    });

    it("una zona guardada sin color por la base vuelve con el color de «sin color»", async () => {
      const { cliente } = clienteCon({ guardar_zona: { ...guardada, zona: { ...guardada.zona, color: null } } });

      const resultado = await crearFuenteZonasRpc(cliente).guardarZona({ ciudadId: MVD, nombre: "Casabó", forma: radial });

      expect(resultado).toMatchObject({ ok: true, zona: { color: COLOR_ZONA_SIN_COLOR, sinColor: true } });
    });

    it.each([
      ["CZ001", "La campaña no existe. Elegí otra campaña."],
      ["CZ004", "La zona no existe o ya se dio de baja. Recargá el mapa."],
      ["CZ008", "Una zona radial necesita centro y un radio mayor a 0. Marcá el centro en el mapa y elegí el radio."],
      ["CZ009", "Ya hay una zona «Casabó» en esta ciudad de la campaña. Elegí otro nombre."],
      ["CZ009", "El nombre de la zona puede tener hasta 40 caracteres y el que escribiste tiene 41. Acortalo."],
      ["CZ009", "La zona necesita un nombre. Escribí uno."],
      ["CZ011", "La campaña ya terminó y su mapa queda como estaba. Dibujá las zonas en una campaña activa o futura."],
      ["CZ012", "La ciudad no está en esta campaña. Agregala con «+ Agregar ciudad» y volvé a intentar."],
    ])("%s vuelve como aviso con el texto de la base: «%s»", async (codigo, mensaje) => {
      const { cliente } = clienteCon({ guardar_zona: rechazo(codigo, mensaje) });

      expect(await crearFuenteZonasRpc(cliente).guardarZona({ ciudadId: MVD, nombre: "Casabó", forma: radial })).toEqual({ ok: false, mensaje });
    });

    it("sin permiso (42501) dice quién puede cambiar el mapa, aunque la base conteste en inglés", async () => {
      const { cliente } = clienteCon({ guardar_zona: rechazo("42501", "permission denied for function guardar_zona", 403) });

      expect(await crearFuenteZonasRpc(cliente).guardarZona({ ciudadId: MVD, nombre: "Casabó", forma: radial })).toEqual({
        ok: false,
        mensaje: "Solo el coordinador de la campaña o un administrador puede cambiar su mapa.",
      });
    });

    it("un código desconocido o un código conocido sin mensaje dan el texto genérico que guía", async () => {
      const desconocido = clienteCon({ guardar_zona: rechazo("PGRST202", "Could not find the function public.guardar_zona", 404) });
      const sinMensaje = clienteCon({ guardar_zona: rechazo("CZ011", "") });
      const esperado = { ok: false, mensaje: "No se pudo guardar la zona. Probá de nuevo más tarde." };

      expect(await crearFuenteZonasRpc(desconocido.cliente).guardarZona({ ciudadId: MVD, nombre: "x", forma: radial })).toEqual(esperado);
      expect(await crearFuenteZonasRpc(sinMensaje.cliente).guardarZona({ ciudadId: MVD, nombre: "x", forma: radial })).toEqual(esperado);
    });

    it("una falla de conexión, de servicio o de sesión NO es un rechazo: sale como excepción y se puede reintentar", async () => {
      for (const error of [new TypeError("fetch failed"), new ErrorSupabase("boom", 502), new ErrorSupabase("slow down", 429), new ErrorSupabase("JWT expired", 401, "PGRST301")]) {
        const { cliente } = clienteCon({ guardar_zona: error });
        await expect(crearFuenteZonasRpc(cliente).guardarZona({ ciudadId: MVD, nombre: "x", forma: radial })).rejects.toBe(error);
      }
    });

    describe("por esquinas (#179)", () => {
      const esquinas: FormaZona = {
        tipoForma: "ESQUINAS",
        esquinas: [
          { lon: -56.26, lat: -34.87, calleA: "Heredia", calleB: "Pororó" },
          { lon: -56.25, lat: -34.87, calleA: "Heredia", calleB: "Rusia" },
          { lon: -56.25, lat: -34.86, calleA: "", calleB: "" },
        ],
        cerrada: true,
      };
      const enganchadas = [
        { orden: 1, lon: -56.2600001, lat: -34.8700001, calle_a: "Heredia", calle_b: "Pororó" },
        { orden: 2, lon: -56.2500001, lat: -34.8700001, calle_a: "Heredia", calle_b: "Rusia" },
        { orden: 3, lon: -56.2500001, lat: -34.8600001, calle_a: null, calle_b: null },
      ];
      const borde = [{ poligono_geojson: CIRCULO, esquinas: enganchadas }];
      const guardadaPorEsquinas = {
        guardada: true,
        zona: {
          id: ZONA_ESQUINAS,
          nombre: "Santa Catalina",
          campania_ciudad_id: MVD,
          tipo_forma: "ESQUINAS",
          centro_lat: null,
          centro_lon: null,
          radio_m: null,
          poligono_geojson: CIRCULO,
          color: "#A98330",
          sync_version: 1,
        },
        // Las filas de `zona_vertice`, con sus columnas de más y sin orden garantizado.
        vertices: [
          { id: "v-2", zona_id: ZONA_ESQUINAS, ...enganchadas[1], created_by: DIEGO },
          { id: "v-1", zona_id: ZONA_ESQUINAS, ...enganchadas[0], created_by: DIEGO },
          { id: "v-3", zona_id: ZONA_ESQUINAS, ...enganchadas[2], created_by: DIEGO },
        ],
        poligono_geojson: CIRCULO,
        ubicaciones_incluidas: 31,
        superposiciones: [],
        calles_compartidas: [],
      };

      it("arma el borde, guarda con las esquinas enganchadas y devuelve la zona con sus esquinas en orden", async () => {
        const { cliente, llamarRpc } = clienteCon({ poligono_por_calles: borde, guardar_zona: guardadaPorEsquinas });

        const resultado = await crearFuenteZonasRpc(cliente).guardarZona({ ciudadId: MVD, nombre: "Santa Catalina", forma: esquinas, color: "#A98330" });

        expect(resultado).toEqual({
          ok: true,
          zona: {
            id: ZONA_ESQUINAS,
            nombre: "Santa Catalina",
            tipoForma: "ESQUINAS",
            color: "#A98330",
            esquinas: [
              { lon: -56.2600001, lat: -34.8700001, calleA: "Heredia", calleB: "Pororó" },
              { lon: -56.2500001, lat: -34.8700001, calleA: "Heredia", calleB: "Rusia" },
              { lon: -56.2500001, lat: -34.8600001, calleA: "", calleB: "" },
            ],
            poligonoGeojson: CIRCULO,
            colportores: [],
            ubicacionesRegistradas: 31,
          },
        });
        expect(llamarRpc).toHaveBeenNthCalledWith(1, "poligono_por_calles", expect.objectContaining({ p_campania_ciudad_id: MVD }));
        expect(llamarRpc).toHaveBeenNthCalledWith(2, "guardar_zona", {
          p_campania_ciudad_id: MVD,
          p_nombre: "Santa Catalina",
          p_color: "#A98330",
          p_tipo_forma: "ESQUINAS",
          p_vertices: enganchadas,
          p_poligono_geojson: CIRCULO,
          p_zona_id: null,
        });
      });

      it("al editar manda la zona; si el borde se rechaza, vuelve el aviso de la base y no se guarda nada", async () => {
        const edita = clienteCon({ poligono_por_calles: borde, guardar_zona: guardadaPorEsquinas });
        const mensaje = "No hay un camino por las calles entre «Heredia y Pororó» y «Rusia». Elegí otra esquina que esté sobre la misma red de calles.";
        const sinCamino = clienteCon({ poligono_por_calles: rechazo("CZ016", mensaje) });

        await crearFuenteZonasRpc(edita.cliente).guardarZona({ ciudadId: MVD, zonaId: ZONA_ESQUINAS, nombre: "Santa Catalina", forma: esquinas });
        expect(edita.llamarRpc).toHaveBeenLastCalledWith("guardar_zona", expect.objectContaining({ p_zona_id: ZONA_ESQUINAS }));

        expect(await crearFuenteZonasRpc(sinCamino.cliente).guardarZona({ ciudadId: MVD, nombre: "x", forma: esquinas })).toEqual({ ok: false, mensaje });
        expect(sinCamino.llamarRpc).toHaveBeenCalledTimes(1);
      });

      it("una zona por esquinas que vuelve sin sus esquinas es una respuesta inesperada, no una zona a medias", async () => {
        const { cliente } = clienteCon({ poligono_por_calles: borde, guardar_zona: { ...guardadaPorEsquinas, vertices: null } });

        await expect(crearFuenteZonasRpc(cliente).guardarZona({ ciudadId: MVD, nombre: "x", forma: esquinas })).rejects.toBeInstanceOf(RespuestaInesperada);
      });
    });

    it("un id que no es un UUID se rechaza sin llamar a la base", async () => {
      const { cliente, llamarRpc } = clienteCon({});
      const fuente = crearFuenteZonasRpc(cliente);

      expect(await fuente.guardarZona({ ciudadId: "x", nombre: "x", forma: radial })).toMatchObject({ ok: false });
      expect(await fuente.guardarZona({ ciudadId: MVD, zonaId: "x", nombre: "x", forma: radial })).toMatchObject({ ok: false });
      expect(llamarRpc).not.toHaveBeenCalled();
    });

    it("si la base no confirma que guardó la zona, es una respuesta inesperada y no una zona fantasma", async () => {
      const { cliente } = clienteCon({ guardar_zona: { ...guardada, guardada: false } });

      await expect(crearFuenteZonasRpc(cliente).guardarZona({ ciudadId: MVD, nombre: "x", forma: radial })).rejects.toBeInstanceOf(RespuestaInesperada);
    });
  });

  describe("asignarZona y quitarZona", () => {
    const fila = { id: "i-1", campania_id: CAMPANIA, usuario_id: ANA, zona_id: ZONA_RADIAL };

    it("asigna con asignar_zona y los ids que pidió la vista", async () => {
      const { cliente, llamarRpc } = clienteCon({ asignar_zona: fila });

      expect(await crearFuenteZonasRpc(cliente).asignarZona(CAMPANIA, ANA, ZONA_RADIAL)).toEqual({ ok: true });
      expect(llamarRpc).toHaveBeenCalledWith("asignar_zona", { p_campania_id: CAMPANIA, p_usuario_id: ANA, p_zona_id: ZONA_RADIAL });
    });

    it("quita con quitar_zona (deja al colportor sin zona)", async () => {
      const { cliente, llamarRpc } = clienteCon({ quitar_zona: { ...fila, zona_id: null } });

      expect(await crearFuenteZonasRpc(cliente).quitarZona(CAMPANIA, ANA)).toEqual({ ok: true });
      expect(llamarRpc).toHaveBeenCalledWith("quitar_zona", { p_campania_id: CAMPANIA, p_usuario_id: ANA });
    });

    it.each([
      ["CZ001", "La campaña no existe."],
      ["CZ002", "La campaña no está activa."],
      ["CZ003", "El colportor no está en esta campaña."],
      ["CZ004", "La zona no existe o ya se dio de baja. Recargá el mapa."],
      ["CZ005", "La ciudad de esa zona ya no está en «Verano 2026». Elegí una zona de otra ciudad de la campaña o volvé a agregar la ciudad."],
      ["CZ006", "La zona es de otra campaña. Elegí una zona de «Verano 2026»."],
      ["CZ014", "Cuenta suspendida. Pedile a un administrador que la reactive."],
    ])("asignar: %s vuelve como aviso con el texto de la base", async (codigo, mensaje) => {
      const { cliente } = clienteCon({ asignar_zona: rechazo(codigo, mensaje) });

      expect(await crearFuenteZonasRpc(cliente).asignarZona(CAMPANIA, ANA, ZONA_RADIAL)).toEqual({ ok: false, mensaje });
    });

    it.each([
      ["CZ001", "La campaña no existe."],
      ["CZ002", "La campaña no está activa."],
      ["CZ003", "El colportor no está en esta campaña."],
    ])("quitar: %s vuelve como aviso con el texto de la base", async (codigo, mensaje) => {
      const { cliente } = clienteCon({ quitar_zona: rechazo(codigo, mensaje) });

      expect(await crearFuenteZonasRpc(cliente).quitarZona(CAMPANIA, ANA)).toEqual({ ok: false, mensaje });
    });

    it("sin permiso (42501) dice quién puede asignar zonas; un código desconocido, un texto genérico", async () => {
      const permiso = clienteCon({ asignar_zona: rechazo("42501", "permission denied", 403), quitar_zona: rechazo("42501", "permission denied", 403) });
      const raro = clienteCon({ asignar_zona: rechazo("23503", "foreign key"), quitar_zona: rechazo("23503", "foreign key") });

      expect(await crearFuenteZonasRpc(permiso.cliente).asignarZona(CAMPANIA, ANA, ZONA_RADIAL)).toEqual({
        ok: false,
        mensaje: "Solo el coordinador de la campaña puede asignar zonas en ella.",
      });
      expect(await crearFuenteZonasRpc(permiso.cliente).quitarZona(CAMPANIA, ANA)).toMatchObject({ mensaje: "Solo el coordinador de la campaña puede asignar zonas en ella." });
      expect(await crearFuenteZonasRpc(raro.cliente).asignarZona(CAMPANIA, ANA, ZONA_RADIAL)).toEqual({
        ok: false,
        mensaje: "No se pudo asignar la zona. Probá de nuevo más tarde.",
      });
      expect(await crearFuenteZonasRpc(raro.cliente).quitarZona(CAMPANIA, ANA)).toEqual({
        ok: false,
        mensaje: "No se pudo quitar la zona. Probá de nuevo más tarde.",
      });
    });

    it("la red caída, el servicio caído y la sesión vencida no son rechazos: salen como excepción", async () => {
      for (const error of [new TypeError("fetch failed"), new ErrorSupabase("boom", 500), new ErrorSupabase("JWT expired", 401, "PGRST301")]) {
        const { cliente } = clienteCon({ asignar_zona: error, quitar_zona: error });
        await expect(crearFuenteZonasRpc(cliente).asignarZona(CAMPANIA, ANA, ZONA_RADIAL)).rejects.toBe(error);
        await expect(crearFuenteZonasRpc(cliente).quitarZona(CAMPANIA, ANA)).rejects.toBe(error);
      }
    });

    it("un id que no es un UUID se rechaza sin llamar a la base", async () => {
      const { cliente, llamarRpc } = clienteCon({});
      const fuente = crearFuenteZonasRpc(cliente);

      expect(await fuente.asignarZona(CAMPANIA, "ana", ZONA_RADIAL)).toMatchObject({ ok: false });
      expect(await fuente.asignarZona(CAMPANIA, ANA, "zona")).toMatchObject({ ok: false });
      expect(await fuente.quitarZona(CAMPANIA, "ana")).toMatchObject({ ok: false });
      expect(llamarRpc).not.toHaveBeenCalled();
    });
  });

  describe("eliminarZona", () => {
    const baja = { dada_de_baja: true, zona: { id: ZONA_RADIAL }, colportores_asignados: [{ usuario_id: DIEGO }], colportores_sin_zona: 1, ubicaciones_incluidas: 64 };

    it("da de baja con baja_zona y cuenta a los colportores que quedaron sin zona", async () => {
      const { cliente, llamarRpc } = clienteCon({ baja_zona: baja });

      expect(await crearFuenteZonasRpc(cliente).eliminarZona(CAMPANIA, ZONA_RADIAL)).toEqual({ ok: true, colportoresSinZona: 1 });
      expect(llamarRpc).toHaveBeenCalledWith("baja_zona", { p_zona_id: ZONA_RADIAL });
    });

    it.each([
      ["CZ001", "La campaña no existe. Elegí otra campaña."],
      ["CZ004", "La zona no existe o ya se dio de baja. Recargá el mapa."],
      ["CZ011", "La campaña ya terminó y su mapa queda como estaba. Dibujá las zonas en una campaña activa o futura."],
    ])("%s vuelve como aviso con el texto de la base", async (codigo, mensaje) => {
      const { cliente } = clienteCon({ baja_zona: rechazo(codigo, mensaje) });

      expect(await crearFuenteZonasRpc(cliente).eliminarZona(CAMPANIA, ZONA_RADIAL)).toEqual({ ok: false, mensaje });
    });

    it("sin permiso (42501) y un código desconocido dan textos que guían", async () => {
      const permiso = clienteCon({ baja_zona: rechazo("42501", "permission denied", 403) });
      const raro = clienteCon({ baja_zona: rechazo("XX000", "boom") });

      expect(await crearFuenteZonasRpc(permiso.cliente).eliminarZona(CAMPANIA, ZONA_RADIAL)).toEqual({
        ok: false,
        mensaje: "Solo el coordinador de la campaña o un administrador puede cambiar su mapa.",
      });
      expect(await crearFuenteZonasRpc(raro.cliente).eliminarZona(CAMPANIA, ZONA_RADIAL)).toEqual({
        ok: false,
        mensaje: "No se pudo eliminar la zona. Probá de nuevo más tarde.",
      });
    });

    it("la red caída y la sesión vencida salen como excepción", async () => {
      for (const error of [new TypeError("fetch failed"), new ErrorSupabase("JWT expired", 401, "PGRST301")]) {
        const { cliente } = clienteCon({ baja_zona: error });
        await expect(crearFuenteZonasRpc(cliente).eliminarZona(CAMPANIA, ZONA_RADIAL)).rejects.toBe(error);
      }
    });

    it("si la base no confirma la baja o no cuenta a los colportores, es una respuesta inesperada", async () => {
      for (const respuesta of [{ ...baja, dada_de_baja: false }, { ...baja, colportores_sin_zona: null }, null]) {
        const { cliente } = clienteCon({ baja_zona: respuesta });
        await expect(crearFuenteZonasRpc(cliente).eliminarZona(CAMPANIA, ZONA_RADIAL)).rejects.toBeInstanceOf(RespuestaInesperada);
      }
    });

    it("un id que no es un UUID se rechaza sin llamar a la base", async () => {
      const { cliente, llamarRpc } = clienteCon({});

      expect(await crearFuenteZonasRpc(cliente).eliminarZona(CAMPANIA, "zona")).toMatchObject({ ok: false });
      expect(llamarRpc).not.toHaveBeenCalled();
    });
  });

  describe("buscarCiudades", () => {
    const catalogo = [
      { ciudad_id: LAS_PIEDRAS_CATALOGO, nombre: "Las Piedras", departamento: "Canelones" },
      { ciudad_id: MVD_CATALOGO, nombre: "Montevideo", departamento: null },
    ];

    it("busca en el catálogo de la campaña por el texto y trae el departamento (null en una ciudad vieja sin cargar)", async () => {
      const { cliente, llamarRpc } = clienteCon({ ciudades_del_catalogo: catalogo });

      const encontradas = await crearFuenteZonasRpc(cliente).buscarCiudades(CAMPANIA, "  pie ");

      expect(encontradas).toEqual([
        { id: LAS_PIEDRAS_CATALOGO, nombre: "Las Piedras", departamento: "Canelones" },
        { id: MVD_CATALOGO, nombre: "Montevideo", departamento: null },
      ]);
      expect(llamarRpc).toHaveBeenCalledWith("ciudades_del_catalogo", { p_campania_id: CAMPANIA, p_texto: "pie" });
    });

    it("sin texto pide todo el catálogo (p_texto nulo) y corta lo que se escribe a 100 caracteres", async () => {
      const { cliente, llamarRpc } = clienteCon({ ciudades_del_catalogo: [] });
      const fuente = crearFuenteZonasRpc(cliente);

      expect(await fuente.buscarCiudades(CAMPANIA, "   ")).toEqual([]);
      await fuente.buscarCiudades(CAMPANIA, "a".repeat(300));

      expect(llamarRpc.mock.calls[0][1]).toEqual({ p_campania_id: CAMPANIA, p_texto: null });
      expect(llamarRpc.mock.calls[1][1]).toEqual({ p_campania_id: CAMPANIA, p_texto: "a".repeat(100) });
    });

    it("una falla NO se toma por «no hay ciudades»: sale como excepción, sea de red o un rechazo", async () => {
      for (const error of [new TypeError("fetch failed"), new ErrorSupabase("boom", 500), rechazo("CZ011", "La campaña ya terminó."), rechazo("42501", "no", 403)]) {
        const { cliente } = clienteCon({ ciudades_del_catalogo: error });
        await expect(crearFuenteZonasRpc(cliente).buscarCiudades(CAMPANIA, "mon")).rejects.toBe(error);
      }
    });

    it("una respuesta con otra forma es inesperada", async () => {
      const { cliente } = clienteCon({ ciudades_del_catalogo: [{ ciudad_id: MVD_CATALOGO }] });

      await expect(crearFuenteZonasRpc(cliente).buscarCiudades(CAMPANIA, "")).rejects.toBeInstanceOf(RespuestaInesperada);
    });

    it("un departamento que no es un texto es una respuesta inesperada", async () => {
      const { cliente } = clienteCon({ ciudades_del_catalogo: [{ ciudad_id: MVD_CATALOGO, nombre: "Montevideo", departamento: 3 }] });

      await expect(crearFuenteZonasRpc(cliente).buscarCiudades(CAMPANIA, "")).rejects.toBeInstanceOf(RespuestaInesperada);
    });

    it("dos ciudades con el mismo nombre se distinguen por el departamento", async () => {
      const { cliente } = clienteCon({
        ciudades_del_catalogo: [
          { ciudad_id: LAS_PIEDRAS_CATALOGO, nombre: "San José", departamento: "San José" },
          { ciudad_id: MVD_CATALOGO, nombre: "San José", departamento: "Flores" },
        ],
      });

      const encontradas = await crearFuenteZonasRpc(cliente).buscarCiudades(CAMPANIA, "san jose");

      expect(encontradas.map((c) => [c.id, c.nombre, c.departamento])).toEqual([
        [LAS_PIEDRAS_CATALOGO, "San José", "San José"],
        [MVD_CATALOGO, "San José", "Flores"],
      ]);
    });
  });

  describe("agregarCiudad", () => {
    const filaAgregada = { id: LAS_PIEDRAS, campania_id: CAMPANIA, ciudad_id: LAS_PIEDRAS_CATALOGO, deleted_at: null };

    it("agrega con agregar_ciudad_a_campania y devuelve la ciudad armada con sus zonas y colportores", async () => {
      const { cliente, llamarRpc } = lecturas({
        agregar_ciudad_a_campania: filaAgregada,
        zonas_de_ciudad: (a: Record<string, unknown>) => (a.p_campania_ciudad_id === LAS_PIEDRAS ? [zonaRadial] : []),
      });

      const resultado = await crearFuenteZonasRpc(cliente).agregarCiudad(CAMPANIA, LAS_PIEDRAS_CATALOGO);

      expect(resultado).toMatchObject({
        ok: true,
        ciudad: {
          id: LAS_PIEDRAS,
          catalogoId: LAS_PIEDRAS_CATALOGO,
          nombre: "Las Piedras",
          zoom: 14,
          zonas: [expect.objectContaining({ id: ZONA_RADIAL })],
          colportores: [expect.objectContaining({ id: DIEGO }), expect.objectContaining({ id: ANA }), expect.objectContaining({ id: SERGIO })],
        },
      });
      expect(llamarRpc).toHaveBeenCalledWith("agregar_ciudad_a_campania", { p_campania_id: CAMPANIA, p_ciudad_id: LAS_PIEDRAS_CATALOGO });
      // Devuelve solo la ciudad nueva, pero lee las zonas de las ciudades vivas: así sabe si la zona de cada inscripto existe todavía.
      expect(llamarRpc.mock.calls.filter(([nombre]) => nombre === "zonas_de_ciudad").map(([, a]) => (a as Record<string, unknown>).p_campania_ciudad_id).sort()).toEqual([LAS_PIEDRAS, MVD].sort());
    });

    it("la zona de una ciudad que ya no está en la campaña cuenta como sin zona también en la ciudad que se acaba de agregar", async () => {
      const ZONA_DE_CIUDAD_QUITADA = "99999999-9999-4999-8999-999999999999";
      const { cliente } = lecturas({
        agregar_ciudad_a_campania: filaAgregada,
        colportores_de_campania: [
          { usuario_id: DIEGO, nombre: "Diego", apellido: "Rocha", zona_id: ZONA_DE_CIUDAD_QUITADA, zona_nombre: "Zona vieja", suspendido: false, email: "diego@example.com", estado: "ACTIVA" },
        ],
        zonas_de_ciudad: () => [],
      });

      const resultado = await crearFuenteZonasRpc(cliente).agregarCiudad(CAMPANIA, LAS_PIEDRAS_CATALOGO);

      expect(resultado).toMatchObject({ ok: true, ciudad: { colportores: [expect.objectContaining({ id: DIEGO, zonaId: null, zonaNombre: null })] } });
    });

    it.each([
      ["CZ001", "La campaña no existe. Elegí otra campaña."],
      ["CZ011", "La campaña ya terminó y su mapa queda como estaba. Dibujá las zonas en una campaña activa o futura."],
      ["CZ013", "La ciudad no está en el catálogo. Pedile a un administrador que la cargue."],
    ])("%s vuelve como aviso con el texto de la base", async (codigo, mensaje) => {
      const { cliente } = lecturas({ agregar_ciudad_a_campania: rechazo(codigo, mensaje) });

      expect(await crearFuenteZonasRpc(cliente).agregarCiudad(CAMPANIA, LAS_PIEDRAS_CATALOGO)).toEqual({ ok: false, mensaje });
    });

    it("sin permiso (42501) y un código desconocido dan textos que guían", async () => {
      const permiso = lecturas({ agregar_ciudad_a_campania: rechazo("42501", "permission denied", 403) });
      const raro = lecturas({ agregar_ciudad_a_campania: rechazo("23505", "duplicate key") });

      expect(await crearFuenteZonasRpc(permiso.cliente).agregarCiudad(CAMPANIA, LAS_PIEDRAS_CATALOGO)).toEqual({
        ok: false,
        mensaje: "Solo el coordinador de la campaña o un administrador puede cambiar su mapa.",
      });
      expect(await crearFuenteZonasRpc(raro.cliente).agregarCiudad(CAMPANIA, LAS_PIEDRAS_CATALOGO)).toEqual({
        ok: false,
        mensaje: "No se pudo agregar la ciudad. Probá de nuevo más tarde.",
      });
    });

    it("si la ciudad se agregó pero la lectura posterior falla por la red, sale como excepción: tocar «Agregar» de nuevo es seguro", async () => {
      const caida = new TypeError("fetch failed");
      const primera = lecturas({ agregar_ciudad_a_campania: filaAgregada, ciudades_de_campania: caida });
      await expect(crearFuenteZonasRpc(primera.cliente).agregarCiudad(CAMPANIA, LAS_PIEDRAS_CATALOGO)).rejects.toBe(caida);

      // Agregar es idempotente en la base: devuelve la misma fila.
      const segunda = lecturas({ agregar_ciudad_a_campania: filaAgregada });
      expect(await crearFuenteZonasRpc(segunda.cliente).agregarCiudad(CAMPANIA, LAS_PIEDRAS_CATALOGO)).toMatchObject({ ok: true });
    });

    it("la red caída al agregar sale como excepción", async () => {
      const caida = new TypeError("fetch failed");
      const { cliente } = lecturas({ agregar_ciudad_a_campania: caida });

      await expect(crearFuenteZonasRpc(cliente).agregarCiudad(CAMPANIA, LAS_PIEDRAS_CATALOGO)).rejects.toBe(caida);
    });

    it("si la ciudad recién agregada no figura en la campaña, es una respuesta inesperada", async () => {
      const { cliente } = lecturas({ agregar_ciudad_a_campania: { ...filaAgregada, id: "99999999-9999-4999-8999-999999999999" } });

      await expect(crearFuenteZonasRpc(cliente).agregarCiudad(CAMPANIA, LAS_PIEDRAS_CATALOGO)).rejects.toBeInstanceOf(RespuestaInesperada);
    });

    it("un id del catálogo que no es un UUID se rechaza sin llamar a la base", async () => {
      const { cliente, llamarRpc } = clienteCon({});

      expect(await crearFuenteZonasRpc(cliente).agregarCiudad(CAMPANIA, "cat-salto")).toMatchObject({ ok: false });
      expect(llamarRpc).not.toHaveBeenCalled();
    });
  });

  describe("con el cliente de verdad (supabase-js sobre un PostgREST falso)", () => {
    it("un rechazo CZ011 de PostgREST (400) se traduce con el texto de la base, y viaja por POST con el JWT del coordinador", async () => {
      const mensaje = "La campaña ya terminó y su mapa queda como estaba. Dibujá las zonas en una campaña activa o futura.";
      const { supabase, llamadas } = crearSupabasePrueba((l) =>
        l.ruta === "/auth/v1/token" ? respuestaDeSesion({ token: "token-del-coordinador" }) : json({ code: "CZ011", message: mensaje, details: null, hint: null }, 400),
      );
      await supabase.auth.signInWithPassword({ email: "coordinador@example.com", password: "clave" });

      const resultado = await crearFuenteZonasRpc(crearClienteRpc(supabase)).guardarZona({
        ciudadId: MVD,
        nombre: "Casabó",
        forma: { tipoForma: "RADIAL", centro: { lon: -56.24, lat: -34.85 }, radioM: 400 },
      });

      expect(resultado).toEqual({ ok: false, mensaje });
      expect(llamadas.find((l) => l.ruta === "/rest/v1/rpc/guardar_zona")).toMatchObject({
        metodo: "POST",
        token: "token-del-coordinador",
        cuerpo: { p_campania_ciudad_id: MVD, p_nombre: "Casabó", p_tipo_forma: "RADIAL", p_radio_m: 400 },
      });
    });

    it("un 403 de permiso se traduce; la sesión vencida (401 PGRST301) y la caída de red siguen como excepción", async () => {
      const permiso = crearSupabasePrueba(() => json({ code: "42501", message: "permission denied for function asignar_zona", details: null, hint: null }, 403));
      const vencida = crearSupabasePrueba(() => json({ code: "PGRST301", message: "JWT expired", details: null, hint: null }, 401));
      const sinRed = crearSupabasePrueba(() => {
        throw new TypeError("fetch failed");
      });

      expect(await crearFuenteZonasRpc(crearClienteRpc(permiso.supabase)).asignarZona(CAMPANIA, ANA, ZONA_RADIAL)).toEqual({
        ok: false,
        mensaje: "Solo el coordinador de la campaña puede asignar zonas en ella.",
      });
      await expect(crearFuenteZonasRpc(crearClienteRpc(vencida.supabase)).asignarZona(CAMPANIA, ANA, ZONA_RADIAL)).rejects.toBeInstanceOf(ErrorSupabase);
      await expect(crearFuenteZonasRpc(crearClienteRpc(sinRed.supabase)).asignarZona(CAMPANIA, ANA, ZONA_RADIAL)).rejects.toBeTruthy();
      await expect(crearFuenteZonasRpc(crearClienteRpc(sinRed.supabase)).obtenerZonas()).rejects.toBeTruthy();
    });

    it("una lectura con 5xx no se toma por una campaña sin ciudades", async () => {
      const { supabase } = crearSupabasePrueba(() => json({ message: "boom" }, 503));

      await expect(crearFuenteZonasRpc(crearClienteRpc(supabase)).obtenerZonas()).rejects.toBeInstanceOf(ErrorSupabase);
    });
  });
});
