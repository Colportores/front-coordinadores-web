import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";

import type { DatosEquipoPorCiudad } from "@/datos/equipo/contrato";

import type { AccionesEquipo } from "./acciones";
import { colportor, datosDePrueba } from "./datos-de-prueba";
import { EquipoVista } from "./EquipoVista";

/**
 * #242 (HU-AUTH-013, decisión de Cristian del 03/12, «Baja e insc.», y del orquestador): la persona inscripta que dio de baja
 * su cuenta sigue en Equipo con el aviso explícito «<nombre> eliminó su cuenta» (o, si la dio la administración, «La
 * administración dio de baja la cuenta de <nombre>»), con la fecha. Su zona, sus casas y su historial se siguen viendo y
 * «Quitar de la campaña» sigue disponible. El canvas no lo dibuja: hueco chico armado con los patrones de Equipo.
 */

const AVISO_PROPIO = "Lucía Fernández eliminó su cuenta el 02/12";
const AVISO_ADMIN = "La administración dio de baja la cuenta de Bruno Techera el 25/11";

function datos(cambios: Partial<DatosEquipoPorCiudad> = {}): DatosEquipoPorCiudad {
  const base = datosDePrueba({ sePuedeQuitar: true, ...cambios });
  return {
    ...base,
    colportores: [
      ...base.colportores,
      colportor({
        id: "lucia",
        nombre: "Lucía Fernández",
        zonaActual: { id: "z-centro", nombre: "Centro", desde: "2026-09-10", desdeInicial: false },
        casasRegistradas: 215,
        cuentaDadaDeBaja: { origen: "PROPIA", en: "2026-12-02" },
        acompanamientos: [{ jornadaId: "j-l1", dia: "2026-10-05", horas: 5, acompanante: "Mariana Pérez", acompananteEsVos: true, origen: "COORDINADOR", nota: null }],
      }),
      colportor({
        id: "bruno",
        nombre: "Bruno Techera",
        zonaActual: null,
        casasRegistradas: 40,
        cuentaDadaDeBaja: { origen: "ADMIN", en: "2026-11-25" },
      }),
    ],
  };
}

function acciones(): AccionesEquipo {
  return {
    jornadasParaAcompanar: vi.fn(async () => ({ ok: true as const, jornadas: [] })),
    registrarAcompanamiento: vi.fn(async () => ({ ok: false as const, mensaje: "no" })),
    elegirCarrera: vi.fn(async () => ({ ok: false as const, mensaje: "no" })),
    asignarTipoDeBeca: vi.fn(async () => ({ ok: false as const, mensaje: "no" })),
    quitarDeCampania: vi.fn(async () => ({ ok: true as const })),
  };
}

function mostrar(d: DatosEquipoPorCiudad = datos()) {
  const a = acciones();
  const vista = render(<EquipoVista datos={d} acciones={a} />);
  return { ...vista, acciones: a, usuario: userEvent.setup() };
}

const filaDe = (nombre: RegExp | string) => screen.getByRole("row", { name: nombre });

