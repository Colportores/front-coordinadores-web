import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DatosEquipoPorCiudad } from "@/datos/equipo/contrato";
import type { AccionesFicha, FichaDelColportor as Ficha, ResultadoFicha } from "@/datos/equipo/ficha/contrato";
import { crearFuenteFichaSimulada } from "@/datos/equipo/ficha/simulado";
import { colportor, datosDePrueba } from "@/features/equipo/vista-33/datos-de-prueba";
import { EquipoVista } from "@/features/equipo/vista-33/EquipoVista";
import { fijarFlags } from "@/test/flags";

import { FichaDelColportor } from "./FichaDelColportor";

/**
 * QA #82 · vista 33 · F (ficha del colportor). Lo que sigue complementa a `FichaDelColportor.test.tsx`: lo medido en Chromium
 * (tabla recortada, foco al `<body>` tras «Reintentar», error sin anunciar) y los casos límite de acciones superpuestas.
 * Los tests con `skip` documentan un hallazgo: el implementador saca la marca cuando lo arregla.
 */
vi.mock("@/features/equipo/zonas/MapaZonas", () => ({ MapaZonas: () => <div data-testid="mapa" /> }));

const fuente = crearFuenteFichaSimulada(() => new Date("2026-10-20T14:20:00.000Z"));
const LUCIA = { id: "c-lucia", nombre: "Lucía Fernández" };

const fichaDe = async (nombre: string, id = "c-1"): Promise<Ficha> => {
  const ficha = await fuente.obtenerFicha({ id, nombre });
  if (!ficha) throw new Error("la simulada siempre tiene ficha");
  return ficha;
};

const acciones = (respuestas: Array<ResultadoFicha | Error>) => {
  const obtenerFicha = vi.fn<AccionesFicha["obtenerFicha"]>(async () => {
    const siguiente = respuestas.length > 1 ? respuestas.shift()! : respuestas[0];
    if (siguiente instanceof Error) throw siguiente;
    return siguiente;
  });
  return { obtenerFicha };
};

function abrir(a: AccionesFicha, origen: "equipo" | "inicio" = "equipo") {
  const alVolver = vi.fn();
  const r = render(
    <FichaDelColportor colportor={LUCIA} origen={origen} textoVolver={origen === "equipo" ? "‹ Volver a Equipo" : "‹ Volver a Inicio"} acciones={a} alVolver={alVolver} />,
  );
  return { alVolver, ...r };
}

beforeEach(() => fijarFlags({ modoDev: true }));
afterEach(() => vi.restoreAllMocks());

describe("QA #82 · tamaños: «Últimas jornadas» / «Por semana» en el ancho del panel", () => {
  /**
   * El panel es solo escritorio (shell con `min-w-[1280px]`). La ficha reparte su ancho en `minmax(0,600px)` para el mapa y el
   * resto para la tabla: con la lista de ciudades abierta (320 px) y 2 × 22 px de relleno, a 1280 px la tabla tiene
   * 1280 − 320 − 44 − 600 − 14 (hueco) = 302 px; a 1440 px (el canvas), 462 px. Medido en Chromium, lo que pide el contenido
   * (`table-layout: auto`, encabezados «PRESENT.» y «$U 21.400» incluidos) es 565 px en «Últimas jornadas» y 512 px en «Por semana».
   */
  const PIDE_EL_CONTENIDO: Record<string, number> = { "Últimas jornadas": 565, "Por semana": 512 };

  it.skip.each([
    ["Esta semana", "Últimas jornadas"],
    ["Campaña", "Por semana"],
  ])(
    "QA #82: a 1280 px la tabla de «%s» recorta «MONTO» y pisa «HORAS» con «CASAS» (302 px para 565 px de contenido; a 1440 px, «$U 4.6…»)",
    async (periodo, titulo) => {
      const usuario = userEvent.setup();
      abrir(acciones([{ ok: true, ficha: await fichaDe("Lucía Fernández") }]));
      await screen.findByRole("button", { name: "Esta semana" });
      await usuario.click(screen.getByRole("button", { name: periodo }));

      const seccion = screen.getByRole("heading", { name: titulo }).closest("section")!;
      const tabla = seccion.querySelector("table")!;
      const grilla = seccion.parentElement!;
      const columnaDelMapa = Number(/minmax\(0,(\d+)px\)/.exec(grilla.className)?.[1] ?? 0);
      const ancho = 1280 - 320 - 44 - columnaDelMapa - 14;
      // Si la tabla se desplaza dentro de su recuadro con un mínimo propio, el contenido no se recorta.
      const minimoPropio = Number(/min-w-\[(\d+)px\]/.exec(tabla.className)?.[1] ?? 0);

      expect(Math.max(ancho, minimoPropio), `la tabla dispone de ${ancho} px y su contenido pide ${PIDE_EL_CONTENIDO[titulo]}`).toBeGreaterThanOrEqual(
        PIDE_EL_CONTENIDO[titulo],
      );
    },
  );
});

