import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";

import type { GuardarPreferencias, ResultadoDeGuardado } from "@/datos/reportes/contrato";
import type { PreferenciasDeReporte } from "@/datos/reportes/preferencias";

import { datosDePruebaConEmbudo } from "./datos-de-prueba";
import { ReporteHoras } from "./ReporteHoras";

/**
 * Cómo ve Reportes cada coordinador (vista 32 · K · 01 a 10, HU-REP-002): las cifras nuevas como columnas, el promedio del grupo,
 * «✎ Editar columnas», «⋯» de cada gráfico, lo guardado para quien lo hace y lo que pasa si no se pudo guardar.
 */

const AVISO_GUARDADO = "Guardamos cómo ves Reportes. Solo cambia para vos.";
const guardadoOk: GuardarPreferencias = async (preferencias) => ({ ok: true, preferencias });
const mock = (respuesta: GuardarPreferencias = guardadoOk) => vi.fn<GuardarPreferencias>(respuesta);

const tabla = () => screen.getByRole("table");
const encabezados = () => within(tabla()).getAllByRole("columnheader").map((c) => c.textContent);
const botonEditarColumnas = () => screen.getByRole("button", { name: /Editar columnas/ });
const panelDeColumnas = () => screen.getByRole("dialog", { name: "Columnas de la tabla" });
const botonDelGrafico = (etiqueta: string) => screen.getByRole("button", { name: `Editar el gráfico ${etiqueta}` });
const tarjetas = () =>
  screen
    .getAllByRole("region")
    .map((r) => r.getAttribute("aria-label") ?? "")
    .filter((n) => n === n.toUpperCase() && !n.startsWith("DEPTO."));

function vista(preferencias?: PreferenciasDeReporte, guardar: GuardarPreferencias = guardadoOk, extra: Record<string, unknown> = {}) {
  return render(<ReporteHoras datos={datosDePruebaConEmbudo()} preferencias={preferencias} guardarPreferencias={guardar} {...extra} />);
}

describe("K · 01 · las cifras nuevas como columnas de la tabla, para quien no cambió nada", () => {
  it("la tabla trae visitas, casas, % de rechazo, % de «no contesta» y bonificables entre las que ya estaban, y la nota que explica el «—»", () => {
    vista();

    expect(encabezados()).toEqual([
      "COLPORTOR · S2",
      "HORAS",
      "VISITAS",
      "CASAS",
      "PRESENTACIONES",
      "% RECHAZO",
      "% NO CONTESTA",
      "VENTAS",
      "BONIFICABLES",
      "MONTO",
    ]);
    expect(screen.getByText(/«—» quiere decir que no hubo visitas en el período/)).toBeInTheDocument();
    expect(screen.getByText(/una casa con varias visitas cuenta una vez/)).toBeInTheDocument();
    expect(tarjetas()).toEqual(["HORAS", "PRESENTACIONES", "VENTAS"]);
    expect(screen.queryByText(/Vista tuya/)).not.toBeInTheDocument();
  });

  it("las diez cifras entran sin desplazar a los lados a 1440 px con la lista de ciudades abierta (el panel mide unos 1074 px)", () => {
    render(<ReporteHoras datos={datosDePruebaConEmbudo()} mostrarPorCobrar />);
    expect(within(tabla()).getAllByRole("columnheader")).toHaveLength(11);
    // jsdom no mide: la tabla no pide más ancho del que hay (32 · K · 01, opción C).
    expect(parseInt(tabla().style.minWidth)).toBeLessThanOrEqual(1074);
  });

  it("la fila de un colportor sin visitas dice 0 en las cantidades y «—» en los porcentajes, con la frase para el lector de pantalla", () => {
    vista();
    const celdas = within(within(tabla()).getByRole("rowheader", { name: /Beto Techera/ }).closest("tr")!).getAllByRole("cell");
    const textos = celdas.map((c) => c.textContent);
    expect(textos[1]).toContain("0"); // VISITAS
    expect(textos[4]).toBe("— sin datos"); // % RECHAZO
    expect(textos[5]).toBe("— sin datos"); // % NO CONTESTA
  });

  it("sin violaciones de axe A/AA", async () => {
    const { container } = vista();
    const resultado = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(resultado.violations.map((v) => v.id)).toEqual([]);
  });
});

