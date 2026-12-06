import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { GuardarPreferencias, ResultadoDeGuardado } from "@/datos/reportes/contrato";
import type { PreferenciasDeReporte } from "@/datos/reportes/preferencias";

import { datosDePruebaConEmbudo } from "./datos-de-prueba";
import { ReporteHoras } from "./ReporteHoras";

/**
 * QA de la vista 32 · K (HU-REP-002, #83, PR #253): lo que el navegador y el teclado le hacen a lo que ya prueban los tests de la
 * vista. Los tests con `skip` documentan un hallazgo de QA (el motivo dice cuál): el implementador saca la marca al arreglarlo.
 */

const guardadoOk: GuardarPreferencias = async (preferencias) => ({ ok: true, preferencias });
const mock = (respuesta: GuardarPreferencias = guardadoOk) => vi.fn<GuardarPreferencias>(respuesta);
const sinConexion: ResultadoDeGuardado = { ok: false, causa: "sin-conexion" };

const tabla = () => screen.getByRole("table");
const encabezados = () => within(tabla()).getAllByRole("columnheader").map((c) => c.textContent);
const botonEditarColumnas = () => screen.getByRole("button", { name: /Editar columnas/ });
const panelDeColumnas = () => screen.getByRole("dialog", { name: "Columnas de la tabla" });
const botonDelGrafico = (etiqueta: string) => screen.getByRole("button", { name: `Editar el gráfico ${etiqueta}` });

function vista(preferencias?: PreferenciasDeReporte, guardar: GuardarPreferencias = guardadoOk, extra: Record<string, unknown> = {}) {
  return render(<ReporteHoras datos={datosDePruebaConEmbudo()} preferencias={preferencias} guardarPreferencias={guardar} {...extra} />);
}

/** ¿Hay un lugar donde está el foco que el teclado pueda seguir usando? (no el `<body>`, no algo deshabilitado) */
function focoUsable() {
  const activo = document.activeElement;
  return activo !== null && activo !== document.body && !(activo as HTMLButtonElement).disabled;
}

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("QA #83 · textos literales de la HU-REP-002", () => {
  it("el aviso de guardado y el de «no se pudo guardar» dicen exactamente lo que dice la HU", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    guardar.mockResolvedValueOnce(sinConexion);
    vista(undefined, guardar);
    await user.click(botonEditarColumnas());
    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "HORAS" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain("No pudimos guardar cómo ves Reportes. Lo ves así hasta que cierres el panel; tocá «Reintentar» para guardarlo.");

    await user.click(within(alerta).getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Guardamos cómo ves Reportes. Solo cambia para vos.")).toBeInTheDocument();
  });

  it("los controles de la vista se llaman como en la HU: «✎ Editar columnas», «Mostrar promedio del grupo», «⋯» y «+ Sumar un gráfico»", () => {
    vista();
    expect(botonEditarColumnas()).toHaveTextContent("✎ Editar columnas");
    expect(screen.getByRole("switch", { name: "Mostrar promedio del grupo" })).toBeInTheDocument();
    expect(botonDelGrafico("HORAS")).toHaveTextContent("⋯");
    expect(screen.getByRole("button", { name: "+ Sumar un gráfico" })).toBeInTheDocument();
  });
});

