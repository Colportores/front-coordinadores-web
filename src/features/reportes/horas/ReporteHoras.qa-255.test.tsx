import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";

import type { GuardarPreferencias, ResultadoDeGuardado } from "@/datos/reportes/contrato";
import type { DescargarInforme } from "@/datos/reportes/informe";
import type { PreferenciasDeReporte } from "@/datos/reportes/preferencias";

import { datosDePruebaConEmbudo } from "./datos-de-prueba";
import { ReporteHoras } from "./ReporteHoras";

/**
 * QA de #255 (PR #256, vista 32 · K · 02, 07, 08 y 10): «Quitar gráfico» también con el último y «Mostrar promedio del grupo» en la
 * preferencia de Supabase. Complementa a `ReporteHoras.vista-propia.test.tsx` con las combinaciones: lo que se guarda cuando se juntan
 * «ninguno» y el promedio, la reentrada, las fallas a mitad y lo que no se debe romper con la pantalla sin gráficos.
 */

const guardadoOk: GuardarPreferencias = async (preferencias) => ({ ok: true, preferencias });
const mock = (respuesta: GuardarPreferencias = guardadoOk) => vi.fn<GuardarPreferencias>(respuesta);
const sinConexion: ResultadoDeGuardado = { ok: false, causa: "sin-conexion" };

const tabla = () => screen.getByRole("table");
const interruptor = () => screen.getByRole("switch", { name: "Mostrar promedio del grupo" });
const botonDelGrafico = (etiqueta: string) => screen.getByRole("button", { name: `Editar el gráfico ${etiqueta}` });
const tarjetas = () =>
  screen
    .getAllByRole("region")
    .map((r) => r.getAttribute("aria-label") ?? "")
    .filter((n) => n === n.toUpperCase() && !n.startsWith("DEPTO."));
const filaDelPromedio = () => within(tabla()).queryByText("PROMEDIO");

function vista(preferencias?: PreferenciasDeReporte, guardar: GuardarPreferencias = guardadoOk, extra: Record<string, unknown> = {}) {
  return render(<ReporteHoras datos={datosDePruebaConEmbudo()} preferencias={preferencias} guardarPreferencias={guardar} {...extra} />);
}

async function quitarElGrafico(user: ReturnType<typeof userEvent.setup>, etiqueta: string) {
  await user.click(botonDelGrafico(etiqueta));
  await user.click(within(screen.getByRole("dialog", { name: "Editar gráfico" })).getByRole("button", { name: "Quitar gráfico" }));
}

const NINGUNO_Y_PROMEDIO: PreferenciasDeReporte = { columnas: [], graficos: [], mostrarPromedio: true };

describe("QA #255 · K · 08 · sin gráficos, con el promedio encendido, al volver a entrar", () => {
  it("Dado lo guardado «ninguno» y promedio encendido, Cuando entra, Entonces ve la tabla con la fila PROMEDIO, «+ Sumar un gráfico», «Vista tuya · Restablecer» y ningún gráfico", () => {
    vista(NINGUNO_Y_PROMEDIO);

    expect(tarjetas()).toEqual([]);
    expect(tabla()).toBeInTheDocument();
    expect(filaDelPromedio()).toBeInTheDocument();
    expect(interruptor()).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "+ Sumar un gráfico" })).toBeInTheDocument();
    expect(screen.getByText(/Vista tuya ·/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText(/único gráfico/)).not.toBeInTheDocument();
  });

  it("sin violaciones de axe A/AA sin gráficos, con el promedio y con el aviso de «guardado»", async () => {
    const user = userEvent.setup();
    const { container } = vista(undefined, mock());
    for (const etiqueta of ["VENTAS", "PRESENTACIONES", "HORAS"]) await quitarElGrafico(user, etiqueta);
    await user.click(interruptor());
    await screen.findByText("Guardamos cómo ves Reportes. Solo cambia para vos.");

    const resultado = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(resultado.violations.map((v) => v.id)).toEqual([]);
  });

  it("lo guardado es solo el % por cobrar (que hoy no se dibuja): se ve como sin gráficos y «+ Sumar un gráfico» pone uno que sí se ve", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    vista({ columnas: [], graficos: [{ cifra: "porCobrar", tipo: "barras", periodo: "toda_la_campania" }], mostrarPromedio: false }, guardar);
    expect(tarjetas()).toEqual([]);

    await user.click(screen.getByRole("button", { name: "+ Sumar un gráfico" }));

    expect(tarjetas()).toHaveLength(1);
    expect(tarjetas()).not.toContain("% POR COBRAR");
    await waitFor(() => expect(guardar).toHaveBeenCalledTimes(1));
  });
});

