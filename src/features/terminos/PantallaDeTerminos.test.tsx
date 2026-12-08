import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RespuestaDeAceptar } from "@/auth/acciones-terminos";
import { CLAVE_DE_ACEPTADA, RUTA_SALIR_DE_TERMINOS } from "@/auth/terminos";
import { PantallaDeTerminos, type PropiedadesDeTerminos } from "@/features/terminos/PantallaDeTerminos";
import { TEXTOS_DE_TERMINOS as T } from "@/features/terminos/textos";

/** axe en jsdom no mide contraste (no hay layout): el contraste va en la corrida con navegador real. */
async function violaciones(raiz: Element) {
  const r = await axe.run(raiz, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

function diferida<T>() {
  let resolver!: (valor: T) => void;
  let rechazar!: (error: unknown) => void;
  const promesa = new Promise<T>((res, rej) => {
    resolver = res;
    rechazar = rej;
  });
  return { promesa, resolver, rechazar };
}

function montar(propiedades: Partial<PropiedadesDeTerminos> = {}) {
  const aceptar = vi.fn<PropiedadesDeTerminos["aceptar"]>(async (version) => ({ tipo: "ok", version }));
  const irA = vi.fn();
  const resultado = render(
    <PantallaDeTerminos
      version="v1"
      primeraVez
      correo="marta.perez@correo.com"
      siguiente="/inicio"
      aceptar={aceptar}
      irA={irA}
      {...propiedades}
    />,
  );
  return { ...resultado, aceptar, irA };
}

const casilla = () => screen.getByRole("checkbox");
const botonDeAceptar = () => screen.getByRole("button", { name: new RegExp(`^(${T.aceptarYEntrar}|${T.aceptando}|${T.reintentar})`) });
const botonDeSalir = () => screen.getByRole("button", { name: new RegExp(`^(${T.cerrarSesion}|${T.cerrando})`) });

function sinRed(valor: boolean) {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(!valor);
  act(() => {
    window.dispatchEvent(new Event(valor ? "offline" : "online"));
  });
}

beforeEach(() => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  window.sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("38T · 01 · primer ingreso, sin marcar", () => {
  it("dice qué se acepta, con la versión a la vista, y deja leerlo en su página web", () => {
    montar();
    expect(screen.getByRole("heading", { level: 1, name: "Antes de entrar, aceptá los Términos" })).toBeVisible();
    expect(screen.getByText(T.textoPrimeraVez)).toBeVisible();
    expect(screen.getByText("VERSIÓN v1")).toBeVisible();
    const enlace = screen.getByRole("link", { name: "Leer los Términos y la Política (v1) ↗" });
    expect(enlace).toHaveAttribute("href", "https://colportores.github.io/terminos/v1/");
    expect(enlace).toHaveAttribute("target", "_blank");
    expect(enlace).toHaveAttribute("rel", expect.stringContaining("noopener"));
    expect(screen.getByText(T.subEnlace)).toBeVisible();
    expect(screen.getByText("Entraste como marta.perez@correo.com")).toBeVisible();
  });

  it("«Aceptar y entrar» está apagado hasta marcar «Leí y acepto los Términos y la Política de Privacidad (v1).»", async () => {
    const { aceptar } = montar();
    expect(casilla()).not.toBeChecked();
    expect(screen.getByLabelText("Leí y acepto los Términos y la Política de Privacidad (v1).")).toBe(casilla());
    expect(botonDeAceptar()).toHaveAttribute("aria-disabled", "true");
    await userEvent.setup().click(botonDeAceptar());
    expect(aceptar).not.toHaveBeenCalled();
  });

  it("con Enter y la casilla sin marcar no se acepta nada", async () => {
    const { aceptar } = montar();
    botonDeAceptar().focus();
    await userEvent.setup().keyboard("{Enter}");
    expect(aceptar).not.toHaveBeenCalled();
  });

  it("la única otra salida es «Cerrar sesión»: no hay «Ahora no»", () => {
    montar();
    expect(screen.getByText(T.pieDeSiempre)).toBeVisible();
    expect(botonDeSalir()).toBeVisible();
    expect(screen.queryByText(/ahora no/i)).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });

  it("al abrir, el foco está en el título (el lector de pantalla empieza por lo que se pide)", () => {
    montar();
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  });

  it("sin correo conocido no inventa uno", () => {
    montar({ correo: null });
    expect(screen.getByText("Entraste al panel")).toBeVisible();
  });
});

describe("38T · 02 · casilla marcada", () => {
  it("se marca con Espacio, igual que con el mouse, y prende «Aceptar y entrar»", async () => {
    const usuario = userEvent.setup();
    montar();
    await usuario.tab(); // el enlace
    await usuario.tab(); // la casilla
    expect(casilla()).toHaveFocus();
    await usuario.keyboard(" ");
    expect(casilla()).toBeChecked();
    expect(botonDeAceptar()).not.toHaveAttribute("aria-disabled");
    await usuario.keyboard(" ");
    expect(casilla()).not.toBeChecked();
    // Toda la fila es el objetivo: el texto también la marca.
    await usuario.click(screen.getByText("Leí y acepto los Términos y la Política de Privacidad (v1)."));
    expect(casilla()).toBeChecked();
  });
});

describe("38T · 03 · versión nueva", () => {
  it("dice que hay una versión nueva, que el trabajo está guardado y nombra la versión en todo", () => {
    montar({ version: "v2", primeraVez: false });
    expect(screen.getByRole("heading", { level: 1, name: "Hay una versión nueva de los Términos" })).toBeVisible();
    expect(screen.getByText("Para seguir usando el panel, aceptá la versión nueva. Tu trabajo está guardado.")).toBeVisible();
    expect(screen.getByText("VERSIÓN v2")).toBeVisible();
    expect(screen.getByRole("link", { name: "Leer los Términos y la Política (v2) ↗" })).toHaveAttribute("href", "https://colportores.github.io/terminos/v2/");
    expect(screen.getByLabelText("Leí y acepto los Términos y la Política de Privacidad (v2).")).toBeVisible();
    // «Qué cambió» lo escribe quien publica la versión: la base todavía no lo trae, así que no se muestra.
    expect(screen.queryByText(/qué cambió/i)).toBeNull();
  });
});

describe("38T · 04 · aceptando", () => {
  it("la casilla y el botón quedan quietos hasta la respuesta, con el aviso de no cerrar la pestaña", async () => {
    const usuario = userEvent.setup();
    const espera = diferida<RespuestaDeAceptar>();
    const aceptar = vi.fn<PropiedadesDeTerminos["aceptar"]>(() => espera.promesa);
    montar({ version: "v2", primeraVez: false, aceptar });
    await usuario.click(casilla());
    await usuario.click(botonDeAceptar());

    expect(botonDeAceptar()).toHaveTextContent(T.aceptando);
    expect(botonDeAceptar()).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(T.pieAceptando)).toBeVisible();
    // La casilla no se puede desmarcar mientras tanto, y sigue marcada.
    await usuario.click(casilla());
    expect(casilla()).toBeChecked();
    // Doble clic o Enter: una sola aceptación.
    await usuario.click(botonDeAceptar());
    await usuario.keyboard("{Enter}");
    expect(aceptar).toHaveBeenCalledTimes(1);
    expect(aceptar).toHaveBeenCalledWith("v2");
    espera.resolver({ tipo: "ok", version: "v2" });
  });

  it("al aceptar guarda el aviso de «Aceptaste…» para la pantalla siguiente y va adonde se iba (38T · 09)", async () => {
    const usuario = userEvent.setup();
    const { irA } = montar({ version: "v2", primeraVez: false, siguiente: "/cuentas" });
    await usuario.click(casilla());
    await usuario.click(botonDeAceptar());
    await waitFor(() => expect(irA).toHaveBeenCalledWith("/cuentas"));
    expect(window.sessionStorage.getItem(CLAVE_DE_ACEPTADA)).toBe("v2");
    // Hasta que cambia la página, la pantalla queda quieta: no se puede aceptar dos veces.
    expect(botonDeAceptar()).toHaveAttribute("aria-disabled", "true");
  });

  it("en el primer ingreso (38T · 01) no deja el aviso de «Aceptaste…»: entra sin él", async () => {
    const usuario = userEvent.setup();
    const { irA } = montar({ version: "v1", primeraVez: true, siguiente: "/inicio" });
    await usuario.click(casilla());
    await usuario.click(botonDeAceptar());
    await waitFor(() => expect(irA).toHaveBeenCalledWith("/inicio"));
    expect(window.sessionStorage.getItem(CLAVE_DE_ACEPTADA)).toBeNull();
  });

  it("dos acciones seguidas antes de que termine la primera (aceptar y cerrar sesión) no se pisan", async () => {
    const usuario = userEvent.setup();
    const espera = diferida<RespuestaDeAceptar>();
    const { irA } = montar({ aceptar: vi.fn(() => espera.promesa) });
    await usuario.click(casilla());
    await usuario.click(botonDeAceptar());
    await usuario.click(botonDeSalir());
    expect(irA).not.toHaveBeenCalled();
    espera.resolver({ tipo: "ok", version: "v1" });
    await waitFor(() => expect(irA).toHaveBeenCalledWith("/inicio"));
    expect(irA).toHaveBeenCalledTimes(1);
  });
});

describe("38T · 05 · error al guardar", () => {
  it("dice qué pasó y qué hacer, deja la casilla marcada y el botón pasa a «Reintentar»", async () => {
    const usuario = userEvent.setup();
    const aceptar = vi.fn<PropiedadesDeTerminos["aceptar"]>(async () => ({ tipo: "no-disponible" }));
    const { irA } = montar({ aceptar });
    await usuario.click(casilla());
    await usuario.click(botonDeAceptar());

    const aviso = await screen.findByRole("alert");
    expect(aviso).toHaveTextContent("No pudimos guardar tu aceptación. Tu casilla sigue marcada: probá de nuevo. Si vuelve a fallar, avisale al administrador.");
    expect(casilla()).toBeChecked();
    expect(botonDeAceptar()).toHaveTextContent(T.reintentar);
    expect(botonDeAceptar()).not.toHaveAttribute("aria-disabled");
    expect(irA).not.toHaveBeenCalled();

    // Reintentar sirve: la segunda vez entra, y el aviso se va.
    aceptar.mockResolvedValueOnce({ tipo: "ok", version: "v1" });
    await usuario.click(botonDeAceptar());
    await waitFor(() => expect(irA).toHaveBeenCalledWith("/inicio"));
    expect(aceptar).toHaveBeenCalledTimes(2);
  });

  it("si la acción se corta a mitad de camino (excepción) el botón vuelve a habilitarse y nada queda trabado", async () => {
    const usuario = userEvent.setup();
    const aceptar = vi.fn<PropiedadesDeTerminos["aceptar"]>().mockRejectedValueOnce(new Error("se cortó")).mockResolvedValue({ tipo: "ok", version: "v1" });
    const { irA } = montar({ aceptar });
    await usuario.click(casilla());
    await usuario.click(botonDeAceptar());
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos guardar tu aceptación");
    expect(botonDeAceptar()).not.toHaveAttribute("aria-disabled");
    expect(casilla()).toBeChecked();
    await usuario.click(botonDeAceptar());
    await waitFor(() => expect(irA).toHaveBeenCalledWith("/inicio"));
  });
});

describe("38T · 06 · sin conexión", () => {
  it("dice qué pasa, apaga el botón y la casilla no se pierde; al volver la red se prende solo", async () => {
    const usuario = userEvent.setup();
    const { aceptar } = montar({ version: "v2", primeraVez: false });
    await usuario.click(casilla());
    sinRed(true);

    expect(screen.getByRole("status")).toHaveTextContent(
      "Sin conexión. Revisá tu internet: cuando vuelva, «Aceptar y entrar» se prende solo y la casilla sigue marcada.",
    );
    expect(botonDeAceptar()).toHaveAttribute("aria-disabled", "true");
    expect(casilla()).toBeChecked();
    await usuario.click(botonDeAceptar());
    expect(aceptar).not.toHaveBeenCalled();

    sinRed(false);
    expect(screen.queryByText(/Sin conexión/)).toBeNull();
    expect(botonDeAceptar()).not.toHaveAttribute("aria-disabled");
    expect(casilla()).toBeChecked();
    await usuario.click(botonDeAceptar());
    await waitFor(() => expect(aceptar).toHaveBeenCalledWith("v2"));
  });

  it("si la acción se cae justo cuando se va la red, manda el aviso de sin conexión y no el de error", async () => {
    const usuario = userEvent.setup();
    const espera = diferida<RespuestaDeAceptar>();
    montar({ aceptar: vi.fn(() => espera.promesa) });
    await usuario.click(casilla());
    await usuario.click(botonDeAceptar());
    sinRed(true);
    espera.rechazar(new TypeError("Failed to fetch"));
    expect(await screen.findByRole("status")).toHaveTextContent("Sin conexión");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("otras respuestas de aceptar", () => {
  it("si salió otra versión mientras se leía (TC001) vuelve a pedir la pantalla para mostrar la vigente", async () => {
    const usuario = userEvent.setup();
    const { irA } = montar({ aceptar: vi.fn(async () => ({ tipo: "version-cambio" }) as const) });
    await usuario.click(casilla());
    await usuario.click(botonDeAceptar());
    await waitFor(() => expect(irA).toHaveBeenCalledWith(window.location.pathname + window.location.search));
    expect(window.sessionStorage.getItem(CLAVE_DE_ACEPTADA)).toBeNull();
  });

  it("con la sesión vencida manda a entrar de nuevo, y vuelve acá después", async () => {
    const usuario = userEvent.setup();
    const { irA } = montar({ siguiente: "/equipo", aceptar: vi.fn(async () => ({ tipo: "sesion-vencida" }) as const) });
    await usuario.click(casilla());
    await usuario.click(botonDeAceptar());
    await waitFor(() => expect(irA).toHaveBeenCalledWith("/acceso?motivo=vencida&siguiente=%2Fequipo"));
  });
});

describe("«Cerrar sesión»: la única otra salida", () => {
  it("va a la pantalla que cierra la sesión (el proxy solo deja pasar acciones desde /terminos)", async () => {
    const { irA } = montar();
    await userEvent.setup().click(botonDeSalir());
    expect(irA).toHaveBeenCalledWith(RUTA_SALIR_DE_TERMINOS);
    expect(botonDeSalir()).toHaveTextContent(T.cerrando);
  });

  it("un doble clic va una sola vez", async () => {
    const usuario = userEvent.setup();
    const { irA } = montar();
    await usuario.click(botonDeSalir());
    await usuario.click(botonDeSalir());
    expect(irA).toHaveBeenCalledTimes(1);
  });

  it("con la casilla marcada y sin red también se puede salir", async () => {
    const usuario = userEvent.setup();
    const { irA } = montar();
    await usuario.click(casilla());
    sinRed(true);
    await usuario.click(botonDeSalir());
    expect(irA).toHaveBeenCalledWith(RUTA_SALIR_DE_TERMINOS);
  });
});

describe("datos límite y accesibilidad", () => {
  it("un correo larguísimo no rompe la columna de la marca", () => {
    const largo = `${"a".repeat(80)}@${"b".repeat(80)}.com`;
    montar({ correo: largo });
    expect(screen.getByText(`Entraste como ${largo}`).className).toContain("wrap-anywhere");
  });

  it("una versión de varios dígitos se nombra completa en todos lados", () => {
    montar({ version: "v123", primeraVez: false });
    expect(screen.getByText("VERSIÓN v123")).toBeVisible();
    expect(screen.getByLabelText("Leí y acepto los Términos y la Política de Privacidad (v123).")).toBeVisible();
  });

  it("no tiene violaciones de accesibilidad en ningún estado (reposo, marcada, error y sin conexión)", async () => {
    const usuario = userEvent.setup();
    const { container } = montar({ aceptar: vi.fn(async () => ({ tipo: "no-disponible" }) as const) });
    expect(await violaciones(container)).toEqual([]);
    await usuario.click(casilla());
    expect(await violaciones(container)).toEqual([]);
    await usuario.click(botonDeAceptar());
    await screen.findByRole("alert");
    expect(await violaciones(container)).toEqual([]);
    sinRed(true);
    expect(await violaciones(container)).toEqual([]);
  });
});