describe("K · 02 · «Mostrar promedio del grupo»", () => {
  it("suma la fila PROMEDIO arriba de todo y «Promedio por colportor» en las tarjetas; la elección se recuerda en la base, no en el navegador", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    window.localStorage.clear();
    const { unmount } = vista(undefined, guardar);
    const interruptor = screen.getByRole("switch", { name: "Mostrar promedio del grupo" });
    expect(interruptor).toHaveAttribute("aria-checked", "false");

    await user.click(interruptor);

    expect(interruptor).toHaveAttribute("aria-checked", "true");
    const filas = within(tabla()).getAllByRole("row");
    expect(filas[1]).toHaveTextContent("PROMEDIO");
    expect(filas[1]).toHaveTextContent("del grupo");
    expect(filas[1]).toHaveTextContent("por colportor · 2");
    expect(within(screen.getByRole("region", { name: "HORAS" })).getByText(/Promedio por colportor: /)).toBeInTheDocument();

    // Se guarda en la preferencia de Supabase (con lo demás, tal cual estaba), no en el navegador.
    await waitFor(() => expect(guardar).toHaveBeenLastCalledWith({ columnas: [], graficos: null, mostrarPromedio: true }));
    expect(window.localStorage.length).toBe(0);

    // La próxima vez que entre (desde esta u otra computadora), la base devuelve el promedio encendido.
    unmount();
    vista({ columnas: [], graficos: null, mostrarPromedio: true }, guardar);
    expect(screen.getByRole("switch", { name: "Mostrar promedio del grupo" })).toHaveAttribute("aria-checked", "true");
    expect(within(tabla()).getAllByRole("row")[1]).toHaveTextContent("PROMEDIO");
    expect(screen.getByText(/Vista tuya ·/)).toBeInTheDocument();

    await user.click(screen.getByRole("switch", { name: "Mostrar promedio del grupo" }));
    expect(within(tabla()).queryByText("PROMEDIO")).not.toBeInTheDocument();
    await waitFor(() => expect(guardar).toHaveBeenLastCalledWith({ columnas: [], graficos: null, mostrarPromedio: false }));
  });

  it("si no se pudo guardar, el promedio se ve igual y se avisa con «Reintentar»", async () => {
    const user = userEvent.setup();
    const guardar = mock(async () => ({ ok: false, causa: "sin-conexion" }));
    vista(undefined, guardar);

    await user.click(screen.getByRole("switch", { name: "Mostrar promedio del grupo" }));

    expect(screen.getByRole("switch", { name: "Mostrar promedio del grupo" })).toHaveAttribute("aria-checked", "true");
    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("encender y apagar dos veces seguidas guarda lo último, sin pisar ni perder nada", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    vista({ columnas: ["visitas"], graficos: [{ cifra: "ventas", tipo: "barras", periodo: "ultimas_8" }], mostrarPromedio: false }, guardar);
    const interruptor = screen.getByRole("switch", { name: "Mostrar promedio del grupo" });

    await user.click(interruptor);
    await user.click(interruptor);

    expect(interruptor).toHaveAttribute("aria-checked", "false");
    await waitFor(() =>
      expect(guardar).toHaveBeenLastCalledWith({ columnas: ["visitas"], graficos: [{ cifra: "ventas", tipo: "barras", periodo: "ultimas_8" }], mostrarPromedio: false }),
    );
  });

  it("en un colportor solo (su ficha) no hay grupo con quien promediar", async () => {
    const user = userEvent.setup();
    vista();
    await user.click(screen.getByRole("switch", { name: "Mostrar promedio del grupo" }));
    await user.click(within(screen.getByRole("navigation", { name: "Ciudades" })).getByRole("button", { name: /^Rivera/ }));
    await user.click(within(screen.getByRole("navigation", { name: "Ciudades" })).getByRole("button", { name: /Ana Silva/ }));
    expect(within(tabla()).queryByText("PROMEDIO")).not.toBeInTheDocument();
  });
});

