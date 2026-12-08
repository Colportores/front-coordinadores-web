import { beforeEach, describe, expect, it, vi } from "vitest";

const { quitadosDeLaCampania, fuente } = vi.hoisted(() => {
  const quitados = vi.fn();
  return { quitadosDeLaCampania: quitados, fuente: { quitadosDeLaCampania: quitados } as Record<string, unknown> };
});
vi.mock("@/datos/equipo", () => ({ fuenteEquipo: fuente }));

import { crearAccionesEquipo } from "./acciones-servidor";

/** #254: releer a los quitados de la campaña en el servidor lleva la campaña atada; el navegador no manda nada. */
describe("#254 · quitadosDeLaCampania en el servidor", () => {
  beforeEach(() => {
    quitadosDeLaCampania.mockReset();
    quitadosDeLaCampania.mockResolvedValue({ ok: true, quitados: [] });
    fuente.quitadosDeLaCampania = quitadosDeLaCampania;
  });

  it("le pasa a la fuente la campaña de la página", async () => {
    const resultado = await crearAccionesEquipo("camp-1").quitadosDeLaCampania!();

    expect(resultado).toEqual({ ok: true, quitados: [] });
    expect(quitadosDeLaCampania).toHaveBeenCalledExactlyOnceWith("camp-1");
  });

  it("una fuente que no sabe leerlos contesta un error, no una lista vacía", async () => {
    delete fuente.quitadosDeLaCampania;

    expect(await crearAccionesEquipo("camp-1").quitadosDeLaCampania!()).toEqual({ ok: false, causa: "error" });
  });
});
