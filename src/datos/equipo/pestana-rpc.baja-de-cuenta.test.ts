import { describe, expect, it, vi } from "vitest";

import { crearFuentePestanaRpc } from "@/datos/equipo/pestana-rpc";
import { ErrorSupabase, type ClienteRpc } from "@/datos/supabase/cliente";
import { RespuestaInesperada } from "@/datos/supabase/respuesta";

/** #242 (HU-AUTH-013, backend-supabase#343, migración 0219): Equipo sabe quién tiene la cuenta dada de baja y quién la dio. */

const CAMPANIA = "11111111-1111-4111-8111-111111111111";
const LUCIA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BRUNO = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const CARLA = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const RIVERA = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const AHORA = () => new Date("2026-12-03T15:00:00Z");

const campania = { id: CAMPANIA, nombre: "Verano 2027", tipo: "VERANO", fecha_inicio: "2026-11-01", fecha_fin: "2027-02-28" };
const ciudades = [{ campania_ciudad_id: "x1", ciudad_id: RIVERA, nombre: "Rivera", departamento: "Rivera", lat_centro: 0, lon_centro: 0, zoom_inicial: 12, cantidad_zonas: 1 }];

function persona(id: string, nombre: string, extra: Record<string, unknown> = {}) {
  return {
    colportor_id: id,
    nombre,
    apellido: "Prueba",
    ciudad_id: RIVERA,
    ciudad_nombre: "Rivera",
    zona_id: `z-${nombre}`,
    zona_nombre: "Centro",
    zona_desde: "2026-11-02",
    zona_desde_inicial: false,
    zonas_anteriores: [],
    casas_registradas: 25,
    ...extra,
  };
}

function clienteCon(zonas: unknown[]) {
  const respuestas: Record<string, unknown> = {
    mi_perfil: [{ usuario_id: "m", nombre: "Marta", apellido: "Rivas" }],
    campanias_del_coordinador: [campania],
    ciudades_de_campania: ciudades,
    zonas_por_colportor: zonas,
    historial_de_acompaniamientos: [],
    acompaniamientos_por_colportor: [],
    colportores_de_campania: [],
    // Sin la 0224 publicada (los quitados de la campaña): el filtro «Dados de baja» queda con las cuentas dadas de baja, como antes.
    inscripciones_dadas_de_baja_de_la_campania: new ErrorSupabase("Could not find the function", 404, "PGRST202"),
    carreras_de_beca: new ErrorSupabase("Could not find the function", 404, "PGRST202"),
    becas_de_campania: new ErrorSupabase("Could not find the function", 404, "PGRST202"),
  };
  const llamarRpc = vi.fn(async (nombre: string) => {
    const respuesta = respuestas[nombre];
    if (respuesta instanceof Error) throw respuesta;
    return respuesta;
  });
  return { llamarRpc } as unknown as ClienteRpc;
}

describe("Equipo · la cuenta dada de baja de una persona inscripta", () => {
  it("la persona sigue en la lista, con su zona y sus casas, y con la baja: quién la dio y cuándo", async () => {
    const cliente = clienteCon([
      persona(LUCIA, "Lucía", { cuenta_dada_de_baja_en: "2026-12-02T15:00:00+00:00", cuenta_dada_de_baja_origen: "PROPIA" }),
      persona(BRUNO, "Bruno", { cuenta_dada_de_baja_en: "2026-11-20T12:00:00+00:00", cuenta_dada_de_baja_origen: "ADMIN" }),
      persona(CARLA, "Carla", { cuenta_dada_de_baja_en: null, cuenta_dada_de_baja_origen: null }),
    ]);

    const datos = await crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad();

    const [lucia, bruno, carla] = datos?.colportores ?? [];
    expect(lucia).toMatchObject({
      id: LUCIA,
      nombre: "Lucía Prueba",
      zonaActual: { nombre: "Centro" },
      casasRegistradas: 25,
      cuentaDadaDeBaja: { origen: "PROPIA", en: "2026-12-02" },
    });
    expect(bruno.cuentaDadaDeBaja).toEqual({ origen: "ADMIN", en: "2026-11-20" });
    // Quien tiene la cuenta viva queda como antes: sin la clave.
    expect("cuentaDadaDeBaja" in carla).toBe(false);
  });

  it("una base sin la 0219 (columnas ausentes) deja a todos sin baja", async () => {
    const datos = await crearFuentePestanaRpc(clienteCon([persona(LUCIA, "Lucía")]), AHORA).obtenerEquipoPorCiudad();

    expect(datos?.colportores).toHaveLength(1);
    expect("cuentaDadaDeBaja" in (datos?.colportores[0] ?? {})).toBe(false);
  });

  it("un origen que el panel no conoce es una respuesta inesperada: no se muestra un aviso que no se sabe cierto", async () => {
    const cliente = clienteCon([persona(LUCIA, "Lucía", { cuenta_dada_de_baja_en: "2026-12-02T15:00:00+00:00", cuenta_dada_de_baja_origen: "OTRO" })]);

    await expect(crearFuentePestanaRpc(cliente, AHORA).obtenerEquipoPorCiudad()).rejects.toBeInstanceOf(RespuestaInesperada);
  });
});