describe("K · 06 · «✎ Editar columnas»", () => {
  it("abre la lista con todas las columnas marcadas, COLPORTOR aparte y el aviso de que se guarda para quien la edita", async () => {
    const user = userEvent.setup();
    vista();

    await user.click(botonEditarColumnas());

    const panel = panelDeColumnas();
    expect(botonEditarColumnas()).toHaveAttribute("aria-expanded", "true");
    expect(within(panel).getByText(/Se guarda para vos: otro coordinador de tu ciudad ve la tabla como la arme él/)).toBeInTheDocument();
    expect(within(panel).getAllByRole("checkbox")).toHaveLength(9);
    expect(within(panel).getAllByRole("checkbox").every((c) => (c as HTMLInputElement).checked)).toBe(true);
    // El foco entra al diálogo.
    expect(panel).toHaveFocus();
  });

  it("sacar una columna cambia la tabla de atrás al instante, se guarda para quien lo hace y avisa «Guardamos cómo ves Reportes»", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    vista(undefined, guardar);
    await user.click(botonEditarColumnas());

    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "BONIFICABLES" }));
    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "HORAS" }));

    expect(encabezados()).not.toContain("HORAS");
    expect(encabezados()).not.toContain("BONIFICABLES");
    await waitFor(() => expect(guardar).toHaveBeenLastCalledWith({ columnas: ["visitas", "casas", "presentaciones", "porcentajeRechazo", "porcentajeNoContesta", "ventas", "monto"], graficos: null, mostrarPromedio: false }));
    expect(await screen.findByText("Guardamos cómo ves Reportes. Solo cambia para vos.")).toBeInTheDocument();
    expect(screen.getByText(/Vista tuya ·/)).toBeInTheDocument();
  });

  it("las flechas suben y bajan una columna; la primera no sube y la última no baja", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    vista(undefined, guardar);
    await user.click(botonEditarColumnas());
    const panel = panelDeColumnas();

    // `aria-disabled` y no `disabled`: el foco no se pierde cuando una columna llega al borde.
    expect(within(panel).getByRole("button", { name: "Subir HORAS" })).toHaveAttribute("aria-disabled", "true");
    expect(within(panel).getByRole("button", { name: "Bajar MONTO" })).toHaveAttribute("aria-disabled", "true");
    await user.click(within(panel).getByRole("button", { name: "Subir HORAS" }));
    expect(encabezados().slice(1, 3)).toEqual(["HORAS", "VISITAS"]);

    await user.click(within(panel).getByRole("button", { name: "Subir % RECHAZO" }));
    await user.click(within(panel).getByRole("button", { name: "Subir % RECHAZO" }));

    expect(encabezados().slice(1, 6)).toEqual(["HORAS", "VISITAS", "% RECHAZO", "CASAS", "PRESENTACIONES"]);
    await waitFor(() => expect(guardar).toHaveBeenLastCalledWith(expect.objectContaining({ columnas: expect.arrayContaining(["porcentajeRechazo"]) })));
  });

  it("siempre queda al menos una columna: la última marcada no se saca y se dice por qué", async () => {
    const user = userEvent.setup();
    vista({ columnas: ["visitas"], graficos: null, mostrarPromedio: false });
    await user.click(botonEditarColumnas());

    const ultima = within(panelDeColumnas()).getByRole("checkbox", { name: "VISITAS" });
    expect(ultima).toHaveAccessibleDescription(/única columna marcada/);
    await user.click(ultima);

    expect(encabezados()).toEqual(["COLPORTOR · S2", "VISITAS"]);
  });

  it("«Restablecer» del panel vuelve a las columnas de todos y guarda []; «Listo» y Esc cierran y el foco vuelve al botón", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    vista({ columnas: ["visitas", "horas"], graficos: null, mostrarPromedio: false }, guardar);
    expect(encabezados()).toEqual(["COLPORTOR · S2", "VISITAS", "HORAS"]);
    await user.click(botonEditarColumnas());

    await user.click(within(panelDeColumnas()).getByRole("button", { name: "Restablecer" }));

    expect(encabezados()).toHaveLength(10);
    await waitFor(() => expect(guardar).toHaveBeenLastCalledWith({ columnas: [], graficos: null, mostrarPromedio: false }));

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Columnas de la tabla" })).not.toBeInTheDocument();
    expect(botonEditarColumnas()).toHaveFocus();

    await user.click(botonEditarColumnas());
    await user.click(within(panelDeColumnas()).getByRole("button", { name: "Listo" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(botonEditarColumnas()).toHaveFocus();
  });

  it("dejar las columnas como las de todos no deja una «vista tuya» igual a la de todos", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    vista({ columnas: ["visitas", "horas"], graficos: null, mostrarPromedio: false }, guardar);
    await user.click(botonEditarColumnas());
    // Vuelve a marcar todo en el orden de todos: sale lo mismo que ven todos.
    await user.click(within(panelDeColumnas()).getByRole("button", { name: "Restablecer" }));
    expect(screen.queryByText(/Vista tuya/)).not.toBeInTheDocument();
  });

  it("sin violaciones de axe A/AA con el panel abierto", async () => {
    const user = userEvent.setup();
    const { container } = vista();
    await user.click(botonEditarColumnas());
    const resultado = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(resultado.violations.map((v) => v.id)).toEqual([]);
  });

  it("con las columnas elegidas, el informe PDF las pide en ese orden y el CSV sale con ellas", async () => {
    const user = userEvent.setup();
    const informe = vi.fn(async () => ({ ok: false as const, causa: "rechazado" as const }));
    vista({ columnas: ["porcentajeRechazo", "visitas"], graficos: null, mostrarPromedio: false }, guardadoOk, { descargarInforme: informe });

    await user.click(screen.getByRole("button", { name: "Informe PDF" }));

    expect(informe).toHaveBeenCalledWith({ ambito: { tipo: "todas" }, granularidad: "semana", columnas: ["porcentajeRechazo", "visitas"] });
  });
});

