import { describe, expect, it } from "vitest";

import { BAJAS_SIMULADAS, crearEquipoSimulado } from "@/datos/equipo/equipo-simulado";
import { crearHorasSimuladas } from "@/datos/reportes/simulado";

async function obtener(fuente: ReturnType<typeof crearEquipoSimulado>) {
  const datos = await fuente.obtenerEquipoPorCiudad();
  if (!datos) throw new Error("la fuente simulada siempre trae una campaña");
  return datos;
}

/** #242: el simulado suma las dos formas de baja con la inscripción viva (la pidió ella, la dio la administración). */
describe("simulados · cuenta dada de baja con inscripción viva", () => {
  it("Equipo trae una persona que eliminó su cuenta y otra que la administración dio de baja, con zona y casas", async () => {
    const datos = await obtener(crearEquipoSimulado());

    const conBaja = datos.colportores.filter((c) => c.cuentaDadaDeBaja);
    expect(conBaja.map((c) => [c.nombre, c.cuentaDadaDeBaja?.origen])).toEqual([
      ["Lorena Acuña", "PROPIA"],
      ["Nicolás Viera", "ADMIN"],
    ]);
    for (const c of conBaja) {
      expect(c.zonaActual).not.toBeNull();
      expect(c.casasRegistradas).toBeGreaterThan(0);
    }
    // Los demás no llevan la marca y el equipo sigue siendo el mismo de 25 + la que se sumó hoy.
    expect(datos.colportores).toHaveLength(26);
    expect(datos.sePuedeQuitar).toBe(true);
  });

  it("«Quitar de la campaña» funciona sobre la persona con la cuenta dada de baja", async () => {
    const fuente = crearEquipoSimulado();
    const id = (await obtener(fuente)).colportores.find((c) => c.nombre === "Lorena Acuña")?.id ?? "";

    expect(await fuente.quitarDeCampania("campania-primavera-2026", id)).toEqual({ ok: true });
    expect((await obtener(fuente)).colportores.some((c) => c.id === id)).toBe(false);
  });

  it("Reportes marca a las mismas dos personas, con sus horas y ventas", () => {
    const datos = crearHorasSimuladas();

    const conBaja = datos.ciudades.flatMap((c) => c.colportores).filter((c) => c.cuentaDadaDeBaja);
    expect(conBaja.map((c) => c.nombre).sort()).toEqual(Object.keys(BAJAS_SIMULADAS).sort());
    for (const c of conBaja) expect(Object.keys(c.horasPorDia).length).toBeGreaterThan(0);
  });
});
