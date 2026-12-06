import { describe, expect, it } from "vitest";

import { CIFRAS_CONOCIDAS, errorDePreferencias, mismasPreferencias, SIN_PREFERENCIAS, TOPE_DE_GRAFICOS } from "./preferencias";

const grafico = { cifra: "ventas", tipo: "barras", periodo: "ultimas_8" };

describe("errorDePreferencias · lo mismo que valida la base (0212)", () => {
  it("lo de todos ([] y []) y una elección armada son válidos", () => {
    expect(errorDePreferencias([], [])).toBeNull();
    expect(errorDePreferencias(["visitas", "horas"], [grafico])).toBeNull();
    expect(errorDePreferencias([...CIFRAS_CONOCIDAS], [])).toBeNull();
  });

  it("PR001: columnas que no son una lista, desconocidas, repetidas o de más", () => {
    expect(errorDePreferencias(null, [])).toBe("PR001");
    expect(errorDePreferencias("horas", [])).toBe("PR001");
    expect(errorDePreferencias(["pc"], [])).toBe("PR001");
    expect(errorDePreferencias(["horas", "horas"], [])).toBe("PR001");
    expect(errorDePreferencias([...CIFRAS_CONOCIDAS, "horas"], [])).toBe("PR001");
    expect(errorDePreferencias([1], [])).toBe("PR001");
  });

  it("PR002: gráficos que no son una lista de {cifra, tipo, periodo} conocidos, ni una clave de más ni de menos", () => {
    expect(errorDePreferencias([], null)).toBe("PR002");
    expect(errorDePreferencias([], [{ ...grafico, cifra: "pc" }])).toBe("PR002");
    expect(errorDePreferencias([], [{ ...grafico, tipo: "torta" }])).toBe("PR002");
    expect(errorDePreferencias([], [{ ...grafico, periodo: "ultimas_3" }])).toBe("PR002");
    expect(errorDePreferencias([], [{ cifra: "ventas", tipo: "barras" }])).toBe("PR002");
    expect(errorDePreferencias([], [{ ...grafico, extra: 1 }])).toBe("PR002");
    expect(errorDePreferencias([], ["ventas"])).toBe("PR002");
    expect(errorDePreferencias([], [[grafico]])).toBe("PR002");
  });

  it("PR003: más gráficos que el tope", () => {
    expect(errorDePreferencias([], Array.from({ length: TOPE_DE_GRAFICOS }, () => grafico))).toBeNull();
    expect(errorDePreferencias([], Array.from({ length: TOPE_DE_GRAFICOS + 1 }, () => grafico))).toBe("PR003");
  });
});

describe("mismasPreferencias", () => {
  it("compara las dos listas", () => {
    expect(mismasPreferencias({ columnas: [], graficos: [] }, SIN_PREFERENCIAS)).toBe(true);
    expect(mismasPreferencias({ columnas: ["horas"], graficos: [] }, SIN_PREFERENCIAS)).toBe(false);
  });
});