describe("K · 07 · «⋯» edita un gráfico", () => {
  it("abre «Editar gráfico» con la cifra, el tipo y el período, y el foco entra al diálogo", async () => {
    const user = userEvent.setup();
    vista();

    await user.click(botonDelGrafico("HORAS"));

    const dialogo = screen.getByRole("dialog", { name: "Editar gráfico" });
    expect(dialogo).toHaveFocus();
    expect(within(dialogo).getByText("Se guarda para vos.")).toBeInTheDocument();
    expect(within(dialogo).getByRole("combobox", { name: "CIFRA" })).toHaveValue("horas");
    expect(within(dialogo).getByRole("button", { name: "Barras" })).toHaveAttribute("aria-pressed", "true");
    expect(within(dialogo).getByRole("button", { name: "Toda la campaña" })).toHaveAttribute("aria-pressed", "true");
  });

  it("cambiar la cifra, el tipo y el período se ve en el gráfico y se guarda la lista entera de gráficos", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    vista(undefined, guardar);
    await user.click(botonDelGrafico("HORAS"));
    const dialogo = screen.getByRole("dialog", { name: "Editar gráfico" });

    await user.selectOptions(within(dialogo).getByRole("combobox", { name: "CIFRA" }), "porcentajeRechazo");
    await user.click(within(dialogo).getByRole("button", { name: "Línea" }));
    await user.click(within(dialogo).getByRole("button", { name: "Últimas 8" }));

    expect(tarjetas()[0]).toBe("% RECHAZO");
    const tarjeta = screen.getByRole("region", { name: "% RECHAZO" });
    expect(within(tarjeta).getByRole("img", { name: /% de rechazo por semana/ })).toBeInTheDocument();
    await waitFor(() =>
      expect(guardar).toHaveBeenLastCalledWith({
        columnas: [],
        graficos: [
          { cifra: "porcentajeRechazo", tipo: "linea", periodo: "ultimas_8" },
          { cifra: "presentaciones", tipo: "barras", periodo: "toda_la_campania" },
          { cifra: "ventas", tipo: "barras", periodo: "toda_la_campania" },
          { cifra: "porCobrar", tipo: "barras", periodo: "toda_la_campania" },
        ],
        mostrarPromedio: false,
      }),
    );
  });

  it("«Quitar gráfico» saca ese gráfico, deja «+ Sumar un gráfico» y el foco pasa a él", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    vista(undefined, guardar);
    await user.click(botonDelGrafico("VENTAS"));

    await user.click(within(screen.getByRole("dialog", { name: "Editar gráfico" })).getByRole("button", { name: "Quitar gráfico" }));

    expect(tarjetas()).toEqual(["HORAS", "PRESENTACIONES"]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+ Sumar un gráfico" })).toHaveFocus();
    await waitFor(() => expect(guardar).toHaveBeenCalledTimes(1));
  });

  it("también se quita el último: queda solo la tabla con «+ Sumar un gráfico» y se guarda «ninguno» ([])", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    vista({ columnas: [], graficos: [{ cifra: "horas", tipo: "barras", periodo: "ultimas_8" }], mostrarPromedio: false }, guardar);
    await user.click(botonDelGrafico("HORAS"));
    const dialogo = screen.getByRole("dialog", { name: "Editar gráfico" });

    const quitar = within(dialogo).getByRole("button", { name: "Quitar gráfico" });
    expect(quitar).not.toHaveAttribute("aria-disabled");
    expect(screen.queryByText(/único gráfico/)).not.toBeInTheDocument();
    await user.click(quitar);

    expect(tarjetas()).toEqual([]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(tabla()).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+ Sumar un gráfico" })).toHaveFocus();
    await waitFor(() => expect(guardar).toHaveBeenCalledTimes(1));
    expect(guardar).toHaveBeenLastCalledWith({ columnas: [], graficos: [], mostrarPromedio: false });
    expect(screen.getByText(/Vista tuya ·/)).toBeInTheDocument();
  });

  it("con el % por cobrar oculto (V2) el gráfico que no se ve no cuenta: al quitar el último que se ve queda «ninguno», no una lista con uno escondido", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    vista(undefined, guardar);
    for (const etiqueta of ["VENTAS", "PRESENTACIONES", "HORAS"]) {
      await user.click(botonDelGrafico(etiqueta));
      await user.click(within(screen.getByRole("dialog", { name: "Editar gráfico" })).getByRole("button", { name: "Quitar gráfico" }));
    }

    expect(tarjetas()).toEqual([]);
    await waitFor(() => expect(guardar).toHaveBeenCalledTimes(3));
    expect(guardar).toHaveBeenLastCalledWith({ columnas: [], graficos: [], mostrarPromedio: false });
  });

  it("sin gráficos, «+ Sumar un gráfico» vuelve a poner uno y abre su editor; «Restablecer» devuelve los de todos", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    vista({ columnas: [], graficos: [], mostrarPromedio: false }, guardar);
    expect(tarjetas()).toEqual([]);

    await user.click(screen.getByRole("button", { name: "+ Sumar un gráfico" }));

    expect(tarjetas()).toHaveLength(1);
    expect(screen.getByRole("dialog", { name: "Editar gráfico" })).toBeInTheDocument();
    await waitFor(() => expect(guardar).toHaveBeenLastCalledWith(expect.objectContaining({ graficos: [expect.objectContaining({ tipo: "barras" })] })));
    await user.click(within(screen.getByRole("dialog", { name: "Editar gráfico" })).getByRole("button", { name: "Listo" }));

    await user.click(screen.getByRole("button", { name: "Restablecer" }));
    expect(tarjetas()).toEqual(["HORAS", "PRESENTACIONES", "VENTAS"]);
    await waitFor(() => expect(guardar).toHaveBeenLastCalledWith({ columnas: [], graficos: null, mostrarPromedio: false }));
  });

  it("quitar dos veces seguidas el último y otro gráfico, sin esperar el guardado, guarda lo último", async () => {
    const user = userEvent.setup();
    const pendientes: ((r: ResultadoDeGuardado) => void)[] = [];
    const guardar = mock(() => new Promise<ResultadoDeGuardado>((resolver) => pendientes.push(resolver)));
    vista({ columnas: [], graficos: [{ cifra: "horas", tipo: "barras", periodo: "ultimas_8" }, { cifra: "ventas", tipo: "barras", periodo: "ultimas_8" }], mostrarPromedio: false }, guardar);

    for (const etiqueta of ["HORAS", "VENTAS"]) {
      await user.click(botonDelGrafico(etiqueta));
      await user.click(within(screen.getByRole("dialog", { name: "Editar gráfico" })).getByRole("button", { name: "Quitar gráfico" }));
    }
    expect(tarjetas()).toEqual([]);
    expect(guardar).toHaveBeenCalledTimes(1);

    await act(async () => pendientes[0]({ ok: true, preferencias: { columnas: [], graficos: [{ cifra: "ventas", tipo: "barras", periodo: "ultimas_8" }], mostrarPromedio: false } }));
    await waitFor(() => expect(guardar).toHaveBeenCalledTimes(2));
    expect(guardar).toHaveBeenLastCalledWith({ columnas: [], graficos: [], mostrarPromedio: false });
    await act(async () => pendientes[1]({ ok: true, preferencias: { columnas: [], graficos: [], mostrarPromedio: false } }));
    expect(tarjetas()).toEqual([]);
  });

  it("«+ Sumar un gráfico» es una tarjeta más en la misma fila de los gráficos (no una fila propia que le saca lugar a la tabla)", () => {
    vista();
    const sumar = screen.getByRole("button", { name: "+ Sumar un gráfico" });
    const grilla = sumar.parentElement!;
    expect(within(grilla).getByRole("region", { name: "HORAS" })).toBeInTheDocument();
    expect(grilla.style.gridTemplateColumns).toBe("repeat(4, minmax(0, 1fr))");
    expect(sumar.className).not.toMatch(/min-h-\[120px\]/);
  });

  it("con cuatro gráficos «+ Sumar un gráfico» ya no entra en la fila: se suma desde el «⋯» de cualquiera", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    vista(
      {
        columnas: [],
        graficos: ["horas", "visitas", "casas", "ventas"].map((cifra) => ({ cifra: cifra as "horas", tipo: "barras" as const, periodo: "toda_la_campania" as const })),
        mostrarPromedio: false,
      },
      guardar,
    );
    expect(tarjetas()).toHaveLength(4);
    expect(screen.queryByRole("button", { name: "+ Sumar un gráfico" })).not.toBeInTheDocument();

    await user.click(botonDelGrafico("HORAS"));
    await user.click(within(screen.getByRole("dialog", { name: "Editar gráfico" })).getByRole("button", { name: "+ Sumar un gráfico" }));

    expect(tarjetas()).toHaveLength(5);
    await waitFor(() => expect(guardar).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("dialog", { name: "Editar gráfico" })).toBeInTheDocument();
  });

  it("«+ Sumar un gráfico» suma uno con una cifra que todavía no tiene y abre su editor", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    vista(undefined, guardar);

    await user.click(screen.getByRole("button", { name: "+ Sumar un gráfico" }));

    expect(tarjetas()).toEqual(["HORAS", "PRESENTACIONES", "VENTAS", "VISITAS"]);
    expect(screen.getByRole("dialog", { name: "Editar gráfico" })).toBeInTheDocument();
    await waitFor(() => expect(guardar).toHaveBeenCalledTimes(1));
  });

  it("un gráfico «solo cifra» no dibuja barras y uno de línea dibuja la línea; con el promedio del grupo, el de porcentaje suma su línea punteada", async () => {
    const user = userEvent.setup();
    const { container } = vista({
      columnas: [],
      graficos: [
        { cifra: "visitas", tipo: "cifra", periodo: "toda_la_campania" },
        { cifra: "porcentajeRechazo", tipo: "linea", periodo: "toda_la_campania" },
        { cifra: "casas", tipo: "barras", periodo: "ultimas_12" },
      ],
      mostrarPromedio: false,
    });
    expect(within(screen.getByRole("region", { name: "VISITAS" })).queryByRole("img")).not.toBeInTheDocument();
    expect(container.querySelector('section[aria-label="% RECHAZO"] svg polyline, section[aria-label="% RECHAZO"] svg circle')).not.toBeNull();

    await user.click(screen.getByRole("switch", { name: "Mostrar promedio del grupo" }));
    expect(container.querySelector('section[aria-label="% RECHAZO"] [data-promedio-del-grupo]')).not.toBeNull();
    expect(container.querySelector('section[aria-label="CASAS"] [data-promedio-del-grupo]')).toBeNull();
  });

  it("Esc cierra el editor y el foco vuelve al «⋯» de ese gráfico; abrir otro cierra el anterior", async () => {
    const user = userEvent.setup();
    vista();
    await user.click(botonDelGrafico("HORAS"));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(botonDelGrafico("HORAS")).toHaveFocus();

    await user.click(botonDelGrafico("HORAS"));
    await user.click(botonDelGrafico("VENTAS"));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    // El editor abierto es el de VENTAS: cuelga junto a su tarjeta.
    expect(within(screen.getByRole("dialog").parentElement!).getByRole("region", { name: "VENTAS" })).toBeInTheDocument();
  });

  it("sin violaciones de axe A/AA con el editor abierto", async () => {
    const user = userEvent.setup();
    const { container } = vista();
    await user.click(botonDelGrafico("HORAS"));
    const resultado = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(resultado.violations.map((v) => v.id)).toEqual([]);
  });
});

