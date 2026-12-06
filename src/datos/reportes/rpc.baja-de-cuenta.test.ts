import { describe, expect, it, vi } from "vitest";

import { crearFuenteReportesRpc } from "@/datos/reportes/rpc";
import type { ClienteRpc } from "@/datos/supabase/cliente";

/** #242 (HU-AUTH-013, migración 0219): Reportes marca a quien figura por nombre y tiene la cuenta dada de baja. */

const CAMPANIA = "11111111-1111-4111-8111-111111111111";
const RIVERA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const hoy = () => new Date("2026-12-03T13:00:00Z");

const horas = (colportor: string, nombre: string) => ({
  periodo_inicio: "2026-12-02",
  periodo_fin: "2026-12-02",
  ciudad_id: RIVERA,
  ciudad_nombre: "Rivera",
  colportor_id: colportor,
  nombre,
  apellido: "Prueba",
  horas: 5,
  jornadas: 1,
  dias_trabajados: 1,
  jornadas_acompaniadas: 0,
  en_curso: false,
  horas_anterior: 0,
  jornadas_anterior: 0,
});

const inscripto = (colportor: string, nombre: string, extra: Record<string, unknown> = {}) => ({
  colportor_id: colportor,
  nombre,
  apellido: "Prueba",
  ciudad_id: RIVERA,
  ciudad_nombre: "Rivera",
  zona_id: "z-1",
  zona_nombre: "Centro",
  ...extra,
});

function cliente(inscriptos: unknown[]) {
  const respuestas: Record<string, unknown> = {
    campanias_del_coordinador: [{ id: CAMPANIA, nombre: "Verano", fecha_inicio: "2026-11-01", fecha_fin: null }],
    ciudades_de_campania: [{ campania_ciudad_id: "cc-1", ciudad_id: RIVERA, nombre: "Rivera", departamento: "Rivera" }],
    // Lucía trabajó (figura por sus horas) y Marcos todavía no cerró ninguna jornada (figura solo por la lista de inscriptos).
    horas_por_ciudad_y_colportor: [horas("u-lucia", "Lucía")],
    ventas_por_ciudad_y_colportor: [],
    zonas_por_colportor: inscriptos,
  };
  const llamarRpc = vi.fn(async (nombre: string) => respuestas[nombre]);
  return { llamarRpc } as unknown as ClienteRpc;
}

const BAJA_PROPIA = { cuenta_dada_de_baja_en: "2026-12-02T15:00:00+00:00", cuenta_dada_de_baja_origen: "PROPIA" };
const BAJA_ADMIN = { cuenta_dada_de_baja_en: "2026-11-25T15:00:00+00:00", cuenta_dada_de_baja_origen: "ADMIN" };

describe("Reportes · la cuenta dada de baja", () => {
  it("quien figura por sus horas lleva la marca de la lista de inscriptos, y su reporte no cambia", async () => {
    const fuente = crearFuenteReportesRpc(cliente([inscripto("u-lucia", "Lucía", BAJA_PROPIA)]), async () => null, hoy);

    const datos = await fuente.obtenerHoras();

    const [lucia] = datos?.ciudades[0].colportores ?? [];
    expect(lucia).toMatchObject({ id: "u-lucia", nombre: "Lucía Prueba", cuentaDadaDeBaja: { origen: "PROPIA", en: "2026-12-02" } });
    expect(lucia.horasPorDia).toEqual({ "2026-12-02": 5 });
  });

  it("quien figura solo por la lista de inscriptos (sin jornadas) la lleva también, con la baja de la administración", async () => {
    const fuente = crearFuenteReportesRpc(
      cliente([inscripto("u-lucia", "Lucía"), inscripto("u-marcos", "Marcos", BAJA_ADMIN)]),
      async () => null,
      hoy,
    );

    const datos = await fuente.obtenerHoras();

    const colportores = datos?.ciudades[0].colportores ?? [];
    expect(colportores.map((c) => c.id)).toEqual(["u-lucia", "u-marcos"]);
    expect("cuentaDadaDeBaja" in colportores[0]).toBe(false);
    expect(colportores[1].cuentaDadaDeBaja).toEqual({ origen: "ADMIN", en: "2026-11-25" });
    expect(colportores[1].horasPorDia).toEqual({});
  });
});