describe("QA #83 · accesibilidad (A/AA) en los estados que no cubren los tests de la vista", () => {
  const sinContraste = { rules: { "color-contrast": { enabled: false } } };

  it("con el aviso «No pudimos guardar…» y su «Reintentar»", async () => {
    const user = userEvent.setup();
    const { container } = vista(undefined, mock(async () => sinConexion));
    await user.click(botonEditarColumnas());
    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "HORAS" }));
    await screen.findByRole("alert");
    const resultado = await axe.run(container, sinContraste);
    expect(resultado.violations.map((v) => v.id)).toEqual([]);
  });

  it("con el aviso «Guardamos cómo ves Reportes…» y «Vista tuya · Restablecer»", async () => {
    const user = userEvent.setup();
    const { container } = vista();
    await user.click(botonEditarColumnas());
    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "HORAS" }));
    await screen.findByText("Guardamos cómo ves Reportes. Solo cambia para vos.");
    const resultado = await axe.run(container, sinContraste);
    expect(resultado.violations.map((v) => v.id)).toEqual([]);
  });

  it("con el promedio del grupo encendido y con el rango libre", async () => {
    const user = userEvent.setup();
    const { container } = vista({ columnas: ["visitas", "horas"], graficos: null, mostrarPromedio: false });
    await user.click(screen.getByRole("switch", { name: "Mostrar promedio del grupo" }));
    expect((await axe.run(container, sinContraste)).violations.map((v) => v.id)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Rango" }));
    expect((await axe.run(container, sinContraste)).violations.map((v) => v.id)).toEqual([]);
  });

  it("todos los botones de ícono y de flecha tienen nombre: «⋯», «↑» y «↓» no se leen solos", async () => {
    const user = userEvent.setup();
    vista();
    await user.click(botonEditarColumnas());
    const sinNombre = screen.getAllByRole("button").filter((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").trim().length < 2);
    expect(sinNombre.map((b) => b.outerHTML)).toEqual([]);
    expect(within(panelDeColumnas()).getAllByRole("button", { name: /^(Subir|Bajar) / })).toHaveLength(18);
  });
});

describe("QA #83 · privacidad y consola", () => {
  it("editar, guardar y fallar no escribe nada en la consola (ni nombres de colportores)", async () => {
    const user = userEvent.setup();
    const consola = [vi.spyOn(console, "log"), vi.spyOn(console, "warn"), vi.spyOn(console, "error"), vi.spyOn(console, "info")];
    const guardar = mock();
    guardar.mockResolvedValueOnce(sinConexion).mockRejectedValueOnce(new Error("fetch failed"));
    vista(undefined, guardar);
    await user.click(botonEditarColumnas());
    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "HORAS" }));
    await screen.findByRole("alert");
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(guardar).toHaveBeenCalledTimes(2));
    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "VISITAS" }));
    await user.click(botonDelGrafico("VENTAS"));
    await waitFor(() => expect(guardar).toHaveBeenCalledTimes(3));
    expect(consola.flatMap((espia) => espia.mock.calls)).toEqual([]);
  });
});

describe("QA #83 · casos límite del guardado", () => {
  it("salir de la vista mientras se guarda no deja nada colgado ni escribe en la consola", async () => {
    const user = userEvent.setup();
    const error = vi.spyOn(console, "error");
    let terminar: (r: ResultadoDeGuardado) => void = () => {};
    const guardar = mock(
      () =>
        new Promise<ResultadoDeGuardado>((resolver) => {
          terminar = resolver;
        }),
    );
    const { unmount } = vista(undefined, guardar);
    await user.click(botonEditarColumnas());
    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "HORAS" }));
    unmount();
    terminar(sinConexion);
    await new Promise((r) => setTimeout(r, 20));
    expect(error).not.toHaveBeenCalled();
  });

  it("un colportor con la elección que trae el «% por cobrar» (V2, oculto) no rompe columnas ni gráficos", () => {
    vista({
      columnas: ["porCobrar", "visitas"],
      graficos: [{ cifra: "porCobrar", tipo: "barras", periodo: "ultimas_8" }],
      mostrarPromedio: false,
    });
    expect(encabezados()).toEqual(["COLPORTOR · S2", "VISITAS"]);
    expect(screen.queryByRole("region", { name: /POR COBRAR/ })).not.toBeInTheDocument();
  });

  it("con el rango libre los avisos de guardado no se pierden: un error pendiente sigue con su «Reintentar»", async () => {
    const user = userEvent.setup();
    vista(undefined, mock(async () => sinConexion));
    await user.click(botonEditarColumnas());
    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "HORAS" }));
    await screen.findByRole("alert");
    await user.click(screen.getByRole("button", { name: "Rango" }));
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });
});