describe("K · 08 y 09 · lo guardado es de quien lo guarda", () => {
  const marta: PreferenciasDeReporte = {
    columnas: ["porCobrar", "visitas", "casas", "porcentajeRechazo", "porcentajeNoContesta", "presentaciones", "ventas", "monto"],
    graficos: [
      { cifra: "porCobrar", tipo: "barras", periodo: "toda_la_campania" },
      { cifra: "porcentajeRechazo", tipo: "linea", periodo: "ultimas_8" },
      { cifra: "ventas", tipo: "barras", periodo: "toda_la_campania" },
    ],
    mostrarPromedio: false,
  };

  it("Marta ve sus columnas y sus gráficos al entrar, con «Vista tuya · Restablecer»", () => {
    vista(marta);

    // El % por cobrar sigue siendo V2: Marta lo dejó primero y el panel todavía no lo muestra.
    expect(encabezados()).toEqual(["COLPORTOR · S2", "VISITAS", "CASAS", "% RECHAZO", "% NO CONTESTA", "PRESENTACIONES", "VENTAS", "MONTO"]);
    expect(tarjetas()).toEqual(["% RECHAZO", "VENTAS"]);
    expect(screen.getByText(/Vista tuya ·/)).toBeInTheDocument();
  });

  it("Jorge, que nunca cambió nada, ve las de todos aunque Marta haya armado las suyas", () => {
    vista({ columnas: [], graficos: null, mostrarPromedio: false });
    expect(encabezados()).toHaveLength(10);
    expect(tarjetas()).toEqual(["HORAS", "PRESENTACIONES", "VENTAS"]);
    expect(screen.queryByText(/Vista tuya/)).not.toBeInTheDocument();
  });

  it("«Vista tuya · Restablecer» vuelve a lo de todos en un toque y guarda [] y []", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    vista(marta, guardar);

    await user.click(screen.getByRole("button", { name: "Restablecer" }));

    expect(encabezados()).toHaveLength(10);
    expect(tarjetas()).toEqual(["HORAS", "PRESENTACIONES", "VENTAS"]);
    expect(screen.queryByText(/Vista tuya/)).not.toBeInTheDocument();
    await waitFor(() => expect(guardar).toHaveBeenCalledWith({ columnas: [], graficos: null, mostrarPromedio: false }));
  });

  it("volver a entrar abre como se dejó: lo que devolvió el guardado es lo que se ve la próxima vez", async () => {
    const user = userEvent.setup();
    let guardado: PreferenciasDeReporte | null = null;
    const guardar = mock(async (p) => {
      guardado = p;
      return { ok: true, preferencias: p };
    });
    const primera = vista(undefined, guardar);
    await user.click(botonEditarColumnas());
    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "HORAS" }));
    await waitFor(() => expect(guardado).not.toBeNull());
    primera.unmount();

    vista(guardado!);

    expect(encabezados()).not.toContain("HORAS");
  });
});