describe("#242 · Equipo · pestaña Zonas", () => {
  it("la persona que eliminó su cuenta dice «<nombre> eliminó su cuenta» con la fecha, y la que dio de baja la administración, quién la dio", () => {
    mostrar();

    expect(within(filaDe(/^Lucía Fernández/)).getByText(AVISO_PROPIO)).toBeInTheDocument();
    expect(within(filaDe(/^Bruno Techera/)).getByText(AVISO_ADMIN)).toBeInTheDocument();
    // A la administración no se le atribuye lo que pidió la persona, ni al revés.
    expect(screen.queryByText(/Bruno Techera eliminó su cuenta/)).not.toBeInTheDocument();
    expect(screen.queryByText(/La administración dio de baja la cuenta de Lucía/)).not.toBeInTheDocument();
  });

  it("su zona, sus casas y su zona anterior se siguen viendo", () => {
    mostrar();

    const lucia = filaDe(/^Lucía Fernández/);
    expect(within(lucia).getByText("Centro")).toBeInTheDocument();
    expect(within(lucia).getByText("215")).toBeInTheDocument();
    // Sin zona: sigue la fila con «Asignar zona», como cualquiera.
    expect(within(filaDe(/^Bruno Techera/)).getByText("Sin zona")).toBeInTheDocument();
  });

  it("«Quitar de la campaña» sigue disponible para ella y para él, y lleva a la doble confirmación", async () => {
    const { usuario, acciones: a } = mostrar();

    await usuario.click(screen.getByRole("button", { name: "Quitar de la campaña a Lucía Fernández" }));
    expect(screen.getByRole("alertdialog")).toHaveAccessibleName("Quitar a Lucía Fernández de la campaña");
    await usuario.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Seguir" }));
    await usuario.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Sí, quitar de la campaña" }));

    expect(a.quitarDeCampania).toHaveBeenCalledExactlyOnceWith("lucia");
    expect(screen.queryByRole("rowheader", { name: /Lucía Fernández/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitar de la campaña a Bruno Techera" })).toBeInTheDocument();
  });

  it("nadie más lleva el aviso: una cuenta viva no tiene ninguno", () => {
    mostrar();

    expect(document.querySelectorAll("[data-aviso-de-baja]")).toHaveLength(2);
    expect(within(filaDe(/^Emiliano Sosa/)).queryByText(/cuenta/)).not.toBeInTheDocument();
  });

  it("con el texto del nombre muy largo el aviso se parte en renglones y no se sale de la fila", () => {
    const largo = "María de los Ángeles Fernández de la Peña y Echeverría";
    const base = datos();
    mostrar({
      ...base,
      colportores: base.colportores.map((c) => (c.id === "lucia" ? { ...c, nombre: largo } : c)),
    });

    const aviso = screen.getByText(`${largo} eliminó su cuenta el 02/12`);
    expect(aviso).toHaveClass("wrap-anywhere");
    expect(aviso.closest("th")).not.toBeNull();
  });

  it("es texto legible por un lector de pantalla (no solo color) y la tabla no tiene violaciones de accesibilidad", async () => {
    const { container } = mostrar();

    expect(filaDe(/^Lucía Fernández/)).toHaveTextContent(AVISO_PROPIO);
    const resultado = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(resultado.violations).toEqual([]);
  });
});

describe("#242 · Equipo · pestaña Acompañamientos y su historial", () => {
  it("la fila lleva el aviso y el historial (el detalle) lo repite arriba, con sus acompañamientos a la vista", async () => {
    const { usuario } = mostrar();
    await usuario.click(screen.getByRole("button", { name: "Acompañamientos" }));

    expect(within(filaDe(/^Lucía Fernández/)).getByText(AVISO_PROPIO)).toBeInTheDocument();

    await usuario.click(screen.getByRole("button", { name: "Ver historial de Lucía Fernández" }));
    const historial = screen.getByRole("region", { name: "Historial de acompañamientos de Lucía Fernández" });
    expect(within(historial).getByText(AVISO_PROPIO)).toBeInTheDocument();
    expect(within(historial).getByText("Mariana Pérez (vos)")).toBeInTheDocument();
  });

  it("quien no tiene acompañamientos también lo lleva en su historial, junto al «todavía no se lo acompañó»", async () => {
    const { usuario } = mostrar();
    await usuario.click(screen.getByRole("button", { name: "Acompañamientos" }));

    await usuario.click(screen.getByRole("button", { name: "Ver historial de Bruno Techera" }));

    const historial = screen.getByRole("region", { name: "Historial de acompañamientos de Bruno Techera" });
    expect(within(historial).getByText(AVISO_ADMIN)).toBeInTheDocument();
    expect(within(historial).getByText("Todavía no se lo acompañó en esta campaña.")).toBeInTheDocument();
  });
});

describe("#242 · Equipo · pestaña Becas", () => {
  it("la fila de la persona con la cuenta dada de baja lleva el mismo aviso", async () => {
    const { usuario } = mostrar();
    await usuario.click(screen.getByRole("button", { name: "Becas" }));

    expect(within(filaDe(/^Lucía Fernández/)).getByText(AVISO_PROPIO)).toBeInTheDocument();
  });
});

describe("#242 · Equipo · conteo y filtros", () => {
  it("la persona con la cuenta dada de baja cuenta en la ciudad: sigue inscripta", () => {
    mostrar();

    const lista = screen.getByRole("navigation", { name: "Ciudades" });
    expect(within(lista).getByRole("button", { name: /^Todas las ciudades/ })).toHaveAccessibleName("Todas las ciudades, 6 colportores y 1 sin zona");
  });
});
