import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ColportorDeEquipo, DatosEquipoPorCiudad } from "@/datos/equipo/contrato";
import { crearFuenteFichaSimulada } from "@/datos/equipo/ficha/simulado";
import { fijarFlags } from "@/test/flags";

import type { AccionesEquipo } from "./acciones";
import { colportor, datosDePrueba } from "./datos-de-prueba";
import { EquipoVista } from "./EquipoVista";

/**
 * #254 · el filtro «Dados de baja» suma a quienes se quitó de la campaña (0224), con su ficha de solo lectura («del 01/09 al 13/10»).
 * Solo figuran en «Zonas»: no tienen becas ni acompañamientos, y la fila no ofrece zona ni «Quitar de la campaña».
 */
vi.mock("@/features/equipo/zonas/MapaZonas", () => ({ MapaZonas: () => <div data-testid="mapa" /> }));

const fuente = crearFuenteFichaSimulada(() => new Date("2026-10-20T14:20:00.000Z"));

const AGUSTIN: ColportorDeEquipo = {
  id: "quitado-agustin-barreto",
  nombre: "Agustín Barreto",
  ciudadId: "riv",
  zonaActual: null,
  zonasAnteriores: [{ nombre: "Lagunón", desde: "2026-09-01", hasta: "2026-10-13", eliminada: false, inicial: false }],
  casasRegistradas: 0,
  acompanamientos: [],
  contadoDesde: "2026-09-01",
  quitadoDeLaCampania: { alta: "2026-09-01", baja: "2026-10-13" },
};

function datos(cambios: Partial<DatosEquipoPorCiudad> = {}): DatosEquipoPorCiudad {
  const base = datosDePrueba({ sePuedeQuitar: true });
  return {
    ...base,
    colportores: [
      ...base.colportores,
      colportor({ id: "lorena", nombre: "Lorena Acuña", ciudadId: "art", casasRegistradas: 50, cuentaDadaDeBaja: { origen: "PROPIA", en: "2026-10-14" } }),
    ],
    quitados: [AGUSTIN],
    ...cambios,
  };
}

function acciones(releer?: AccionesEquipo["quitadosDeLaCampania"]): AccionesEquipo {
  return {
    jornadasParaAcompanar: vi.fn(async () => ({ ok: true as const, jornadas: [] })),
    registrarAcompanamiento: vi.fn(async () => ({ ok: false as const, mensaje: "no" })),
    elegirCarrera: vi.fn(async () => ({ ok: false as const, mensaje: "no" })),
    asignarTipoDeBeca: vi.fn(async () => ({ ok: false as const, mensaje: "no" })),
    quitarDeCampania: vi.fn(async () => ({ ok: true as const })),
    obtenerFicha: vi.fn(async (c: { id: string; nombre: string }) => ({ ok: true as const, ficha: await fuente.obtenerFicha(c) })),
    ...(releer ? { quitadosDeLaCampania: releer } : {}),
  } as AccionesEquipo;
}

function mostrar(d = datos(), a = acciones()) {
  render(<EquipoVista datos={d} acciones={a} />);
  return { acciones: a, usuario: userEvent.setup() };
}

beforeEach(() => fijarFlags({ modoDev: true }));

