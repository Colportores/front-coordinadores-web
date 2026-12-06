import { afterEach, describe, expect, it, vi } from "vitest";

import { informeNoDisponible, type PedidoDeInforme } from "@/datos/reportes/informe";

const PEDIDO: PedidoDeInforme = { ambito: { tipo: "departamento", departamento: "Rivera" }, granularidad: "mes" };
const CAMPANIA = "6f0c2a52-6a0e-4f53-9a43-5a2e6f3c9a11";

const { pedirInformePdf, crearSupabaseDeServidor, leerCampaniaElegida, guardarPreferencias } = vi.hoisted(() => ({
  guardarPreferencias: vi.fn(),
  pedirInformePdf: vi.fn(),
  crearSupabaseDeServidor: vi.fn(),
  leerCampaniaElegida: vi.fn(),
}));
vi.mock("@/datos/reportes/informe-edge", () => ({ pedirInformePdf }));
vi.mock("@/datos/reportes", () => ({ fuenteReportes: { guardarPreferencias } }));
vi.mock("@/auth/supabase-servidor", () => ({ crearSupabaseDeServidor }));
vi.mock("@/datos/shell/campania-elegida-servidor", () => ({ leerCampaniaElegida }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

async function accion() {
  const { crearAccionesReportes } = await import("./acciones-servidor");
  return crearAccionesReportes();
}

function conSupabase() {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_prueba");
}

describe("server actions de Reportes (issue #84)", () => {
  it("con Supabase configurado le pide el informe a la función con la sesión del pedido y la campaña de la cookie", async () => {
    conSupabase();
    const supabase = { functions: {} };
    crearSupabaseDeServidor.mockResolvedValue(supabase);
    leerCampaniaElegida.mockResolvedValue(CAMPANIA);
    pedirInformePdf.mockResolvedValue({ ok: true, pdfBase64: "JVBERi0=" });

    expect(await (await accion()).descargarInforme(PEDIDO)).toEqual({ ok: true, pdfBase64: "JVBERi0=" });
    expect(pedirInformePdf).toHaveBeenCalledWith(supabase, PEDIDO, CAMPANIA);
  });

  it("sin campaña elegida, manda null", async () => {
    conSupabase();
    crearSupabaseDeServidor.mockResolvedValue({});
    leerCampaniaElegida.mockResolvedValue(null);
    pedirInformePdf.mockResolvedValue({ ok: false, causa: "sin-conexion" });

    expect(await (await accion()).descargarInforme(PEDIDO)).toEqual({ ok: false, causa: "sin-conexion" });
    expect(pedirInformePdf).toHaveBeenCalledWith({}, PEDIDO, null);
  });

  it("sin Supabase detrás (desarrollo sin variables, puente de la demo) no hay función: avisa y no toca la red ni las cookies", async () => {
    expect(await (await accion()).descargarInforme(PEDIDO)).toEqual(await informeNoDisponible(PEDIDO));
    expect(crearSupabaseDeServidor).not.toHaveBeenCalled();
    expect(pedirInformePdf).not.toHaveBeenCalled();
  });
});

describe("server action para guardar cómo ve Reportes un coordinador (vista 32 · K · 08)", () => {
  const ELEGIDAS = {
    columnas: ["visitas", "horas"],
    graficos: [{ cifra: "ventas", tipo: "linea", periodo: "ultimas_8" }],
    mostrarPromedio: true,
  } as const;

  it("le pasa a la fuente las columnas, los gráficos y el promedio y devuelve lo que ella conteste", async () => {
    guardarPreferencias.mockResolvedValue({ ok: true, preferencias: ELEGIDAS });

    const resultado = await (await accion()).guardarPreferencias({ columnas: [...ELEGIDAS.columnas], graficos: [...ELEGIDAS.graficos], mostrarPromedio: true });

    expect(resultado).toEqual({ ok: true, preferencias: ELEGIDAS });
    expect(guardarPreferencias).toHaveBeenCalledWith({
      columnas: ["visitas", "horas"],
      graficos: [{ cifra: "ventas", tipo: "linea", periodo: "ultimas_8" }],
      mostrarPromedio: true,
    });
  });

  it("«ninguno» ([]) y «sin elegir» (null) pasan tal cual: no son lo mismo", async () => {
    guardarPreferencias.mockResolvedValue({ ok: true, preferencias: { columnas: [], graficos: [], mostrarPromedio: false } });

    await (await accion()).guardarPreferencias({ columnas: [], graficos: [], mostrarPromedio: false });
    await (await accion()).guardarPreferencias({ columnas: [], graficos: null, mostrarPromedio: false });

    expect(guardarPreferencias).toHaveBeenNthCalledWith(1, { columnas: [], graficos: [], mostrarPromedio: false });
    expect(guardarPreferencias).toHaveBeenNthCalledWith(2, { columnas: [], graficos: null, mostrarPromedio: false });
  });

  it("lo que llega del navegador no se toma por válido: una elección inventada no llega a la fuente", async () => {
    for (const hostil of [
      { columnas: ["horas", "horas"], graficos: [], mostrarPromedio: false },
      { columnas: ["no-existe"], graficos: [], mostrarPromedio: false },
      { columnas: [], graficos: [{ cifra: "ventas", tipo: "torta", periodo: "ultimas_8" }], mostrarPromedio: false },
      { columnas: [], graficos: Array.from({ length: 21 }, () => ({ cifra: "horas", tipo: "barras", periodo: "ultimas_8" })), mostrarPromedio: false },
      // El promedio que no es sí o no (o que falta: un panel viejo) nunca se toma por apagado en silencio.
      { columnas: [], graficos: null },
      { columnas: [], graficos: null, mostrarPromedio: "si" },
      null,
      { columnas: "horas" },
    ]) {
      const resultado = await (await accion()).guardarPreferencias(hostil as never);
      expect(resultado).toMatchObject({ ok: false, causa: "rechazado" });
    }
    expect(guardarPreferencias).not.toHaveBeenCalled();
  });

  it("solo pasan las tres claves: ninguna otra del pedido llega a la fuente", async () => {
    guardarPreferencias.mockResolvedValue({ ok: true, preferencias: { columnas: [], graficos: null, mostrarPromedio: false } });

    await (await accion()).guardarPreferencias({ columnas: [], graficos: null, mostrarPromedio: false, usuario: "otro" } as never);

    expect(guardarPreferencias).toHaveBeenCalledWith({ columnas: [], graficos: null, mostrarPromedio: false });
  });
});