describe("QA #82 · «Reintentar» y el error de la ficha, con teclado y lector de pantalla", () => {
  it("«Reintentar» con Enter vuelve a pedir la ficha y la muestra", async () => {
    const a = acciones([{ ok: false, causa: "sin-conexion" }, { ok: true, ficha: await fichaDe("Lucía Fernández") }]);
    abrir(a);
    const usuario = userEvent.setup();
    const boton = await screen.findByRole("button", { name: "Reintentar" });
    boton.focus();
    await usuario.keyboard("{Enter}");

    expect(await screen.findByRole("button", { name: "Esta semana" })).toBeInTheDocument();
    expect(a.obtenerFicha).toHaveBeenCalledTimes(2);
  });

  it.skip("QA #82: tras «Reintentar» el foco no se pierde en el <body>: queda en la ficha (título o contenido nuevo)", async () => {
    // En Chromium: Reintentar (Enter o clic) desmonta el botón y `document.activeElement` pasa a <body>; quien navega con teclado vuelve
    // a empezar desde la barra de arriba. Lo mismo si el reintento vuelve a fallar.
    const a = acciones([{ ok: false, causa: "sin-conexion" }, { ok: true, ficha: await fichaDe("Lucía Fernández") }]);
    const { container } = abrir(a);
    const usuario = userEvent.setup();
    await usuario.click(await screen.findByRole("button", { name: "Reintentar" }));
    await screen.findByRole("button", { name: "Esta semana" });

    expect(document.activeElement).not.toBe(document.body);
    expect(container.contains(document.activeElement)).toBe(true);
  });

  it.skip("QA #82: si «Reintentar» vuelve a fallar, el foco queda en la ficha (en el aviso o en «Reintentar»), no en el <body>", async () => {
    const a = acciones([{ ok: false, causa: "sin-conexion" }]);
    const { container } = abrir(a);
    const usuario = userEvent.setup();
    await usuario.click(await screen.findByRole("button", { name: "Reintentar" }));
    await screen.findByRole("button", { name: "Reintentar" });

    expect(container.contains(document.activeElement)).toBe(true);
  });

  it.skip("QA #82: el error al cargar se anuncia (role=alert, como el de Inicio): el foco va al título con el nombre y el mensaje no se lee solo", async () => {
    abrir(acciones([{ ok: false, causa: "error" }]));
    const aviso = await screen.findByRole("alert");

    expect(aviso).toHaveTextContent("No pudimos traer la ficha de Lucía");
    expect(within(aviso).getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("un error con rechazo de la base muestra solo el texto del rechazo y ningún dato de otra persona", async () => {
    abrir(acciones([{ ok: false, causa: "rechazo", mensaje: "La campaña elegida ya no está activa. Elegí otra en el selector de arriba." }]));

    expect(await screen.findByText("La campaña elegida ya no está activa. Elegí otra en el selector de arriba.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });
});

describe("QA #82 · privacidad", () => {
  it("abrir, fallar, reintentar y perder la conexión no escribe nombres ni casas en la consola", async () => {
    const espias = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    const a = acciones([new Error("fetch failed"), { ok: true, ficha: await fichaDe("Lucía Fernández") }]);
    abrir(a);
    const usuario = userEvent.setup();
    await usuario.click(await screen.findByRole("button", { name: "Reintentar" }));
    await screen.findByRole("button", { name: "Esta semana" });

    const llamadas = espias.flatMap((e) => e.mock.calls).map((c) => c.map(String).join(" "));
    expect(llamadas.filter((l) => /Luc[ií]a|Fern[aá]ndez|Rivera/.test(l))).toEqual([]);
  });

  it("la ficha no trae campos de cliente: ni nombre ni teléfono en las casas del mapa", async () => {
    const ficha = await fichaDe("Lucía Fernández");
    const claves = new Set((ficha.mapa?.casas ?? []).flatMap((c) => Object.keys(c)));

    expect([...claves].filter((k) => /tel[eé]fono|cliente|celular|whatsapp|email|correo/i.test(k))).toEqual([]);
  });
});

describe("QA #82 · Equipo: acciones superpuestas y filtro «Dados de baja»", () => {
  function datos(): DatosEquipoPorCiudad {
    const base = datosDePrueba({ sePuedeQuitar: true });
    return {
      ...base,
      colportores: [
        ...base.colportores,
        colportor({ id: "lorena", nombre: "Lorena Acuña", ciudadId: "art", casasRegistradas: 50, cuentaDadaDeBaja: { origen: "PROPIA", en: "2026-10-14" } }),
      ],
    };
  }

  function acc(obtenerFicha: AccionesFicha["obtenerFicha"]) {
    return {
      jornadasParaAcompanar: vi.fn(async () => ({ ok: true as const, jornadas: [] })),
      registrarAcompanamiento: vi.fn(async () => ({ ok: false as const, mensaje: "no" })),
      elegirCarrera: vi.fn(async () => ({ ok: false as const, mensaje: "no" })),
      asignarTipoDeBeca: vi.fn(async () => ({ ok: false as const, mensaje: "no" })),
      quitarDeCampania: vi.fn(async () => ({ ok: true as const })),
      obtenerFicha,
    };
  }

  it("elegir otra ciudad mientras la ficha carga: la respuesta que llega tarde no vuelve a abrir la ficha ni deja «cargando»", async () => {
    let resolver!: (r: ResultadoFicha) => void;
    const lenta = new Promise<ResultadoFicha>((res) => {
      resolver = res;
    });
    const usuario = userEvent.setup();
    render(<EquipoVista datos={datos()} acciones={acc(() => lenta)} />);
    await usuario.click(screen.getByRole("button", { name: "Emiliano Sosa" }));
    expect(screen.getByRole("status", { name: "Cargando la ficha" })).toBeInTheDocument();

    await usuario.click(screen.getByRole("button", { name: /Artigas/ }));
    await act(async () => resolver({ ok: true, ficha: await fichaDe("Emiliano Sosa", "emiliano") }));

    expect(screen.queryByRole("heading", { level: 2, name: "Emiliano Sosa" })).not.toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Cargando la ficha" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: /Artigas/ })).toBeInTheDocument();
  });

  it("abrir una ficha, volver y abrir otra mientras la primera sigue pidiéndose: se ve la segunda", async () => {
    const pendientes: Array<(r: ResultadoFicha) => void> = [];
    const obtener = vi.fn<AccionesFicha["obtenerFicha"]>(() => new Promise<ResultadoFicha>((res) => pendientes.push(res)));
    const usuario = userEvent.setup();
    render(<EquipoVista datos={datos()} acciones={acc(obtener)} />);
    await usuario.click(screen.getByRole("button", { name: "Emiliano Sosa" }));
    await usuario.click(screen.getByRole("button", { name: "‹ Volver a Equipo" }));
    await usuario.click(screen.getByRole("button", { name: "Sofía Cabral" }));
    await act(async () => {
      pendientes[1]({ ok: true, ficha: await fichaDe("Sofía Cabral", "sofia") });
      pendientes[0]({ ok: true, ficha: await fichaDe("Emiliano Sosa", "emiliano") });
    });

    expect(await screen.findByRole("heading", { level: 2, name: "Sofía Cabral" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: "Emiliano Sosa" })).not.toBeInTheDocument();
  });

  it.skip("QA #82 (menor): con «Dados de baja» y una ciudad sin bajas, el aviso no dice que nadie se dio de baja «en esta campaña» si otra ciudad sí tiene", async () => {
    const usuario = userEvent.setup();
    render(<EquipoVista datos={datos()} acciones={acc(async () => ({ ok: true, ficha: null }))} />);
    await usuario.click(screen.getByRole("button", { name: "Dados de baja" }));
    await usuario.click(screen.getByRole("button", { name: /^Rivera/ }));

    expect(screen.queryByText("Nadie dio de baja su cuenta en esta campaña.")).not.toBeInTheDocument();
  });
});