describe("QA #255 · K · 10 · fallas a mitad, con «ninguno» y el promedio", () => {
  it("falla al guardar «ninguno»: la pantalla queda sin gráficos, el aviso dice qué hacer y «Reintentar» guarda lo mismo sin perder nada", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    guardar.mockResolvedValueOnce(sinConexion);
    vista({ columnas: [], graficos: [{ cifra: "horas", tipo: "barras", periodo: "ultimas_8" }], mostrarPromedio: true }, guardar);

    await quitarElGrafico(user, "HORAS");

    const aviso = await screen.findByRole("alert");
    expect(aviso).toHaveTextContent("No pudimos guardar cómo ves Reportes");
    expect(within(aviso).getByRole("button", { name: "Reintentar" })).toBeEnabled();
    expect(tarjetas()).toEqual([]);
    expect(filaDelPromedio()).toBeInTheDocument();

    await user.click(within(aviso).getByRole("button", { name: "Reintentar" }));

    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(guardar).toHaveBeenCalledTimes(2);
    expect(guardar).toHaveBeenLastCalledWith({ columnas: [], graficos: [], mostrarPromedio: true });
    expect(tarjetas()).toEqual([]);
  });

  it("falla al guardar el promedio y después se quita un gráfico: el guardado siguiente lleva las dos cosas, nada queda a medias", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    guardar.mockResolvedValueOnce(sinConexion);
    vista(undefined, guardar);

    await user.click(interruptor());
    await screen.findByRole("alert");
    await quitarElGrafico(user, "VENTAS");

    await waitFor(() => expect(guardar).toHaveBeenCalledTimes(2));
    const ultimo = guardar.mock.calls[1][0];
    expect(ultimo.mostrarPromedio).toBe(true);
    expect(ultimo.graficos?.map((g) => g.cifra)).toEqual(["horas", "presentaciones", "porCobrar"]);
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("el pedido ni llega al servidor (tira) al guardar «ninguno»: nada queda «guardando», el interruptor y «+ Sumar un gráfico» siguen habilitados", async () => {
    const user = userEvent.setup();
    const guardar = mock(() => Promise.reject(new Error("net::ERR_INTERNET_DISCONNECTED")));
    vista({ columnas: [], graficos: [{ cifra: "horas", tipo: "barras", periodo: "ultimas_8" }], mostrarPromedio: false }, guardar);

    await quitarElGrafico(user, "HORAS");

    await screen.findByRole("alert");
    expect(interruptor()).not.toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "+ Sumar un gráfico" })).toBeEnabled();
    expect(screen.queryByText(/Guardando/)).not.toBeInTheDocument();
  });
});

describe("QA #255 · «Restablecer» con «ninguno» y el promedio", () => {
  it("Restablecer guarda [], null y false, devuelve los gráficos de todos, apaga el promedio y saca «Vista tuya»", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    vista(NINGUNO_Y_PROMEDIO, guardar);

    await user.click(screen.getByRole("button", { name: "Restablecer" }));

    expect(tarjetas()).toEqual(["HORAS", "PRESENTACIONES", "VENTAS"]);
    expect(interruptor()).toHaveAttribute("aria-checked", "false");
    expect(filaDelPromedio()).not.toBeInTheDocument();
    expect(screen.queryByText(/Vista tuya ·/)).not.toBeInTheDocument();
    await waitFor(() => expect(guardar).toHaveBeenLastCalledWith({ columnas: [], graficos: null, mostrarPromedio: false }));
  });
});

describe("QA #255 · el resto de la pantalla con «ninguno»", () => {
  it("los botones «Informe PDF» y «Datos CSV» siguen habilitados y el PDF pide el informe sin gráficos de por medio", async () => {
    const user = userEvent.setup();
    const informe = vi.fn<DescargarInforme>(() => new Promise(() => {}));
    vista(NINGUNO_Y_PROMEDIO, mock(), { descargarInforme: informe });

    const pdf = screen.getByRole("button", { name: /Informe PDF/ });
    expect(pdf).not.toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: /Datos CSV/ })).not.toHaveAttribute("aria-disabled", "true");
    await user.click(pdf);

    expect(informe).toHaveBeenCalledTimes(1);
  });

  it("cambiar de Semanas a Días y de vuelta no trae los gráficos de vuelta ni abre un editor", async () => {
    const user = userEvent.setup();
    vista({ columnas: [], graficos: [], mostrarPromedio: false });

    await user.click(screen.getByRole("button", { name: "Días" }));
    expect(tarjetas()).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Semanas" }));

    expect(tarjetas()).toEqual([]);
    expect(screen.getByRole("button", { name: "+ Sumar un gráfico" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("en el rango libre con «ninguno» no hay «+ Sumar un gráfico» ni «⋯» y el interruptor del promedio sigue andando", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    vista({ columnas: [], graficos: [], mostrarPromedio: false }, guardar);

    await user.click(screen.getByRole("button", { name: "Rango" }));
    expect(screen.queryByRole("button", { name: "+ Sumar un gráfico" })).not.toBeInTheDocument();
    await user.click(interruptor());

    expect(interruptor()).toHaveAttribute("aria-checked", "true");
    await waitFor(() => expect(guardar).toHaveBeenLastCalledWith({ columnas: [], graficos: [], mostrarPromedio: true }));
  });

  it("con «Quitar gráfico» por teclado (Enter) el foco pasa a «+ Sumar un gráfico» y un segundo Enter no quita ni guarda nada más", async () => {
    const user = userEvent.setup();
    const guardar = mock();
    vista({ columnas: [], graficos: [{ cifra: "horas", tipo: "barras", periodo: "ultimas_8" }], mostrarPromedio: false }, guardar);
    botonDelGrafico("HORAS").focus();
    await user.keyboard("{Enter}");
    const quitar = within(screen.getByRole("dialog", { name: "Editar gráfico" })).getByRole("button", { name: "Quitar gráfico" });
    quitar.focus();
    await user.keyboard("{Enter}");

    expect(screen.getByRole("button", { name: "+ Sumar un gráfico" })).toHaveFocus();
    await waitFor(() => expect(guardar).toHaveBeenCalledTimes(1));
    expect(tarjetas()).toEqual([]);
  });
});
