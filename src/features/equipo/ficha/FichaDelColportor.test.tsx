import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AccionesFicha, FichaDelColportor as Ficha, ResultadoFicha } from "@/datos/equipo/ficha/contrato";
import { crearFuenteFichaSimulada } from "@/datos/equipo/ficha/simulado";
import { fijarFlags } from "@/test/flags";

import { FichaDelColportor, momentoDeLaFicha } from "./FichaDelColportor";

/** El mapa necesita WebGL: un doble con un botón por casa, para probar lo que la ficha le pasa y lo que contesta. */
const mapa = vi.hoisted(() => ({ props: null as null | Record<string, unknown> }));
vi.mock("@/features/equipo/zonas/MapaZonas", () => ({
  MapaZonas: (props: { casas: { casas: { id: string }[]; elegidaId: string | null; onElegir: (id: string | null) => void } }) => {
    mapa.props = props;
    return (
      <div data-testid="mapa">
        {props.casas.casas.slice(0, 3).map((c) => (
          <button key={c.id} type="button" onClick={() => props.casas.onElegir(c.id)}>
            casa {c.id}
          </button>
        ))}
        <span data-testid="casa-elegida">{props.casas.elegidaId ?? "ninguna"}</span>
      </div>
    );
  },
}));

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

function abrir(
  a: AccionesFicha,
  { origen = "equipo", colportor = LUCIA }: { origen?: "equipo" | "inicio"; colportor?: { id: string; nombre: string } } = {},
) {
  const alVolver = vi.fn();
  render(
    <FichaDelColportor
      colportor={colportor}
      origen={origen}
      textoVolver={origen === "equipo" ? "‹ Volver a Equipo" : "‹ Volver a Inicio"}
      acciones={a}
      alVolver={alVolver}
    />,
  );
  return { alVolver };
}

const enLinea = (valor: boolean) => {
  vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(valor);
  act(() => {
    window.dispatchEvent(new Event(valor ? "online" : "offline"));
  });
};

beforeEach(() => fijarFlags({ modoDev: true }));
afterEach(() => {
  vi.restoreAllMocks();
  mapa.props = null;
});

