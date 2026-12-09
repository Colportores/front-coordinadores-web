import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DatosZonas } from "@/datos/equipo/zonas";
import { crearFuenteZonasRpc } from "@/datos/equipo/zonas/rpc";
import { ErrorSupabase, type ClienteRpc } from "@/datos/supabase/cliente";
import {
  type AccionesZonas,
  ZonasCampania,
} from "@/features/equipo/zonas/ZonasCampania";
import type { PropsMapaZonas } from "@/features/equipo/zonas/tipos";

/**
 * QA de #40 (PR #265), «Ciudad colp.» (21/10) y la zona de una ciudad quitada (09/12): la vista de verdad con la fuente de
 * verdad (`crearFuenteZonasRpc`) sobre una base falsa con estado. Lo que se ve tras cada acción tiene que ser lo que se
 * ve al recargar. Lo que documenta un hallazgo va con `skip` y el motivo; se saca cuando el implementador lo arregla.
 */

const mapa = vi.hoisted(() => ({ props: null as PropsMapaZonas | null }));
vi.mock("@/features/equipo/zonas/MapaZonas", () => ({
  MapaZonas: (props: PropsMapaZonas) => {
    mapa.props = props;
    return <div data-testid="mapa" />;
  },
}));

const u = (n: number) =>
  `${String(n).padStart(8, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CAMPANIA = u(1);
const MVD = u(10);
const PIEDRAS = u(11);
const SALTO = u(12);
const CAT = { [MVD]: u(20), [PIEDRAS]: u(21), [SALTO]: u(22) } as Record<
  string,
  string
>;
const Z_ARENA = u(30);
const Z_BELVEDERE = u(31);
const Z_CENTRO = u(32);
const Z_SALTO = u(33);
const Z_MUERTA = u(34);

const CIRCULO = {
  type: "Polygon",
  coordinates: [
    [
      [-56.26, -34.87],
      [-56.25, -34.87],
      [-56.25, -34.86],
      [-56.26, -34.87],
    ],
  ],
};

interface Insc {
  id: string;
  nombre: string;
  apellido: string;
  zonaId: string | null;
  suspendido?: boolean;
}
interface ZonaDb {
  id: string;
  ciudadId: string;
  nombre: string;
  viva: boolean;
}
interface CiudadDb {
  id: string;
  nombre: string;
  viva: boolean;
}

/** Una base que contesta como las RPC: ciudades, zonas, inscriptos y las acciones que cambian la zona. */
function baseFalsa(opciones: {
  ciudades?: CiudadDb[];
  zonas?: ZonaDb[];
  insc: Insc[];
  falla?: {
    asignar?: "rechazo" | "red";
    quitar?: "rechazo" | "red";
    demora?: boolean;
  };
}) {
  const ciudades: CiudadDb[] = opciones.ciudades ?? [
    { id: MVD, nombre: "Montevideo", viva: true },
    { id: PIEDRAS, nombre: "Las Piedras", viva: true },
  ];
  const zonas: ZonaDb[] = opciones.zonas ?? [
    { id: Z_ARENA, ciudadId: MVD, nombre: "Paso de la Arena", viva: true },
    { id: Z_BELVEDERE, ciudadId: MVD, nombre: "Belvedere", viva: true },
    { id: Z_CENTRO, ciudadId: PIEDRAS, nombre: "Centro", viva: true },
  ];
  const insc = opciones.insc;
  const falla = opciones.falla ?? {};
  const llamadas: { nombre: string; args: Record<string, unknown> }[] = [];
  let liberar: () => void = () => undefined;
  const espera = () =>
    falla.demora ? new Promise<void>((r) => (liberar = r)) : Promise.resolve();
  const zonaDe = (id: string | null) =>
    zonas.find((z) => z.id === id && z.viva) ?? null;

  const llamarRpc = vi.fn(
    async (nombre: string, args: Record<string, unknown>) => {
      llamadas.push({ nombre, args });
      switch (nombre) {
        case "campanias_del_coordinador":
          return [{ id: CAMPANIA, nombre: "Verano 2026" }];
        case "ciudades_de_campania":
          return ciudades
            .filter((c) => c.viva)
            .map((c) => ({
              campania_ciudad_id: c.id,
              ciudad_id: CAT[c.id],
              nombre: c.nombre,
              lat_centro: -34.87,
              lon_centro: -56.26,
              zoom_inicial: 13,
            }));
        case "colportores_de_campania":
          return insc.map((i) => ({
            usuario_id: i.id,
            nombre: i.nombre,
            apellido: i.apellido,
            email: `${i.nombre.toLowerCase()}@ejemplo.uy`,
            zona_id: i.zonaId,
            zona_nombre:
              zonaDe(i.zonaId)?.nombre ?? (i.zonaId ? "ciudad quitada" : null),
            suspendido: i.suspendido === true,
          }));
        case "zonas_de_ciudad":
          return zonas
            .filter((z) => z.ciudadId === args.p_campania_ciudad_id && z.viva)
            .map((z) => ({
              zona_id: z.id,
              nombre: z.nombre,
              tipo_forma: "RADIAL",
              color: "#13407A",
              centro_lat: -34.85,
              centro_lon: -56.24,
              radio_m: 600,
              poligono_geojson: CIRCULO,
              esquinas: null,
              colportores: insc
                .filter((i) => i.zonaId === z.id)
                .map((i) => ({
                  usuario_id: i.id,
                  nombre: i.nombre,
                  apellido: i.apellido,
                  suspendido: i.suspendido === true,
                })),
              ubicaciones_registradas: 3,
            }));
        case "asignar_zona": {
          await espera();
          if (falla.asignar === "red") throw new TypeError("Failed to fetch");
          if (falla.asignar === "rechazo")
            throw new ErrorSupabase(
              "La ciudad no está en esta campaña.",
              400,
              "CZ012",
            );
          const i = insc.find((x) => x.id === args.p_usuario_id);
          if (i) i.zonaId = args.p_zona_id as string;
          return { ok: true };
        }
        case "quitar_zona": {
          await espera();
          if (falla.quitar === "red") throw new TypeError("Failed to fetch");
          const i = insc.find((x) => x.id === args.p_usuario_id);
          if (i) i.zonaId = null;
          return { ok: true };
        }
        case "baja_zona": {
          const z = zonas.find((x) => x.id === args.p_zona_id);
          if (z) z.viva = false;
          const afectados = insc.filter((i) => i.zonaId === args.p_zona_id);
          afectados.forEach((i) => (i.zonaId = null));
          return { dada_de_baja: true, colportores_sin_zona: afectados.length };
        }
        case "ciudades_del_catalogo":
          return [
            { ciudad_id: CAT[SALTO], nombre: "Salto", departamento: "Salto" },
          ];
        case "agregar_ciudad_a_campania": {
          const c = ciudades.find((x) => CAT[x.id] === args.p_ciudad_id);
          if (c) c.viva = true;
          return { id: c?.id };
        }
        default:
          throw new Error(`Sin respuesta preparada para ${nombre}`);
      }
    },
  );
  return {
    cliente: { llamarRpc } as unknown as ClienteRpc,
    llamadas,
    liberar: () => liberar(),
    ciudades,
    zonas,
    insc,
  };
}

function accionesDe(
  fuente: ReturnType<typeof crearFuenteZonasRpc>,
): AccionesZonas {
  return {
    esquinaMasCercana: (c, p) => fuente.esquinaMasCercana(c, p),
    tramoPorCalles: (c, a, b) => fuente.tramoPorCalles(c, a, b),
    vistaPreviaZona: (e) => fuente.vistaPreviaZona(e),
    guardarZona: (e) => fuente.guardarZona(e),
    asignarZona: (usuario, zona) => fuente.asignarZona(CAMPANIA, usuario, zona),
    quitarZona: (usuario) => fuente.quitarZona(CAMPANIA, usuario),
    eliminarZona: (zona) => fuente.eliminarZona(CAMPANIA, zona),
    buscarCiudades: (t) => fuente.buscarCiudades(CAMPANIA, t),
    agregarCiudad: (c) => fuente.agregarCiudad(CAMPANIA, c),
    casasDeLaCiudad: vi.fn(async () => []),
  };
}

const INSC_BASE = (): Insc[] => [
  { id: u(41), nombre: "Ana", apellido: "Martínez", zonaId: null },
  { id: u(42), nombre: "Diego", apellido: "Rocha", zonaId: Z_ARENA },
  { id: u(43), nombre: "Laura", apellido: "Suárez", zonaId: Z_CENTRO },
  { id: u(44), nombre: "Pablo", apellido: "Ferreira", zonaId: null },
  {
    id: u(45),
    nombre: "Sergio",
    apellido: "Píriz",
    zonaId: null,
    suspendido: true,
  },
];
const ANA = u(41);

async function montar(opciones: Parameters<typeof baseFalsa>[0]) {
  const base = baseFalsa(opciones);
  const fuente = crearFuenteZonasRpc(base.cliente);
  const datos = (await fuente.obtenerZonas()) as DatosZonas;
  const vista = render(
    <ZonasCampania datos={datos} acciones={accionesDe(fuente)} />,
  );
  return { ...base, fuente, vista };
}

const sinZona = (ciudad: string) =>
  screen.getByRole("region", { name: `Sin zona en ${ciudad}` });
const nombresSinZona = (ciudad: string) =>
  within(sinZona(ciudad))
    .queryAllByText(
      /^(Ana Martínez|Diego Rocha|Laura Suárez|Pablo Ferreira|Sergio Píriz)$/,
    )
    .map((e) => e.textContent);
const irA = (ciudad: RegExp) =>
  userEvent.click(screen.getByRole("button", { name: ciudad }));

async function asignar(zona: string, persona: string) {
  await userEvent.click(
    screen.getByRole("button", { name: `Ver la zona ${zona}` }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: /ASIGNAR COLPORTOR/ }),
  );
  await userEvent.click(
    screen.getByRole("option", { name: new RegExp(persona) }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: `Asignar a ${zona}` }),
  );
}

afterEach(() => {
  mapa.props = null;
});

describe("QA #40 · «Ciudad colp.» en la vista 24 con la fuente de las RPC", () => {
  it("al cargar: cada ciudad lista a los sin zona y a los de sus zonas, y Diego (Montevideo) no figura en Las Piedras", async () => {
    await montar({ insc: INSC_BASE() });
    expect(nombresSinZona("Montevideo")).toEqual([
      "Ana Martínez",
      "Pablo Ferreira",
      "Sergio Píriz",
    ]);
    await irA(/Las Piedras/);
    expect(nombresSinZona("Las Piedras")).toEqual([
      "Ana Martínez",
      "Pablo Ferreira",
      "Sergio Píriz",
    ]);
  });

  it("asignar falla con un rechazo de la base: el aviso dice qué pasó, Ana sigue sin zona en las dos ciudades y el botón vuelve a estar habilitado", async () => {
    await montar({ insc: INSC_BASE(), falla: { asignar: "rechazo" } });
    await asignar("Belvedere", "Ana Martínez");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "La ciudad no está en esta campaña.",
    );
    expect(
      screen.getByRole("button", { name: "Asignar a Belvedere" }),
    ).toBeEnabled();
    await userEvent.click(
      screen.getByRole("button", { name: "Cerrar el detalle de la zona" }),
    );
    expect(nombresSinZona("Montevideo")).toContain("Ana Martínez");
    await irA(/Las Piedras/);
    expect(nombresSinZona("Las Piedras")).toContain("Ana Martínez");
  });

  it("asignar con la red caída: «Necesitás conexión para asignar a Ana Martínez…», nada cambia y se puede reintentar", async () => {
    await montar({ insc: INSC_BASE(), falla: { asignar: "red" } });
    await asignar("Belvedere", "Ana Martínez");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Necesitás conexión para asignar a Ana Martínez/,
    );
    expect(
      screen.getByRole("button", { name: "Asignar a Belvedere" }),
    ).toBeEnabled();
    await userEvent.click(
      screen.getByRole("button", { name: "Cerrar el detalle de la zona" }),
    );
    await irA(/Las Piedras/);
    expect(nombresSinZona("Las Piedras")).toContain("Ana Martínez");
  });

  it("quitar con la red caída: Diego conserva su zona, no aparece en Las Piedras y el botón sigue disponible", async () => {
    await montar({ insc: INSC_BASE(), falla: { quitar: "red" } });
    await userEvent.click(
      screen.getByRole("button", { name: "Ver la zona Paso de la Arena" }),
    );
    await userEvent.click(
      screen.getByRole("button", {
        name: "Quitar a Diego Rocha de Paso de la Arena",
      }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Necesitás conexión para quitar a Diego Rocha/,
    );
    expect(
      screen.getByRole("button", {
        name: "Quitar a Diego Rocha de Paso de la Arena",
      }),
    ).toBeEnabled();
    await userEvent.click(
      screen.getByRole("button", { name: "Cerrar el detalle de la zona" }),
    );
    await irA(/Las Piedras/);
    expect(nombresSinZona("Las Piedras")).not.toContain("Diego Rocha");
  });

  it("doble clic en «Asignar a …» mientras el primer envío sigue en curso: una sola llamada a asignar_zona", async () => {
    const { llamadas, liberar } = await montar({
      insc: INSC_BASE(),
      falla: { demora: true },
    });
    await asignar("Belvedere", "Ana Martínez");
    const boton = screen.getByRole("button", {
      name: /Asignar a Belvedere|Asignando/,
    });
    await userEvent.click(boton).catch(() => undefined);
    await userEvent.click(boton).catch(() => undefined);
    await act(async () => liberar());
    await screen.findByText("Ana Martínez quedó en Belvedere.");
    expect(llamadas.filter((l) => l.nombre === "asignar_zona")).toHaveLength(1);
  });

  it("lo que se ve tras asignar, quitar y eliminar es lo mismo que al recargar de la base (Montevideo y Las Piedras)", async () => {
    const { fuente } = await montar({ insc: INSC_BASE() });
    // Ana pasa a Belvedere; Laura (Las Piedras) se queda; Diego se quita de su zona.
    await asignar("Belvedere", "Ana Martínez");
    await screen.findByText("Ana Martínez quedó en Belvedere.");
    await userEvent.click(
      screen.getByRole("button", { name: "Cerrar el detalle de la zona" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Ver la zona Paso de la Arena" }),
    );
    await userEvent.click(
      screen.getByRole("button", {
        name: "Quitar a Diego Rocha de Paso de la Arena",
      }),
    );
    await screen.findByText("Diego Rocha quedó sin zona.");
    await userEvent.click(
      screen.getByRole("button", { name: "Cerrar el detalle de la zona" }),
    );

    const recargado = (await fuente.obtenerZonas()) as DatosZonas;
    for (const c of recargado.ciudades) {
      await irA(new RegExp(c.nombre));
      const esperados = c.colportores
        .filter((p) => p.zonaId === null)
        .map((p) => p.nombre);
      expect(nombresSinZona(c.nombre).slice().sort()).toEqual(
        esperados.slice().sort(),
      );
    }
  });

  it.skip("QA #40: «Quitar» suma al colportor al final de «Sin zona» de las otras ciudades; al recargar el orden es el de la lista de inscriptos", async () => {
    // Menor: tras quitar a Ana de su zona, en Las Piedras figura después de Pablo; al recargar, antes.
    await montar({ insc: INSC_BASE() });
    await asignar("Belvedere", "Ana Martínez");
    await screen.findByText("Ana Martínez quedó en Belvedere.");
    await userEvent.click(
      screen.getByRole("button", {
        name: "Quitar a Ana Martínez de Belvedere",
      }),
    );
    await screen.findByText("Ana Martínez quedó sin zona.");
    await userEvent.click(
      screen.getByRole("button", { name: "Cerrar el detalle de la zona" }),
    );
    await irA(/Las Piedras/);
    expect(nombresSinZona("Las Piedras")).toEqual([
      "Ana Martínez",
      "Pablo Ferreira",
      "Sergio Píriz",
    ]);
  });

  it("tres ciudades: asignar en una saca al colportor de las otras dos; quitarlo lo devuelve a las tres", async () => {
    const insc = INSC_BASE();
    await montar({
      insc,
      ciudades: [
        { id: MVD, nombre: "Montevideo", viva: true },
        { id: PIEDRAS, nombre: "Las Piedras", viva: true },
        { id: SALTO, nombre: "Salto", viva: true },
      ],
      zonas: [
        { id: Z_ARENA, ciudadId: MVD, nombre: "Paso de la Arena", viva: true },
        { id: Z_CENTRO, ciudadId: PIEDRAS, nombre: "Centro", viva: true },
        { id: Z_SALTO, ciudadId: SALTO, nombre: "Costanera", viva: true },
      ],
    });
    await irA(/Salto/);
    await asignar("Costanera", "Pablo Ferreira");
    await screen.findByText("Pablo Ferreira quedó en Costanera.");
    await userEvent.click(
      screen.getByRole("button", { name: "Cerrar el detalle de la zona" }),
    );
    for (const c of [/Montevideo/, /Las Piedras/]) {
      await irA(c);
      expect(screen.queryByText("Pablo Ferreira")).not.toBeInTheDocument();
    }
    await irA(/Salto/);
    await userEvent.click(
      screen.getByRole("button", { name: "Ver la zona Costanera" }),
    );
    await userEvent.click(
      screen.getByRole("button", {
        name: "Quitar a Pablo Ferreira de Costanera",
      }),
    );
    await screen.findByText("Pablo Ferreira quedó sin zona.");
    await userEvent.click(
      screen.getByRole("button", { name: "Cerrar el detalle de la zona" }),
    );
    for (const [r, n] of [
      [/Montevideo/, "Montevideo"],
      [/Las Piedras/, "Las Piedras"],
      [/Salto/, "Salto"],
    ] as const) {
      await irA(r);
      expect(nombresSinZona(n)).toContain("Pablo Ferreira");
    }
  });

  it("«+ Agregar ciudad»: la nueva ciudad lista a los sin zona y no a quien trabaja en otra; Ana asignada ahí sale de las demás", async () => {
    await montar({
      insc: INSC_BASE(),
      ciudades: [
        { id: MVD, nombre: "Montevideo", viva: true },
        { id: PIEDRAS, nombre: "Las Piedras", viva: true },
        { id: SALTO, nombre: "Salto", viva: false },
      ],
      zonas: [
        { id: Z_ARENA, ciudadId: MVD, nombre: "Paso de la Arena", viva: true },
        { id: Z_CENTRO, ciudadId: PIEDRAS, nombre: "Centro", viva: true },
        { id: Z_SALTO, ciudadId: SALTO, nombre: "Costanera", viva: true },
      ],
    });
    await userEvent.click(
      screen.getByRole("button", { name: "+ Agregar ciudad" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: /Agregar Salto/ }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("region", { name: "Sin zona en Salto" }),
      ).toBeInTheDocument(),
    );
    expect(nombresSinZona("Salto")).toEqual([
      "Ana Martínez",
      "Pablo Ferreira",
      "Sergio Píriz",
    ]);
    await asignar("Costanera", "Ana Martínez");
    await screen.findByText("Ana Martínez quedó en Costanera.");
    await userEvent.click(
      screen.getByRole("button", { name: "Cerrar el detalle de la zona" }),
    );
    await irA(/Montevideo/);
    expect(nombresSinZona("Montevideo")).not.toContain("Ana Martínez");
  });

  it("zona de una ciudad quitada: Juan figura sin zona en todas, se le puede asignar y deja de figurar en las otras", async () => {
    const insc = [
      ...INSC_BASE(),
      { id: u(46), nombre: "Juan", apellido: "Pérez", zonaId: Z_MUERTA },
    ];
    await montar({
      insc,
      ciudades: [
        { id: MVD, nombre: "Montevideo", viva: true },
        { id: PIEDRAS, nombre: "Las Piedras", viva: true },
        { id: SALTO, nombre: "Salto", viva: false },
      ],
      zonas: [
        { id: Z_ARENA, ciudadId: MVD, nombre: "Paso de la Arena", viva: true },
        { id: Z_CENTRO, ciudadId: PIEDRAS, nombre: "Centro", viva: true },
        { id: Z_MUERTA, ciudadId: SALTO, nombre: "Costanera", viva: true },
      ],
    });
    expect(
      within(sinZona("Montevideo")).getByText("Juan Pérez"),
    ).toBeInTheDocument();
    await irA(/Las Piedras/);
    expect(
      within(sinZona("Las Piedras")).getByText("Juan Pérez"),
    ).toBeInTheDocument();
    await asignar("Centro", "Juan Pérez");
    await screen.findByText("Juan Pérez quedó en Centro.");
    await userEvent.click(
      screen.getByRole("button", { name: "Cerrar el detalle de la zona" }),
    );
    await irA(/Montevideo/);
    expect(screen.queryByText("Juan Pérez")).not.toBeInTheDocument();
  });

  it.skip("QA #40: si la ciudad quitada vuelve con «+ Agregar ciudad», Juan sigue en «Sin zona» de las otras ciudades aunque ya tiene zona en la que volvió", async () => {
    // Menor (la UI no ofrece quitar ciudades; la base sí puede): la lista de Montevideo no se actualiza al volver la ciudad.
    const insc = [
      { id: u(46), nombre: "Juan", apellido: "Pérez", zonaId: Z_MUERTA },
    ];
    await montar({
      insc,
      ciudades: [
        { id: MVD, nombre: "Montevideo", viva: true },
        { id: SALTO, nombre: "Salto", viva: false },
      ],
      zonas: [
        { id: Z_MUERTA, ciudadId: SALTO, nombre: "Costanera", viva: true },
      ],
    });
    expect(
      within(sinZona("Montevideo")).getByText("Juan Pérez"),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "+ Agregar ciudad" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: /Agregar Salto/ }),
    );
    await screen.findByRole("button", { name: "Ver la zona Costanera" });
    await irA(/Montevideo/);
    expect(
      within(sinZona("Montevideo")).queryByText("Juan Pérez"),
    ).not.toBeInTheDocument();
  });

  it("eliminar la zona de Diego con dos asignados deja a ambos en «Sin zona» de las dos ciudades y la lista coincide con la recarga", async () => {
    const insc = INSC_BASE();
    insc.find((i) => i.id === ANA)!.zonaId = Z_ARENA;
    const { fuente } = await montar({ insc });
    await userEvent.click(
      screen.getByRole("button", { name: "Ver la zona Paso de la Arena" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Editar forma" }));
    await userEvent.click(
      screen.getByRole("button", { name: "Eliminar zona" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Sí, eliminar zona" }),
    );
    await screen.findByText(
      /Zona «Paso de la Arena» eliminada\. 2 colportores quedan sin zona\./,
    );
    for (const c of ["Montevideo", "Las Piedras"]) {
      await irA(new RegExp(c));
      expect(nombresSinZona(c)).toEqual(
        expect.arrayContaining(["Ana Martínez", "Diego Rocha"]),
      );
    }
    const recargado = (await fuente.obtenerZonas()) as DatosZonas;
    for (const c of recargado.ciudades) {
      await irA(new RegExp(c.nombre));
      expect(
        c.colportores
          .filter((p) => p.zonaId === null)
          .map((p) => p.nombre)
          .sort(),
      ).toEqual(nombresSinZona(c.nombre).slice().sort());
    }
  });

  it("axe A/AA sin violaciones con la lista de «Sin zona» y el desplegable de «Asignar» tras mover a alguien de ciudad", async () => {
    const { vista } = await montar({ insc: INSC_BASE() });
    await asignar("Belvedere", "Ana Martínez");
    await screen.findByText("Ana Martínez quedó en Belvedere.");
    await userEvent.click(
      screen.getByRole("button", { name: "Cerrar el detalle de la zona" }),
    );
    await irA(/Las Piedras/);
    const r = await axe.run(vista.container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });
});
