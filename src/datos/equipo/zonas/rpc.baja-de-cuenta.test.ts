import { describe, expect, it, vi } from "vitest";

import { crearFuenteZonasRpc } from "@/datos/equipo/zonas/rpc";
import type { ClienteRpc } from "@/datos/supabase/cliente";

/** #242 (0219): Zonas lee la baja de la cuenta de la lista de inscriptos y la pone también en quienes trabajan una zona. */

const CAMPANIA = "11111111-1111-4111-8111-111111111111";
const CIUDAD = "22222222-2222-4222-8222-222222222222";
const ZONA = "66666666-6666-4666-8666-666666666666";
const LUCIA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const DIEGO = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const poligono = { type: "Polygon", coordinates: [[[-56.26, -34.87], [-56.25, -34.87], [-56.25, -34.86], [-56.26, -34.87]]] };

function cliente(inscriptos: unknown[]) {
  const respuestas: Record<string, unknown> = {
    campanias_del_coordinador: [{ id: CAMPANIA, nombre: "Verano 2027", tipo: "VERANO", fecha_inicio: "2026-11-01", fecha_fin: "2027-02-28" }],
    ciudades_de_campania: [
      { campania_ciudad_id: CIUDAD, ciudad_id: "33333333-3333-4333-8333-333333333333", nombre: "Montevideo", lat_centro: -34.87, lon_centro: -56.26, zoom_inicial: 13, cantidad_zonas: 1 },
    ],
    colportores_de_campania: inscriptos,
    zonas_de_ciudad: [
      {
        zona_id: ZONA,
        nombre: "Centro",
        tipo_forma: "RADIAL",
        color: "#1F6E3A",
        centro_lat: -34.85,
        centro_lon: -56.24,
        radio_m: 600,
        poligono_geojson: poligono,
        esquinas: null,
        colportores: [
          { usuario_id: LUCIA, nombre: "Lucía", apellido: "Prueba", suspendido: false },
          { usuario_id: DIEGO, nombre: "Diego", apellido: "Rocha", suspendido: false },
        ],
        ubicaciones_registradas: 3,
      },
    ],
  };
  return { llamarRpc: vi.fn(async (nombre: string) => respuestas[nombre]) } as unknown as ClienteRpc;
}

const inscripto = (id: string, nombre: string, extra: Record<string, unknown> = {}) => ({
  usuario_id: id,
  nombre,
  apellido: "Prueba",
  zona_id: ZONA,
  zona_nombre: "Centro",
  suspendido: false,
  email: `${nombre}@example.com`,
  estado: "ACTIVA",
  ...extra,
});

describe("Zonas · la cuenta dada de baja", () => {
  it("la persona sigue en la lista de la ciudad y en su zona, con la baja; quien tiene la cuenta viva queda como antes", async () => {
    const datos = await crearFuenteZonasRpc(
      cliente([
        inscripto(LUCIA, "Lucía", { cuenta_dada_de_baja_en: "2026-12-02T15:00:00+00:00", cuenta_dada_de_baja_origen: "PROPIA" }),
        inscripto(DIEGO, "Diego", { cuenta_dada_de_baja_en: null, cuenta_dada_de_baja_origen: null }),
      ]),
    ).obtenerZonas();

    const ciudad = datos?.ciudades[0];
    expect(ciudad?.colportores[0]).toMatchObject({ id: LUCIA, cuentaDadaDeBaja: { origen: "PROPIA", en: "2026-12-02" } });
    expect("cuentaDadaDeBaja" in (ciudad?.colportores[1] ?? {})).toBe(false);
    const enZona = ciudad?.zonas[0].colportores ?? [];
    expect(enZona[0]).toMatchObject({ id: LUCIA, cuentaDadaDeBaja: { origen: "PROPIA", en: "2026-12-02" } });
    expect("cuentaDadaDeBaja" in enZona[1]).toBe(false);
  });
});
