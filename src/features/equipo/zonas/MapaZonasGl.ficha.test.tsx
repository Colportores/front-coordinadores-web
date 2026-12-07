import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { CasaDeCiudad } from "@/datos/equipo/zonas";
import { DATOS_ZONAS_SIMULADO } from "@/datos/equipo/zonas/simulado";
import { MapaZonasGl } from "@/features/equipo/zonas/MapaZonasGl";

/** La tarjeta de la casa en la ficha del colportor (vista 33 · F · 01): dirección, estado y tipo, última visita. MapLibre necesita WebGL: un doble. */
vi.mock("maplibre-gl", () => ({ setWorkerUrl: vi.fn(), addProtocol: vi.fn(), removeProtocol: vi.fn() }));
vi.mock("maplibre-gl/dist/maplibre-gl.css", () => ({}));
vi.mock("react-map-gl/maplibre", () => ({
  default: (props: { children: ReactNode }) => <div data-testid="mapa-gl">{props.children}</div>,
  NavigationControl: () => null,
  AttributionControl: () => null,
  Source: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Layer: () => null,
  Marker: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

const CIUDAD = DATOS_ZONAS_SIMULADO.ciudades[0];
const ZONAS = CIUDAD.zonas;

const casa = (sobre: Partial<CasaDeCiudad> = {}): CasaDeCiudad => ({
  id: "c1",
  lon: -56.26,
  lat: -34.87,
  tipo: "CASA",
  estado: "VENTA_COMPLETA",
  zonaIds: [ZONAS[0].id],
  ultimoCambio: "2026-10-18T10:00:00.000Z",
  ultimaVisita: "2026-10-19T15:20:00.000Z",
  direccion: "Grecia 3307",
  registradaPor: "Lucía Fernández",
  ...sobre,
});

function montar(c: CasaDeCiudad, tarjeta?: "zonas" | "ficha") {
  render(
    <MapaZonasGl
      ciudad={CIUDAD}
      zonas={ZONAS}
      zonaElegidaId={null}
      dibujo={null}
      casas={{ casas: [c], elegidaId: c.id, onElegir: vi.fn(), onAgrupadas: vi.fn(), tarjeta }}
      onZonaClick={vi.fn()}
      onMapaClick={vi.fn()}
      onMapaMove={vi.fn()}
      onRadio={vi.fn()}
    />,
  );
  return screen.getByRole("group", { name: "Casa elegida" });
}

describe("la tarjeta de la casa en la ficha del colportor", () => {
  it("dice la dirección, el estado con el tipo y la última visita, sin zona ni quién la registró", () => {
    const tarjeta = montar(casa(), "ficha");

    expect(tarjeta).toHaveTextContent("Grecia 3307");
    expect(tarjeta).toHaveTextContent("Venta completa · casa");
    expect(tarjeta).toHaveTextContent("Última visita: lun 19/10");
    expect(tarjeta).not.toHaveTextContent(/Zona|Registrada por|Último cambio|Dirección:/);
  });

  it("sin dirección lo dice, y sin fecha no escribe la línea de la última visita", () => {
    const tarjeta = montar(casa({ direccion: null, ultimoCambio: null, ultimaVisita: null, estado: "SIN_VISITA" }), "ficha");

    expect(tarjeta).toHaveTextContent("Sin dirección registrada");
    expect(tarjeta).toHaveTextContent("Sin visita · casa");
    expect(tarjeta).not.toHaveTextContent(/Última visita/);
  });

  it("con un último cambio de estado pero sin una última visita (una base anterior a la 0224) no se inventa la fecha", () => {
    const tarjeta = montar(casa({ ultimaVisita: null }), "ficha");

    expect(tarjeta).not.toHaveTextContent(/Última visita/);
    expect(tarjeta).not.toHaveTextContent(/18\/10/);
  });

  it("la tarjeta de la vista 24 no cambia", () => {
    const tarjeta = montar(casa());

    expect(tarjeta).toHaveTextContent("Dirección: Grecia 3307");
    expect(tarjeta).toHaveTextContent("Registrada por Lucía Fernández");
    expect(tarjeta).not.toHaveTextContent(/Última visita/);
  });
});
