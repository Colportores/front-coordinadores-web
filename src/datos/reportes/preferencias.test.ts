import { describe, expect, it } from "vitest";

import { CIFRAS_CONOCIDAS, errorDePreferencias, mismasPreferencias, SIN_PREFERENCIAS, TOPE_DE_GRAFICOS } from "./preferencias";

const grafico = { cifra: "ventas", tipo: "barras", periodo: "ultimas_8" };

describe("errorDePreferencias · lo mismo que valida la base (0212 y 0223)", () => {
  it("lo de todos ([], null y false), «ninguno» ([]) y una elección armada son válidos", () => {
    expect(errorDePreferencias([], null, false)).toBeNull();
    expect(errorDePreferencias([], [], false)).toBeNull();
    expect(errorDePreferencias(["visitas", "horas"], [grafico], true)).toBeNull();
    expect(errorDePreferencias([...CIFRAS_CONOCIDAS], [], false)).toBeNull();
  });

  it("PR001: columnas que no son una lista, desconocidas, repetidas o de más", () => {
    expect(errorDePreferencias(null, [], false)).toBe("PR001");
    expect(errorDePreferencias("horas", [], false)).toBe("PR001");
    expect(errorDePreferencias(["pc"], [], false)).toBe("PR001");
    expect(errorDePreferencias(["horas", "horas"], [], false)).toBe("PR001");
    expect(errorDePreferencias([...CIFRAS_CONOCIDAS, "horas"], [], false)).toBe("PR001");
    expect(errorDePreferencias([1], [], false)).toBe("PR001");
  });

  it("PR002: gráficos que no son null ni una lista de {cifra, tipo, periodo} conocidos, ni una clave de más ni de menos", () => {
    expect(errorDePreferencias([], undefined, false)).toBe("PR002");
    expect(errorDePreferencias([], "ventas", false)).toBe("PR002");
    expect(errorDePreferencias([], [{ ...grafico, cifra: "pc" }], false)).toBe("PR002");
    expect(errorDePreferencias([], [{ ...grafico, tipo: "torta" }], false)).toBe("PR002");
    expect(errorDePreferencias([], [{ ...grafico, periodo: "ultimas_3" }], false)).toBe("PR002");
    expect(errorDePreferencias([], [{ cifra: "ventas", tipo: "barras" }], false)).toBe("PR002");
    expect(errorDePreferencias([], [{ ...grafico, extra: 1 }], false)).toBe("PR002");
    expect(errorDePreferencias([], ["ventas"], false)).toBe("PR002");
    expect(errorDePreferencias([], [[grafico]], false)).toBe("PR002");
  });

  it("PR003: más gráficos que el tope", () => {
    expect(errorDePreferencias([], Array.from({ length: TOPE_DE_GRAFICOS }, () => grafico), false)).toBeNull();
    expect(errorDePreferencias([], Array.from({ length: TOPE_DE_GRAFICOS + 1 }, () => grafico), false)).toBe("PR003");
  });

  it("PR004: el promedio del grupo no es sí o no (nunca se toma por apagado en silencio)", () => {
    expect(errorDePreferencias([], null, null)).toBe("PR004");
    expect(errorDePreferencias([], null, undefined)).toBe("PR004");
    expect(errorDePreferencias([], [], "true")).toBe("PR004");
    expect(errorDePreferencias([], [], 1)).toBe("PR004");
  });
});

describe("mismasPreferencias", () => {
  it("compara las tres cosas, y «ninguno» no es «sin elegir»", () => {
    expect(mismasPreferencias({ columnas: [], graficos: null, mostrarPromedio: false }, SIN_PREFERENCIAS)).toBe(true);
    expect(mismasPreferencias({ columnas: ["horas"], graficos: null, mostrarPromedio: false }, SIN_PREFERENCIAS)).toBe(false);
    expect(mismasPreferencias({ columnas: [], graficos: [], mostrarPromedio: false }, SIN_PREFERENCIAS)).toBe(false);
    expect(mismasPreferencias({ columnas: [], graficos: null, mostrarPromedio: true }, SIN_PREFERENCIAS)).toBe(false);
  });
});
