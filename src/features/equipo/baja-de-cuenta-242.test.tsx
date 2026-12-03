import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { DatosAnadirColportor } from "@/datos/equipo/contrato";
import type { CiudadDeCampania, ZonaDeCiudad } from "@/datos/equipo/zonas";
import { DATOS_ANADIR_COLPORTOR_SIMULADO } from "@/datos/equipo/simulado";
import { AnadirColportor } from "@/features/equipo/AnadirColportor";
import { PanelDetalleZona } from "@/features/equipo/zonas/PanelDetalleZona";
import { PanelListaZonas } from "@/features/equipo/zonas/PanelListaZonas";

/** #242 (decisión del orquestador, §2): el mismo aviso de la cuenta dada de baja en Zonas y en «Añadir colportor». */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const zona: ZonaDeCiudad = {
  id: "z1",
  nombre: "Centro",
  tipoForma: "RADIAL",
  color: "#1F6E3A",
  centro: { lon: -56.2, lat: -34.9 },
  radioM: 500,
  poligonoGeojson: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
  colportores: [{ id: "lucia", nombre: "Lucía Fernández", cuentaDadaDeBaja: { origen: "PROPIA", en: "2026-12-02" } }],
  ubicacionesRegistradas: 4,
};

const ciudad: CiudadDeCampania = {
  id: "c1",
  catalogoId: "cat1",
  nombre: "Montevideo",
  centro: { lon: -56.2, lat: -34.9 },
  zoom: 13,
  zonas: [zona],
  colportores: [
    { id: "lucia", nombre: "Lucía Fernández", zonaId: "z1", zonaNombre: "Centro", cuentaDadaDeBaja: { origen: "PROPIA", en: "2026-12-02" } },
    { id: "bruno", nombre: "Bruno Techera", zonaId: null, zonaNombre: null, cuentaDadaDeBaja: { origen: "ADMIN", en: "2026-11-25" } },
    { id: "diego", nombre: "Diego Rocha", zonaId: null, zonaNombre: null },
  ],
};

const AVISO_LUCIA = "Lucía Fernández eliminó su cuenta el 02/12";
const AVISO_BRUNO = "La administración dio de baja la cuenta de Bruno Techera el 25/11";

describe("#242 · Zonas", () => {
  it("«Sin zona» marca a quien dio de baja su cuenta, y sigue ofreciendo «Asignar»", () => {
    render(
      <PanelListaZonas
        ciudad={ciudad}
        zonas={[zona]}
        zonaElegidaId={null}
        asignandoA={null}
        bloqueado={false}
        onNuevaZona={vi.fn()}
        onElegirZona={vi.fn()}
        onAsignar={vi.fn()}
        onCancelarAsignacion={vi.fn()}
      />,
    );

    const sinZona = screen.getByRole("region", { name: "Sin zona en Montevideo" });
    expect(within(sinZona).getByText(AVISO_BRUNO)).toBeInTheDocument();
    expect(within(sinZona).getAllByText(/cuenta/)).toHaveLength(1);
    expect(within(sinZona).getByRole("button", { name: "Asignar zona a Bruno Techera" })).toBeEnabled();
  });

  it("el detalle de la zona marca a quien la trabaja y también en el desplegable de a quién asignar", () => {
    render(
      <PanelDetalleZona
        ciudad={ciudad}
        zona={zona}
        colportorInicialId={null}
        ocupado={false}
        bloqueado={false}
        error={null}
        onCerrar={vi.fn()}
        onEditarForma={vi.fn()}
        onAsignar={vi.fn()}
        onQuitar={vi.fn()}
      />,
    );

    expect(screen.getAllByText(AVISO_LUCIA)).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Quitar a Lucía Fernández de Centro" })).toBeEnabled();
  });
});

describe("#242 · Añadir colportor", () => {
  it("«Ya en tu equipo» dice que Lucía eliminó su cuenta, y quien la tiene viva no lleva aviso", () => {
    const datos: DatosAnadirColportor = {
      ...DATOS_ANADIR_COLPORTOR_SIMULADO,
      equipoActual: [
        { id: "lucia", nombre: "Lucía Fernández", zonaNombre: "Centro", cuentaDadaDeBaja: { origen: "PROPIA", en: "2026-12-02" } },
        { id: "bruno", nombre: "Bruno Techera", zonaNombre: null, cuentaDadaDeBaja: { origen: "ADMIN", en: "2026-11-25" } },
        { id: "diego", nombre: "Diego Rocha", zonaNombre: "Centro" },
      ],
    };

    render(<AnadirColportor datos={datos} inscribir={vi.fn(async () => ({ ok: true as const }))} buscar={vi.fn(async () => ({ ok: true as const, candidatos: [], hayMas: false }))} />);

    const equipo = screen.getByRole("region", { name: "Ya en tu equipo" });
    expect(within(equipo).getByText(AVISO_LUCIA)).toBeInTheDocument();
    expect(within(equipo).getByText(AVISO_BRUNO)).toBeInTheDocument();
    expect(equipo.querySelectorAll("[data-aviso-de-baja]")).toHaveLength(2);
    expect(within(equipo).getByText("3")).toBeInTheDocument();
  });
});