describe("#254 · «Dados de baja» con los quitados de la campaña", () => {
  it("sin el filtro, quienes se quitaron no figuran en ninguna tabla", () => {
    mostrar();

    expect(screen.queryByText("Agustín Barreto")).not.toBeInTheDocument();
  });

  it("con el filtro, quien se quitó figura junto a quien eliminó su cuenta, con «En la campaña del 01/09 al 13/10» y su última zona", async () => {
    const { usuario } = mostrar();

    await usuario.click(screen.getByRole("button", { name: "Dados de baja" }));

    expect(screen.getByRole("button", { name: "Lorena Acuña" })).toBeInTheDocument();
    const fila = screen.getByRole("button", { name: "Agustín Barreto" }).closest("tr")!;
    expect(fila).toHaveTextContent("En la campaña del 01/09 al 13/10");
    expect(fila).toHaveTextContent("Ya no está en la campaña");
    expect(fila).toHaveTextContent("Lagunón");
    expect(fila).toHaveTextContent("01/09 a 13/10");
    // Sin casas que contar y sin acciones: ni zona ni «Quitar de la campaña».
    expect(within(fila).getByText("sin dato")).toBeInTheDocument();
    expect(within(fila).queryByRole("button", { name: /Quitar/ })).not.toBeInTheDocument();
    expect(within(fila).queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Emiliano Sosa" })).not.toBeInTheDocument();
  });

  it("su ficha es de solo lectura y «‹ Volver a Equipo · Dados de baja» vuelve al filtro", async () => {
    const { usuario, acciones: a } = mostrar();
    await usuario.click(screen.getByRole("button", { name: "Dados de baja" }));

    await usuario.click(screen.getByRole("button", { name: "Agustín Barreto" }));

    expect(await screen.findByText("Dado de baja el 13/10")).toBeInTheDocument();
    expect(a.obtenerFicha).toHaveBeenCalledWith({ id: "quitado-agustin-barreto", nombre: "Agustín Barreto" });
    expect(screen.getByText(/Se quitó a Agustín Barreto de la campaña el 13\/10\. La ficha es de solo lectura/)).toBeInTheDocument();
    await usuario.click(screen.getByRole("button", { name: "‹ Volver a Equipo · Dados de baja" }));
    expect(screen.getByRole("button", { name: "Dados de baja" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Agustín Barreto" })).toBeInTheDocument();
  });

  it("con una ciudad elegida solo salen los de esa ciudad, y el vacío dice «en Bella Unión», no «en esta campaña»", async () => {
    const { usuario } = mostrar();
    await usuario.click(screen.getByRole("button", { name: "Dados de baja" }));

    await usuario.click(screen.getByRole("button", { name: /^Artigas/ }));
    expect(screen.queryByRole("button", { name: "Agustín Barreto" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Lorena Acuña" })).toBeInTheDocument();

    await usuario.click(screen.getByRole("button", { name: /^Bella Unión/ }));
    expect(screen.getByRole("status")).toHaveTextContent("Nadie fue dado de baja en Bella Unión.");
  });

  it("en «Becas» y «Acompañamientos» no figuran los quitados, y si no queda nadie manda a «Zonas»", async () => {
    const { usuario } = mostrar(datos({ colportores: datosDePrueba().colportores }));
    await usuario.click(screen.getByRole("button", { name: "Dados de baja" }));
    expect(screen.getByRole("button", { name: "Agustín Barreto" })).toBeInTheDocument();

    await usuario.click(screen.getByRole("button", { name: "Acompañamientos" }));

    expect(screen.queryByRole("button", { name: "Agustín Barreto" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Nadie dio de baja su cuenta en esta campaña. A quienes se quitó de la campaña los ves en «Zonas».");
  });

  it("si la fuente lee a los quitados y no hay nadie dado de baja, lo dice así", async () => {
    const { usuario } = mostrar(datos({ colportores: datosDePrueba().colportores, quitados: [] }));

    await usuario.click(screen.getByRole("button", { name: "Dados de baja" }));

    expect(screen.getByRole("status")).toHaveTextContent("Nadie fue dado de baja en esta campaña.");
  });

  it("sin los quitados (la base todavía no los lee) el filtro es el de siempre", async () => {
    const { usuario } = mostrar(datos({ quitados: undefined }));

    await usuario.click(screen.getByRole("button", { name: "Dados de baja" }));

    expect(screen.getByRole("button", { name: "Lorena Acuña" })).toBeInTheDocument();
    expect(screen.queryByText("Agustín Barreto")).not.toBeInTheDocument();
  });
});

describe("#254 · si no se pudo leer a los quitados, Equipo carga y solo «Dados de baja» avisa", () => {
  const noLeidos = () => datos({ quitados: undefined, quitadosNoLeidos: true });

  it("sin el filtro no se nota nada: la pestaña carga y no hay aviso", () => {
    mostrar(noLeidos());

    expect(screen.getByRole("table", { name: "Zonas de cada colportor" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("con el filtro dice qué pasó y qué hacer, y deja a quienes eliminaron su cuenta", async () => {
    const { usuario } = mostrar(noLeidos(), acciones(vi.fn()));

    await usuario.click(screen.getByRole("button", { name: "Dados de baja" }));

    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos leer a quienes se quitó de la campaña. Revisá la conexión y tocá «Reintentar».");
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Lorena Acuña" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Agustín Barreto" })).not.toBeInTheDocument();
  });

  it("«Reintentar» trae a los quitados, el aviso se va y la ficha de uno se abre", async () => {
    const releer = vi.fn(async () => ({ ok: true as const, quitados: [AGUSTIN] }));
    const { usuario } = mostrar(noLeidos(), acciones(releer));
    await usuario.click(screen.getByRole("button", { name: "Dados de baja" }));

    await usuario.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("button", { name: "Agustín Barreto" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(releer).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["sin-conexion", "Necesitás conexión para leer a quienes se quitó de la campaña."],
    ["sesion-vencida", "Tu sesión venció. Volvé a entrar para seguir."],
    ["error", "No pudimos leer a quienes se quitó de la campaña. Probá de nuevo más tarde."],
  ] as const)("si vuelve a fallar (%s) lo dice y «Reintentar» queda libre: nada se traba", async (causa, texto) => {
    const releer = vi.fn(async () => ({ ok: false as const, causa }));
    const { usuario } = mostrar(noLeidos(), acciones(releer));
    await usuario.click(screen.getByRole("button", { name: "Dados de baja" }));

    await usuario.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText(texto)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeEnabled();
  });

  it("una excepción de la acción también es «sin conexión», no una pantalla en blanco", async () => {
    const releer = vi.fn(async () => {
      throw new Error("red");
    });
    const { usuario } = mostrar(noLeidos(), acciones(releer));
    await usuario.click(screen.getByRole("button", { name: "Dados de baja" }));

    await usuario.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText("Necesitás conexión para leer a quienes se quitó de la campaña.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeEnabled();
  });

  it("doble toque en «Reintentar»: se pide una sola vez y el botón queda apagado mientras lee", async () => {
    let terminar: (r: { ok: true; quitados: ColportorDeEquipo[] }) => void = () => {};
    const releer = vi.fn(() => new Promise<{ ok: true; quitados: ColportorDeEquipo[] }>((resolver) => (terminar = resolver)));
    const { usuario } = mostrar(noLeidos(), acciones(releer));
    await usuario.click(screen.getByRole("button", { name: "Dados de baja" }));

    await usuario.dblClick(screen.getByRole("button", { name: "Reintentar" }));

    expect(releer).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Leyendo…" })).toBeDisabled();
    terminar({ ok: true, quitados: [AGUSTIN] });
    expect(await screen.findByRole("button", { name: "Agustín Barreto" })).toBeInTheDocument();
  });

  it("sin la acción para releer, el aviso queda sin botón (no promete lo que no puede)", async () => {
    const { usuario } = mostrar(noLeidos());

    await usuario.click(screen.getByRole("button", { name: "Dados de baja" }));

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });
});