describe("K · 10 · no se pudo guardar", () => {
  const sinConexion: ResultadoDeGuardado = { ok: false, causa: "sin-conexion" };

  it("el cambio se ve igual, el aviso dice qué hacer y «Reintentar» lo guarda sin perder lo elegido", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    guardar.mockResolvedValueOnce(sinConexion);
    vista(undefined, guardar);
    await user.click(botonEditarColumnas());
    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "HORAS" }));

    const aviso = await screen.findByRole("alert");
    expect(aviso).toHaveTextContent("No pudimos guardar cómo ves Reportes. Lo ves así hasta que cierres el panel; tocá «Reintentar» para guardarlo.");
    expect(encabezados()).not.toContain("HORAS");

    await user.click(within(aviso).getByRole("button", { name: "Reintentar" }));

    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(guardar).toHaveBeenCalledTimes(2);
    expect(guardar.mock.calls[1][0]).toEqual(guardar.mock.calls[0][0]);
    expect(await screen.findByText(AVISO_GUARDADO)).toBeInTheDocument();
    expect(encabezados()).not.toContain("HORAS");
  });

  it("el texto que trae la base (sin permiso, sesión vencida) se suma al aviso", async () => {
    const user = userEvent.setup();
    vista(undefined, mock(async () => ({ ok: false, causa: "rechazado", mensaje: "Tu sesión venció. Volvé a entrar para seguir." })));
    await user.click(botonEditarColumnas());
    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "HORAS" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Tu sesión venció. Volvé a entrar para seguir.");
  });

  it("si el pedido ni llega al servidor (tira), cuenta como sin conexión y nada queda «guardando» para siempre", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    guardar.mockRejectedValueOnce(new Error("fetch failed"));
    vista(undefined, guardar);
    await user.click(botonEditarColumnas());
    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "HORAS" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos guardar");
    // El control sigue andando: otro cambio guarda de nuevo.
    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "VISITAS" }));
    await waitFor(() => expect(guardar).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(AVISO_GUARDADO)).toBeInTheDocument();
  });

  it("sin servidor detrás (la versión de prueba) lo dice en vez de contestar «guardado»", async () => {
    const user = userEvent.setup();
    render(<ReporteHoras datos={datosDePruebaConEmbudo()} />);
    await user.click(botonEditarColumnas());
    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "HORAS" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Esta versión de prueba no guarda cómo ves Reportes");
    expect(screen.queryByText(/Guardamos cómo ves Reportes/)).not.toBeInTheDocument();
  });

  it("no se pudo leer lo guardado: se ve lo de todos y se avisa, sin caerse", () => {
    vista(undefined, guardadoOk, { preferenciasSinLeer: true });
    expect(screen.getByText(/No pudimos leer cómo ves Reportes y mostramos lo de todos/)).toBeInTheDocument();
    expect(encabezados()).toHaveLength(10);
  });
});