describe("QA #83 · hallazgos", () => {
  it("QA #83: al subir una columna hasta arriba (o bajarla hasta abajo) la flecha se deshabilita con el foco puesto y el teclado cae al <body> (Esc deja de cerrar el panel)", async () => {
    const user = userEvent.setup();
    vista();
    await user.click(botonEditarColumnas());
    // CASAS es la tercera: dos «Subir» la dejan primera y su flecha pasa a `disabled` con el foco encima.
    await user.click(within(panelDeColumnas()).getByRole("button", { name: "Subir CASAS" }));
    await user.click(within(panelDeColumnas()).getByRole("button", { name: "Subir CASAS" }));
    expect(focoUsable()).toBe(true);

    // Lo mismo hacia abajo: MONTO ya es la última, pero HORAS baja hasta el final.
    for (let i = 0; i < 9; i++) await user.click(within(panelDeColumnas()).getByRole("button", { name: "Bajar HORAS" }));
    expect(focoUsable()).toBe(true);
  });

  it("QA #83: «Vista tuya · Restablecer» desaparece al usarlo y el foco cae al <body>", async () => {
    const user = userEvent.setup();
    vista({ columnas: ["visitas", "horas"], graficos: null, mostrarPromedio: false });
    await user.click(screen.getByRole("button", { name: "Restablecer" }));
    expect(screen.queryByText(/Vista tuya/)).not.toBeInTheDocument();
    expect(focoUsable()).toBe(true);
  });

  it("QA #83: «Reintentar» desaparece mientras guarda y el foco cae al <body> (no queda en el aviso ni en un control cercano)", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    guardar.mockResolvedValueOnce(sinConexion);
    vista(undefined, guardar);
    await user.click(botonEditarColumnas());
    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "HORAS" }));
    await user.click(await screen.findByRole("button", { name: "Reintentar" }));
    await screen.findByText("Guardamos cómo ves Reportes. Solo cambia para vos.");
    expect(focoUsable()).toBe(true);
  });

  it("la tabla tiene un alto mínimo propio (el encabezado y cinco filas): con las tarjetas y las notas arriba, el panel se desplaza y la tabla no queda sin filas (1366×768: 39 px; en develop eran 289)", () => {
    vista();
    // jsdom no mide: se mira que el contenedor de la tabla se proteja con un alto mínimo propio.
    const contenedor = tabla().closest("div.overflow-hidden");
    expect(contenedor?.className ?? "").toMatch(/(^|\s)min-h-\[250px\]/);
  });

  it("con el «% por cobrar» oculto (V2) el último gráfico visible se quita (#255): queda «+ Sumar un gráfico» y no uno escondido", async () => {
    const user = userEvent.setup();
    vista();
    for (const etiqueta of ["PRESENTACIONES", "VENTAS", "HORAS"]) {
      await user.click(botonDelGrafico(etiqueta));
      await user.click(screen.getByRole("button", { name: "Quitar gráfico" }));
    }
    expect(screen.queryByRole("button", { name: /Editar el gráfico/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+ Sumar un gráfico" })).toBeInTheDocument();
  });
  it("QA #83: con la fila de tarjetas en cuatro lugares (tres gráficos y «+ Sumar un gráfico») el editor de la primera tarjeta, de 330 px y anclado a la derecha de una tarjeta de 240 px, se corta 50 a 90 px contra el borde izquierdo del panel (1280 a 1440 px)", async () => {
    const user = userEvent.setup();
    vista();
    await user.click(botonDelGrafico("HORAS"));
    // jsdom no mide: se mira que el editor de la primera tarjeta no se ancle solo por su borde derecho (en Chromium: recorte de 90, 68 y 50 px a 1280, 1366 y 1440).
    const editor = screen.getByRole("dialog", { name: "Editar gráfico" });
    expect(editor.className).not.toMatch(/(^|\s)right-0(\s|$)/);
  });
});