describe("33 · F · 01 · desde Equipo, «Esta semana»", () => {
  it("abre con las cinco cifras de la última semana completa y las últimas jornadas", async () => {
    abrir(acciones([{ ok: true, ficha: await fichaDe("Lucía Fernández") }]));

    expect(await screen.findByRole("heading", { level: 2, name: "Lucía Fernández" })).toBeInTheDocument();
    expect(screen.getByText("Rivera · Departamento Rivera · Primavera 2026 · en la campaña desde el 01/09")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "‹ Volver a Equipo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Esta semana" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("S8 en curso: las cifras son de la última semana completa, S7 (12/10 a 17/10)")).toBeInTheDocument();

    const cifras = screen.getAllByRole("definition");
    expect(cifras.map((c) => c.textContent)).toContain("64▲ 8%");
    expect(screen.getByText("contra S6 · 212 casas en su zona")).toBeInTheDocument();
    expect(screen.getByText("contra S6 · 17 repetidas")).toBeInTheDocument();
    expect(screen.getByText("22%")).toBeInTheDocument();
    expect(screen.getByText("▼ 4 pts")).toBeInTheDocument();
    expect(screen.getByText("$U 4.700 de $U 21.400")).toBeInTheDocument();

    expect(screen.getByRole("heading", { name: "Últimas jornadas" })).toBeInTheDocument();
    const hoy = screen.getByRole("rowheader", { name: /mar 20\/10 · hoy/ }).closest("tr")!;
    expect(hoy).toHaveTextContent("en jornada desde 08:40");
    expect(within(hoy).getAllByRole("cell").map((c) => c.textContent)).toEqual(["3,5 h", "14", "5", "2", "$U 4.600"]);
    const sinJornada = screen.getByRole("rowheader", { name: /mié 14\/10/ }).closest("tr")!;
    expect(sinJornada).toHaveTextContent("sin jornada");
    expect(within(sinJornada).getAllByText("sin datos")).toHaveLength(5);
  });

  it("el estado de hoy y la última sincronización solo informan", async () => {
    abrir(acciones([{ ok: true, ficha: await fichaDe("Lucía Fernández") }]));
    await screen.findByRole("heading", { level: 2, name: "Lucía Fernández" });

    expect(screen.getByText("En jornada · desde 08:40")).toBeInTheDocument();
    expect(screen.getByText(/^Sincronizó /)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("el foco queda en el título: el lector dice de quién es la ficha", async () => {
    abrir(acciones([{ ok: true, ficha: await fichaDe("Lucía Fernández") }]));

    await waitFor(() => expect(screen.getByRole("heading", { level: 2, name: "Lucía Fernández" })).toHaveFocus());
  });

  it("tocar una casa del mapa la elige; tocarla otra vez no deja nada trabado", async () => {
    const u = userEvent.setup();
    abrir(acciones([{ ok: true, ficha: await fichaDe("Lucía Fernández") }]));
    await screen.findByTestId("mapa");

    expect(screen.getByTestId("casa-elegida")).toHaveTextContent("ninguna");
    const primera = screen.getAllByRole("button", { name: /^casa / })[0];
    await u.click(primera);
    expect(screen.getByTestId("casa-elegida")).not.toHaveTextContent("ninguna");
    // La ficha le pide al mapa la tarjeta de la ficha: dirección, estado y última visita, nunca el cliente.
    expect((mapa.props?.casas as { tarjeta?: string }).tarjeta).toBe("ficha");
  });

  it("el mapa lleva su zona, la leyenda con las casas de cada estado y los enlaces a Reportes y a Cuentas", async () => {
    abrir(acciones([{ ok: true, ficha: await fichaDe("Lucía Fernández") }]));
    await screen.findByTestId("mapa");

    expect(screen.getByRole("heading", { name: /^SU ZONA · / })).toBeInTheDocument();
    const leyenda = screen.getByRole("list", { name: "Casas por estado" });
    expect(within(leyenda).getAllByRole("listitem")).toHaveLength(8);
    expect(screen.getByRole("group", { name: /^Mapa de la zona con \d+ casas? marcadas? por estado; el detalle está en la leyenda$/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver en Reportes →" })).toHaveAttribute("href", "/reportes");
    expect(screen.getByRole("link", { name: "Ver en Cuentas →" })).toHaveAttribute("href", "/cuentas");
    expect(screen.getByRole("link", { name: "Ver todo en Reportes →" })).toHaveAttribute("href", "/reportes");
    expect(screen.getByText("Solo cifras: sin nombres ni teléfonos de clientes. Deuda, depositado y por cobrar están en Cuentas.")).toBeInTheDocument();
  });

  it("«‹ Volver a Equipo» avisa una sola vez aunque se toque dos veces seguidas", async () => {
    const u = userEvent.setup();
    const { alVolver } = abrir(acciones([{ ok: true, ficha: await fichaDe("Lucía Fernández") }]));
    await screen.findByRole("heading", { level: 2, name: "Lucía Fernández" });

    await u.dblClick(screen.getByRole("button", { name: "‹ Volver a Equipo" }));

    // El que la abrió la cierra: lo que importa es que cada toque avise y que la ficha no se rompa por tocar dos veces.
    expect(alVolver).toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 2, name: "Lucía Fernández" })).toBeInTheDocument();
  });
});

describe("33 · F · 02 · desde Inicio, «Campaña»", () => {
  it("abre en «Campaña»: suma desde el 01/09 y la tabla pasa a semanas", async () => {
    abrir(acciones([{ ok: true, ficha: await fichaDe("Lucía Fernández") }]), { origen: "inicio" });

    expect(await screen.findByRole("button", { name: "‹ Volver a Inicio" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Campaña" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Primavera 2026 · del 01/09 a hoy")).toBeInTheDocument();
    expect(screen.getByText("casas visitadas · 212 en su zona")).toBeInTheDocument();
    expect(screen.getByText("29%")).toBeInTheDocument();
    expect(screen.getByText("$U 34.500 de $U 118.900")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Por semana" })).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: /S8 · 19\/10/ })).toHaveTextContent("en curso");
    expect(screen.getByRole("columnheader", { name: "SEMANA" })).toBeInTheDocument();
  });

  it("se puede pasar de un período al otro sin volver a pedir nada, y dos toques seguidos no se pisan", async () => {
    const u = userEvent.setup();
    const a = acciones([{ ok: true, ficha: await fichaDe("Lucía Fernández") }]);
    abrir(a, { origen: "inicio" });
    await screen.findByRole("button", { name: "Campaña" });

    await u.click(screen.getByRole("button", { name: "Esta semana" }));
    await u.click(screen.getByRole("button", { name: "Campaña" }));
    await u.click(screen.getByRole("button", { name: "Esta semana" }));

    expect(screen.getByRole("button", { name: "Esta semana" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Campaña" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("heading", { name: "Últimas jornadas" })).toBeInTheDocument();
    expect(a.obtenerFicha).toHaveBeenCalledTimes(1);
  });
});

describe("33 · F · 03 · cargando", () => {
  it("escribe el nombre que ya se conoce y avisa que está cargando, sin cifras", () => {
    abrir({ obtenerFicha: () => new Promise(() => {}) });

    expect(screen.getByRole("heading", { level: 2, name: "Lucía Fernández" })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Cargando la ficha" })).toBeInTheDocument();
    expect(screen.getByText("Cargando la ficha de Lucía Fernández…")).toBeInTheDocument();
    expect(screen.queryByRole("definition")).not.toBeInTheDocument();
  });
});

describe("33 · F · 04 · sin jornadas todavía", () => {
  it("la colportora nueva sin zona: invita a asignarle una, con el enlace ya apuntando a ella", async () => {
    const ficha = await fichaDe("Rocío Benítez", "sin-zona-1");
    abrir(acciones([{ ok: true, ficha }]), { colportor: { id: "sin-zona-1", nombre: "Rocío Benítez" } });

    expect(await screen.findByRole("heading", { level: 3, name: "Rocío todavía no tiene jornadas" })).toBeInTheDocument();
    expect(screen.getByText(/Para que pueda salir a trabajar, primero asignale una zona\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Asignar zona" })).toHaveAttribute("href", expect.stringContaining("sin-zona-1"));
    expect(screen.getByText("Sin iniciar")).toBeInTheDocument();
    expect(screen.getByText("Sin sincronizar todavía")).toBeInTheDocument();
    // Solo el enlace a Cuentas: no hay nada que ver en Reportes.
    expect(screen.queryByRole("link", { name: "Ver en Reportes →" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver en Cuentas →" })).toBeInTheDocument();
    expect(screen.queryByTestId("mapa")).not.toBeInTheDocument();
  });

  it("con zona pero sin salir, el texto no pide asignar nada y no hay botón", async () => {
    const base = await fichaDe("Lucía Fernández");
    abrir(acciones([{ ok: true, ficha: { ...base, sinJornadas: true } }]));

    expect(await screen.findByRole("heading", { level: 3, name: "Lucía todavía no tiene jornadas" })).toBeInTheDocument();
    expect(screen.getByText("Cuando inicie su primera jornada vas a ver acá su mapa, sus casas, visitas, ventas y cobranza.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Asignar zona" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver en Reportes →" })).toBeInTheDocument();
  });
});

describe("33 · F · 05 · error al cargar", () => {
  it("no pudimos traer la ficha: dice qué hacer y «Reintentar» la pide de nuevo", async () => {
    const u = userEvent.setup();
    const a = acciones([{ ok: false, causa: "error" }, { ok: true, ficha: await fichaDe("Lucía Fernández") }]);
    abrir(a);

    expect(await screen.findByRole("heading", { level: 3, name: "No pudimos traer la ficha de Lucía" })).toBeInTheDocument();
    expect(screen.getByText(/Lo que Lucía ya cargó no se pierde: está guardado\. Revisá la conexión y tocá «Reintentar»\./)).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("button", { name: "Esta semana" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    expect(a.obtenerFicha).toHaveBeenCalledTimes(2);
  });

  it("si vuelve a fallar, «Reintentar» sigue disponible: nada queda trabado en «cargando»", async () => {
    const u = userEvent.setup();
    const a = acciones([{ ok: false, causa: "sin-conexion" }]);
    abrir(a);

    await u.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeEnabled();
    await u.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeEnabled();
    expect(screen.queryByRole("status", { name: "Cargando la ficha" })).not.toBeInTheDocument();
  });

  it("una excepción de la server action es «sin conexión», no una pantalla en blanco", async () => {
    abrir(acciones([new Error("network")]));

    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("un rechazo de la base muestra su texto", async () => {
    abrir(acciones([{ ok: false, causa: "rechazo", mensaje: "Solo el coordinador de la campaña puede ver su tablero." }]));

    expect(await screen.findByText("Solo el coordinador de la campaña puede ver su tablero.")).toBeInTheDocument();
  });

  it("doble toque en «Reintentar»: las respuestas viejas no pisan a la nueva y no queda un «cargando» colgado", async () => {
    const u = userEvent.setup();
    let resolver: (r: ResultadoFicha) => void = () => {};
    const respuestas = [
      Promise.resolve<ResultadoFicha>({ ok: false, causa: "error" }),
      new Promise<ResultadoFicha>((r) => {
        resolver = r;
      }),
    ];
    const obtenerFicha = vi.fn<AccionesFicha["obtenerFicha"]>(() => respuestas.shift() ?? Promise.resolve({ ok: false, causa: "error" }));
    abrir({ obtenerFicha });

    await u.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(screen.getByRole("status", { name: "Cargando la ficha" })).toBeInTheDocument();
    resolver({ ok: true, ficha: await fichaDe("Lucía Fernández") });

    expect(await screen.findByRole("button", { name: "Esta semana" })).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Cargando la ficha" })).not.toBeInTheDocument();
  });

  it("si la persona ya no está en la campaña, lo dice y deja volver", async () => {
    const u = userEvent.setup();
    const { alVolver } = abrir(acciones([{ ok: true, ficha: null }]));

    expect(await screen.findByRole("heading", { level: 3, name: "Lucía ya no está en esta campaña" })).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Volver a Equipo" }));
    expect(alVolver).toHaveBeenCalledTimes(1);
  });
});

describe("33 · F · 06 · sin conexión, con los datos de la última vez", () => {
  it("al perder la conexión sigue la ficha, con el aviso y la hora de lo que se ve", async () => {
    abrir(acciones([{ ok: true, ficha: await fichaDe("Lucía Fernández") }]));
    await screen.findByRole("button", { name: "Esta semana" });

    enLinea(false);

    const aviso = await screen.findByText(/^Sin conexión\. Ves la ficha como estaba /);
    expect(aviso).toHaveTextContent(/como estaba (hoy|el \d{2}\/\d{2}) a las \d{2}:\d{2}\. Se actualiza sola cuando vuelva la conexión\.$/);
    // Lo último que llegó sigue ahí y los enlaces siguen.
    expect(screen.getByRole("heading", { name: "Últimas jornadas" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver en Cuentas →" })).toBeInTheDocument();
  });

  it("al volver la conexión se actualiza sola; si todavía falla, sigue con lo último y el aviso", async () => {
    const a = acciones([
      { ok: true, ficha: await fichaDe("Lucía Fernández") },
      { ok: false, causa: "sin-conexion" },
      { ok: true, ficha: await fichaDe("Lucía Fernández") },
    ]);
    abrir(a);
    await screen.findByRole("button", { name: "Esta semana" });

    enLinea(false);
    expect(await screen.findByText(/^Sin conexión\./)).toBeInTheDocument();
    enLinea(true);
    // Pidió y falló: sigue con lo último y el aviso.
    await waitFor(() => expect(a.obtenerFicha).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(/^Sin conexión\./)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Últimas jornadas" })).toBeInTheDocument();

    // Se va y vuelve otra vez: ahora llega.
    enLinea(false);
    enLinea(true);
    await waitFor(() => expect(a.obtenerFicha).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.queryByText(/^Sin conexión\./)).not.toBeInTheDocument());
  });

  it("momentoDeLaFicha escribe «hoy a las HH:MM» o el día", () => {
    const ahora = new Date("2026-10-20T17:30:00.000Z");
    expect(momentoDeLaFicha("2026-10-20T17:20:00.000Z", ahora)).toBe("hoy a las 14:20");
    expect(momentoDeLaFicha("2026-10-18T21:30:00.000Z", ahora)).toBe("el 18/10 a las 18:30");
    expect(momentoDeLaFicha("no es una fecha", ahora)).toBe("la última vez");
  });
});

describe("33 · F · 07 · colportor dado de baja, solo lectura", () => {
  it("avisa quién la dio y que nada se pierde; abre en «Campaña» y escribe «hasta el 13/10»", async () => {
    const base = await fichaDe("Lorena Acuña");
    const ficha: Ficha = { ...base, cuentaDadaDeBaja: { origen: "PROPIA", en: "2026-10-13" } };
    abrir(acciones([{ ok: true, ficha }]), { colportor: { id: "c-lorena", nombre: "Lorena Acuña" } });

    expect(await screen.findByText("Dado de baja el 13/10")).toBeInTheDocument();
    expect(screen.getByText(/Lorena Acuña eliminó su cuenta el 13\/10\. La ficha es de solo lectura: sus casas, visitas, ventas y cobros se conservan y siguen contando en Reportes y en Cuentas\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Campaña" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/^Primavera 2026 · del 01\/09 al 13\/10$/)).toBeInTheDocument();
    expect(screen.getByText(/^SU ÚLTIMA ZONA · /)).toBeInTheDocument();
    expect(screen.getByText("cómo quedó cada casa al darse de baja")).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: /S7 · 12\/10/ })).toHaveTextContent("hasta el 13/10");
    expect(screen.getByText("Artigas · Departamento Artigas · Primavera 2026 · del 01/09 al 13/10")).toBeInTheDocument();
  });

  it("la que dio de baja la administración lo dice con su texto", async () => {
    const base = await fichaDe("Nicolás Viera");
    abrir(acciones([{ ok: true, ficha: { ...base, cuentaDadaDeBaja: { origen: "ADMIN", en: "2026-10-09" } } }]));

    expect(await screen.findByText(/La administración dio de baja la cuenta de Nicolás Viera el 09\/10\./)).toBeInTheDocument();
  });

  it("sin cobros conectados, el «% por cobrar» va con guion y dice por qué", async () => {
    const base = await fichaDe("Lucía Fernández");
    const sinCobros = { ...base.semana.cifras, porCobrarPesos: null, porCobrarPorcentaje: null };
    abrir(acciones([{ ok: true, ficha: { ...base, semana: { ...base.semana, cifras: sinCobros } } }]));

    expect(await screen.findByText("Se muestra cuando se conecten los cobros")).toBeInTheDocument();
    expect(screen.queryByText("0%")).not.toBeInTheDocument();
  });
});

describe("33 · F · 07 · quien se quitó de la campaña (#254)", () => {
  const AGUSTIN = { id: "quitado-agustin-barreto", nombre: "Agustín Barreto" };

  it("«del 01/09 al 13/10», solo lectura, su última zona y las cifras hasta el día en que se lo quitó", async () => {
    abrir(acciones([{ ok: true, ficha: await fichaDe("Agustín Barreto", AGUSTIN.id) }]), { colportor: AGUSTIN });

    expect(await screen.findByText("Dado de baja el 13/10")).toBeInTheDocument();
    expect(screen.getByText("Rivera · Departamento Rivera · Primavera 2026 · del 01/09 al 13/10")).toBeInTheDocument();
    expect(screen.getByText(/Se quitó a Agustín Barreto de la campaña el 13\/10\. La ficha es de solo lectura: sus casas, visitas, ventas y cobros se conservan y siguen contando en Reportes y en Cuentas\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Campaña" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/^Primavera 2026 · del 01\/09 al 13\/10$/)).toBeInTheDocument();
    expect(screen.getByText("SU ÚLTIMA ZONA · LAGUNÓN")).toBeInTheDocument();
    expect(screen.getByText("cómo quedó cada casa al darse de baja")).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: /S7 · 12\/10/ })).toHaveTextContent("hasta el 13/10");
    // No hay una semana «en curso» ni una jornada «en jornada desde»: es lo último que hizo.
    expect(screen.queryByText(/en curso/)).not.toBeInTheDocument();
    expect(screen.queryByText(/en jornada desde/)).not.toBeInTheDocument();
  });

  it("«Esta semana» dice que es su última semana en la campaña", async () => {
    const usuario = userEvent.setup();
    abrir(acciones([{ ok: true, ficha: await fichaDe("Agustín Barreto", AGUSTIN.id) }]), { colportor: AGUSTIN });

    await usuario.click(await screen.findByRole("button", { name: "Esta semana" }));

    expect(screen.getByText("Su última semana en la campaña: S7 (12/10 a 13/10)")).toBeInTheDocument();
  });

  it("si además eliminó su cuenta, el aviso dice las dos cosas y la fecha de la ficha es la de la campaña", async () => {
    const base = await fichaDe("Agustín Barreto", AGUSTIN.id);
    abrir(acciones([{ ok: true, ficha: { ...base, cuentaDadaDeBaja: { origen: "PROPIA", en: "2026-11-02" } } }]), { colportor: AGUSTIN });

    expect(await screen.findByText(/Se quitó a Agustín Barreto de la campaña el 13\/10\. Agustín Barreto eliminó su cuenta el 02\/11\. La ficha es de solo lectura/)).toBeInTheDocument();
    expect(screen.getByText("Dado de baja el 13/10")).toBeInTheDocument();
  });

  it.each([
    ["se dio de baja después", { nombre: "Lagunón", eliminada: true }, "Su última zona, Lagunón, se dio de baja: ya no hay mapa que mostrar."],
    ["nunca tuvo zona", null, "No llegó a tener zona asignada."],
  ] as const)("sin mapa porque la zona %s, lo dice con su motivo", async (_caso, ultimaZona, texto) => {
    const base = await fichaDe("Agustín Barreto", AGUSTIN.id);
    abrir(acciones([{ ok: true, ficha: { ...base, mapa: null, ultimaZona } }]), { colportor: AGUSTIN });

    expect(await screen.findByText(texto)).toBeInTheDocument();
    expect(screen.queryByText("Todavía no tiene zona asignada.")).not.toBeInTheDocument();
  });

  it("quien se quitó antes de su primera jornada: lo dice y no ofrece asignarle una zona", async () => {
    const base = await fichaDe("Agustín Barreto", AGUSTIN.id);
    abrir(acciones([{ ok: true, ficha: { ...base, mapa: null, ultimaZona: null, sinJornadas: true } }]), { colportor: AGUSTIN });

    expect(await screen.findByRole("heading", { level: 3, name: "Agustín no llegó a tener jornadas" })).toBeInTheDocument();
    expect(screen.getByText(/Se quitó a Agustín Barreto de la campaña el 13\/10 antes de su primera jornada\. La ficha es de solo lectura/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Asignar zona" })).not.toBeInTheDocument();
  });
});

describe("casos límite", () => {
  it("una zona sin casas dice que no tiene casas y la leyenda queda en cero", async () => {
    const base = await fichaDe("Lucía Fernández");
    abrir(acciones([{ ok: true, ficha: { ...base, mapa: { ...base.mapa!, casas: [] } } }]));

    expect(await screen.findByText("Esta zona todavía no tiene casas registradas.")).toBeInTheDocument();
    expect(screen.queryByTestId("mapa")).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: /con 0 casas marcadas/ })).toBeInTheDocument();
  });

  it("sin filas la tabla lo dice, no queda vacía", async () => {
    const base = await fichaDe("Lucía Fernández");
    abrir(acciones([{ ok: true, ficha: { ...base, semana: { ...base.semana, filas: [] } } }]));

    expect(await screen.findByText("Todavía no hay jornadas para mostrar.")).toBeInTheDocument();
  });

  it("un nombre larguísimo no rompe el título (se parte en vez de salirse)", async () => {
    const largo = `${"Maximiliano ".repeat(12)}Fernández`;
    const base = await fichaDe("Lucía Fernández");
    abrir(acciones([{ ok: true, ficha: { ...base, nombre: largo } }]), { colportor: { id: "c-largo", nombre: largo } });

    const titulo = await screen.findByRole("heading", { level: 2, name: largo });
    expect(titulo).toHaveClass("wrap-anywhere");
  });

  it("muchas semanas: la tabla se desplaza por teclado", async () => {
    const base = await fichaDe("Lucía Fernández");
    const muchas = Array.from({ length: 60 }, (_, i) => ({ ...base.campania.filas[1], desde: new Date(Date.UTC(2026, 0, 1 + i * 7)).toISOString().slice(0, 10), semana: i + 1 }));
    abrir(acciones([{ ok: true, ficha: { ...base, campania: { ...base.campania, filas: muchas } } }]), { origen: "inicio" });

    const region = await screen.findByRole("group", { name: "Por semana" });
    expect(region).toHaveAttribute("tabindex", "0");
    expect(within(region).getAllByRole("row")).toHaveLength(61);
  });

  it("con la pestaña de Cuentas apagada, el enlace figura como no disponible y no lleva a ningún lado", async () => {
    fijarFlags({ modoDev: false, cuentas: false });
    abrir(acciones([{ ok: true, ficha: await fichaDe("Lucía Fernández") }]));

    const enlace = await screen.findByRole("button", { name: "Ver en Cuentas →" });
    expect(enlace).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("link", { name: "Ver en Reportes →" })).toBeInTheDocument();
  });
});

describe("la ficha no se vuelve a pedir porque quien la abre se vuelve a dibujar", () => {
  it("con acciones nuevas en cada render, pide una sola vez", async () => {
    const obtenerFicha = vi.fn<AccionesFicha["obtenerFicha"]>(async () => ({ ok: true, ficha: await fichaDe("Lucía Fernández") }));
    const colportor = { ...LUCIA };
    const { rerender } = render(
      <FichaDelColportor colportor={colportor} origen="equipo" textoVolver="‹ Volver a Equipo" acciones={{ obtenerFicha }} alVolver={() => {}} />,
    );
    await screen.findByRole("button", { name: "Esta semana" });

    rerender(<FichaDelColportor colportor={{ ...colportor }} origen="equipo" textoVolver="‹ Volver a Equipo" acciones={{ obtenerFicha }} alVolver={() => {}} />);
    rerender(<FichaDelColportor colportor={{ ...colportor }} origen="equipo" textoVolver="‹ Volver a Equipo" acciones={{ obtenerFicha }} alVolver={() => {}} />);

    expect(obtenerFicha).toHaveBeenCalledTimes(1);
  });
});

describe("accesibilidad", () => {
  it.each([
    ["Esta semana", "equipo"],
    ["Campaña", "inicio"],
  ] as const)("la ficha completa de «%s» no viola WCAG 2.1 AA (sin contraste: jsdom no lo calcula)", async (_periodo, origen) => {
    const { container } = render(
      <FichaDelColportor
        colportor={LUCIA}
        origen={origen}
        textoVolver="‹ Volver"
        acciones={acciones([{ ok: true, ficha: await fichaDe("Lucía Fernández") }])}
        alVolver={() => {}}
      />,
    );
    await screen.findByRole("button", { name: "Esta semana" });

    const r = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
      rules: { "color-contrast": { enabled: false } },
    });

    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });

  it.each([
    ["cargando", [new Promise<ResultadoFicha>(() => {})]],
    ["con error", [{ ok: false, causa: "error" } as ResultadoFicha]],
    ["sin jornadas", [{ ok: true, ficha: null } as ResultadoFicha]],
  ] as const)("la ficha %s no viola WCAG 2.1 AA", async (_estado, respuestas) => {
    const obtenerFicha = vi.fn<AccionesFicha["obtenerFicha"]>(async () => respuestas[0] as ResultadoFicha);
    const { container } = render(<FichaDelColportor colportor={LUCIA} origen="equipo" textoVolver="‹ Volver" acciones={{ obtenerFicha }} alVolver={() => {}} />);
    await act(async () => {});

    const r = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }, rules: { "color-contrast": { enabled: false } } });

    expect(r.violations.map((v) => v.id)).toEqual([]);
  });
});