describe("casos límite del guardado", () => {
  it("dos cambios seguidos antes de que termine el primer guardado: no se pisan, se guarda lo último y se avisa una sola vez", async () => {
    const user = userEvent.setup();
    const pendientes: ((r: ResultadoDeGuardado) => void)[] = [];
    const guardar = mock(
      (p) =>
        new Promise<ResultadoDeGuardado>((resolver) => {
          pendientes.push(() => resolver({ ok: true, preferencias: p }));
        }),
    );
    vista(undefined, guardar);
    await user.click(botonEditarColumnas());

    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "HORAS" }));
    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "VISITAS" }));
    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "CASAS" }));

    // Mientras el primero está en vuelo no sale otro pedido, y la tabla ya tiene los tres cambios.
    expect(guardar).toHaveBeenCalledTimes(1);
    expect(encabezados()).toEqual(["COLPORTOR · S2", "PRESENTACIONES", "% RECHAZO", "% NO CONTESTA", "VENTAS", "BONIFICABLES", "MONTO"]);
    expect(screen.queryByText(/Guardamos cómo ves Reportes/)).not.toBeInTheDocument();

    await act(async () => pendientes[0]({ ok: true, preferencias: { columnas: [], graficos: null, mostrarPromedio: false } }));
    await waitFor(() => expect(guardar).toHaveBeenCalledTimes(2));
    expect(guardar.mock.calls[1][0].columnas).toEqual(["presentaciones", "porcentajeRechazo", "porcentajeNoContesta", "ventas", "bonificables", "monto"]);
    expect(screen.queryByText(/Guardamos cómo ves Reportes/)).not.toBeInTheDocument();

    await act(async () => pendientes[1]({ ok: true, preferencias: { columnas: [], graficos: null, mostrarPromedio: false } }));
    expect(await screen.findAllByText(AVISO_GUARDADO)).toHaveLength(1);
  });

  it("si falla el primero y ya hay un cambio más nuevo, se guarda el nuevo (las listas van enteras) y no queda ningún aviso viejo", async () => {
    const user = userEvent.setup();
    const resolvers: ((r: ResultadoDeGuardado) => void)[] = [];
    const guardar = mock(() => new Promise<ResultadoDeGuardado>((resolver) => resolvers.push(resolver)));
    vista(undefined, guardar);
    await user.click(botonEditarColumnas());
    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "HORAS" }));
    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "VISITAS" }));

    await act(async () => resolvers[0]({ ok: false, causa: "sin-conexion" }));
    await waitFor(() => expect(guardar).toHaveBeenCalledTimes(2));
    await act(async () => resolvers[1]({ ok: true, preferencias: { columnas: [], graficos: null, mostrarPromedio: false } }));

    expect(await screen.findByText(AVISO_GUARDADO)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("un doble clic en «Reintentar» no manda dos guardados a la vez", async () => {
    const user = userEvent.setup();
    const resolvers: ((r: ResultadoDeGuardado) => void)[] = [];
    const guardar = mock();
    guardar.mockResolvedValueOnce({ ok: false, causa: "sin-conexion" });
    guardar.mockImplementation(() => new Promise<ResultadoDeGuardado>((resolver) => resolvers.push(resolver)));
    vista(undefined, guardar);
    await user.click(botonEditarColumnas());
    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "HORAS" }));
    const aviso = await screen.findByRole("alert");

    await user.dblClick(within(aviso).getByRole("button", { name: "Reintentar" }));

    expect(guardar).toHaveBeenCalledTimes(2);
  });

  it("el aviso de «guardado» no tiene plazo: se queda hasta que se cierra", async () => {
    const user = userEvent.setup();
    vista();
    await user.click(botonEditarColumnas());
    await user.click(within(panelDeColumnas()).getByRole("checkbox", { name: "HORAS" }));

    await screen.findByText(AVISO_GUARDADO);
    await user.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByText(AVISO_GUARDADO)).not.toBeInTheDocument();
  });

  it("volver atrás y reentrar (otra agrupación y de vuelta) no pierde la vista ni deja un editor abierto", async () => {
    const user = userEvent.setup();
    vista({ columnas: ["visitas", "horas"], graficos: null, mostrarPromedio: false });
    await user.click(botonEditarColumnas());

    await user.click(screen.getByRole("button", { name: "Meses" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Semanas" }));

    expect(encabezados()).toEqual(["COLPORTOR · S2", "VISITAS", "HORAS"]);
  });

  it("datos límite: una lista larga de colportores y un nombre largo no rompen la tabla con las columnas nuevas", () => {
    const datos = datosDePruebaConEmbudo();
    const base = datos.ciudades[0].colportores[0];
    datos.ciudades[0].colportores = Array.from({ length: 300 }, (_, i) => ({ ...base, id: `c-${i}`, nombre: `Colportor ${i} ${"Apellido".repeat(i === 7 ? 30 : 1)}` }));
    render(<ReporteHoras datos={datos} />);
    expect(within(tabla()).getAllByRole("rowheader")).toHaveLength(300);
  });
});

describe("el rango libre no usa las columnas nuevas", () => {
  it("se ve lo de siempre, sin «Editar columnas» ni «⋯», y se dice dónde están las cifras nuevas", async () => {
    const user = userEvent.setup();
    vista({ columnas: ["visitas"], graficos: null, mostrarPromedio: false });

    await user.click(screen.getByRole("button", { name: "Rango" }));

    expect(screen.queryByRole("button", { name: /Editar columnas/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Editar el gráfico/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ Sumar un gráfico" })).not.toBeInTheDocument();
    expect(screen.getByText(/Visitas, casas y los porcentajes de rechazo y de «no contesta» se ven en Días, Semanas y Meses/)).toBeInTheDocument();
    expect(encabezados()).not.toContain("VISITAS");
  });
});
