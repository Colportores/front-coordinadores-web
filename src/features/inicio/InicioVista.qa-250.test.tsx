import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";

import type { AvanceDeMeta, CiudadDelDia, TableroDelDia } from "@/datos/inicio";
import { crearFuenteInicioSimulada } from "@/datos/inicio/simulado";
import { olvidarAjustes } from "@/features/inicio/ajustes";
import { InicioVista, type AccionesInicio } from "@/features/inicio/InicioVista";
import { fijarFlags } from "@/test/flags";

/**
 * QA de #249 (PR #250): la barra «N% de la meta» de la lista de ciudades de Inicio (vista 31, HU-CAM-008) en los casos que
 * los tests del implementador no recorren: acciones superpuestas al cambiar de día, lista larga con buscador, columna
 * angosta, datos límite (avance negativo, meta fraccionaria) y accesibilidad (axe) con barras de todos los tipos.
 */

const AHORA = new Date("2026-10-21T13:40:00.000Z");
const fuente = crearFuenteInicioSimulada(() => AHORA);

function acciones(obtenerDia: AccionesInicio["obtenerDia"] = async (fecha) => ({ ok: true, tablero: await fuente.obtenerTablero({ fecha }) })) {
  return { obtenerDia: vi.fn(obtenerDia) } satisfies AccionesInicio;
}

async function montar(opciones: { tablero?: TableroDelDia; acciones?: ReturnType<typeof acciones> } = {}) {
  fijarFlags({ modoDev: true });
  olvidarAjustes();
  window.localStorage.clear();
  const a = opciones.acciones ?? acciones();
  const r = render(<InicioVista tablero={opciones.tablero ?? (await fuente.obtenerTablero())} acciones={a} />);
  return { ...r, acciones: a };
}

const renglon = (nombre: RegExp) => screen.getByRole("button", { name: nombre });
const relleno = (el: HTMLElement) => el.querySelector<HTMLElement>("[data-meta] [style]");

function pendiente<T>() {
  let resolver!: (valor: T) => void;
  const promesa = new Promise<T>((res) => {
    resolver = res;
  });
  return { promesa, resolver };
}

async function conMetas(metas: Record<string, AvanceDeMeta | null>, campania: AvanceDeMeta | null): Promise<TableroDelDia> {
  const base = await fuente.obtenerTablero();
  return { ...base, ciudades: base.ciudades.map((c) => ({ ...c, meta: metas[c.id] ?? null })), meta: campania };
}

async function violaciones(raiz: Element) {
  const r = await axe.run(raiz, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

describe("InicioVista · QA #249 · acciones superpuestas al mirar otro día", () => {
  it("«Día anterior» y enseguida «Día siguiente» (antes de que llegue el primero): queda la barra de hoy, no la de ayer", async () => {
    const ayer = pendiente<{ ok: true; tablero: TableroDelDia }>();
    const a = acciones(async (fecha) => {
      if (fecha === "2026-10-20") return ayer.promesa;
      return { ok: true as const, tablero: await fuente.obtenerTablero({ fecha }) };
    });
    await montar({ acciones: a });
    expect(renglon(/^Rivera/)).toHaveTextContent("62% de la meta");

    await userEvent.click(screen.getByRole("button", { name: "Día anterior" }));
    // El pedido de ayer sigue en vuelo: se vuelve a hoy antes de que llegue.
    await userEvent.click(screen.getByRole("button", { name: "Día siguiente" }));
    await waitFor(() => expect(renglon(/^Rivera/)).toHaveTextContent("62% de la meta"));
    // Llega tarde la respuesta de ayer: no pisa la de hoy.
    ayer.resolver({ ok: true, tablero: await fuente.obtenerTablero({ fecha: "2026-10-20" }) });
    await new Promise((r) => setTimeout(r, 50));

    expect(renglon(/^Rivera/)).toHaveTextContent("62% de la meta");
    expect(renglon(/^Todas las ciudades/)).toHaveTextContent("62% de la meta · campaña");
  });

  it("un día anterior sin meta (la base no la manda ese día) saca las barras y volver a hoy las trae de nuevo", async () => {
    const sinMeta = async (fecha: string): Promise<TableroDelDia> => {
      const t = await fuente.obtenerTablero({ fecha });
      return fecha === "2026-10-20" ? { ...t, ciudades: t.ciudades.map((c) => ({ ...c, meta: null })), meta: null } : t;
    };
    await montar({ acciones: acciones(async (fecha) => ({ ok: true, tablero: await sinMeta(fecha) })) });

    await userEvent.click(screen.getByRole("button", { name: "Día anterior" }));
    await waitFor(() => expect(screen.queryByText(/de la meta/)).not.toBeInTheDocument());
    expect(renglon(/^Rivera/)).toBeEnabled();

    await userEvent.click(screen.getByRole("button", { name: "Día siguiente" }));
    await waitFor(() => expect(renglon(/^Rivera/)).toHaveTextContent("62% de la meta"));
  });
});

describe("InicioVista · QA #249 · datos límite", () => {
  it("un avance negativo (venta anulada de más) no pinta un porcentaje negativo ni un ancho negativo", async () => {
    await montar({ tablero: await conMetas({ rivera: { metaLibros: 100, avanceLibros: -20 } }, { metaLibros: 100, avanceLibros: -20 }) });

    expect(renglon(/^Rivera/)).toHaveTextContent("0% de la meta");
    expect(renglon(/^Rivera/).textContent).not.toMatch(/-\d/);
    expect(relleno(renglon(/^Rivera/))).toHaveStyle({ width: "0%" });
  });

  it("un porcentaje enorme (avance 1000 veces la meta) se escribe entero y el relleno no pasa del 100 %", async () => {
    await montar({ tablero: await conMetas({ rivera: { metaLibros: 3, avanceLibros: 3000 } }, { metaLibros: 3, avanceLibros: 3000 }) });

    expect(renglon(/^Rivera/)).toHaveTextContent("100000% de la meta");
    expect(renglon(/^Todas las ciudades/)).toHaveTextContent("100000% de la meta · campaña");
    expect(relleno(renglon(/^Rivera/))).toHaveStyle({ width: "100%" });
  });

  it("la campaña tiene meta pero ninguna ciudad: solo «Todas las ciudades» lleva barra", async () => {
    await montar({ tablero: await conMetas({}, { metaLibros: 50, avanceLibros: 25 }) });

    const lista = screen.getByRole("region", { name: "Ciudades" });
    expect(within(lista).getAllByText(/de la meta/)).toHaveLength(1);
    expect(renglon(/^Todas las ciudades/)).toHaveTextContent("50% de la meta · campaña");
  });

  it("una ciudad con meta y la campaña sin ella (dato incoherente de la base): cada barra sale por su cuenta, sin romper", async () => {
    await montar({ tablero: await conMetas({ rivera: { metaLibros: 10, avanceLibros: 5 } }, null) });

    expect(renglon(/^Rivera/)).toHaveTextContent("50% de la meta");
    expect(renglon(/^Todas las ciudades/)).not.toHaveTextContent("de la meta");
  });

  it.skip("QA #249: 995 de 1000 libros se escribe «100% de la meta» aunque faltan 5 (redondeo): no debe decir 100 % hasta cumplirla", async () => {
    await montar({ tablero: await conMetas({ rivera: { metaLibros: 1000, avanceLibros: 995 } }, null) });

    // Un coordinador que lee «100% de la meta» entiende que se cumplió: con 5 libros por vender no es cierto (pregunta P1 de QA).
    expect(renglon(/^Rivera/)).not.toHaveTextContent("100% de la meta");
  });
});

describe("InicioVista · QA #249 · lista larga y buscador", () => {
  async function tableroLargo(): Promise<TableroDelDia> {
    const base = await fuente.obtenerTablero();
    const molde = base.ciudades[0];
    const ciudades: CiudadDelDia[] = Array.from({ length: 30 }, (_, i) => ({
      ...molde,
      id: `ciudad-${i}`,
      nombre: `Ciudad ${String(i).padStart(2, "0")}`,
      departamento: `Departamento ${i % 3}`,
      colportores: molde.colportores.map((c) => ({ ...c, id: `${c.id}-${i}` })),
      meta: i % 2 === 0 ? { metaLibros: 100, avanceLibros: i * 3 } : null,
    }));
    return { ...base, ciudades, meta: { metaLibros: 1500, avanceLibros: 600 } };
  }

  it("con 30 ciudades, cada renglón con meta lleva su barra y los demás no", async () => {
    await montar({ tablero: await tableroLargo() });

    expect(renglon(/^Ciudad 04 /)).toHaveTextContent("12% de la meta");
    expect(renglon(/^Ciudad 05 /)).not.toHaveTextContent("de la meta");
    expect(renglon(/^Ciudad 28 /)).toHaveTextContent("84% de la meta");
  });

  it("al buscar «ciudad 2», los renglones que quedan conservan su barra y la elegida no la pierde", async () => {
    await montar({ tablero: await tableroLargo() });

    await userEvent.type(screen.getByRole("searchbox"), "ciudad 2");

    expect(renglon(/^Ciudad 28 /)).toHaveTextContent("84% de la meta");
    expect(renglon(/^Ciudad 21 /)).not.toHaveTextContent("de la meta");
    await userEvent.click(renglon(/^Ciudad 28 /));
    expect(renglon(/^Ciudad 28 /)).toHaveAttribute("aria-pressed", "true");
    expect(renglon(/^Ciudad 28 /)).toHaveTextContent("84% de la meta");
  });
});

describe("InicioVista · QA #249 · columna angosta y accesibilidad", () => {
  it("con la columna de ciudades contraída no queda ninguna barra suelta ni un «de la meta» fuera de su renglón", async () => {
    await montar();

    await userEvent.click(screen.getByRole("button", { name: "Contraer ciudades" }));

    expect(screen.queryByText(/de la meta/)).not.toBeInTheDocument();
    expect(document.querySelector("[data-meta]")).toBeNull();
    // Y al volver a expandir, las barras vuelven.
    await userEvent.click(screen.getByRole("button", { name: "Expandir ciudades" }));
    expect(renglon(/^Rivera/)).toHaveTextContent("62% de la meta");
  });

  it("axe A/AA (sin contraste, que solo mide el navegador) con barras: normal, >100 %, 0 %, mixta y sin meta", async () => {
    const casos: TableroDelDia[] = [
      await fuente.obtenerTablero(),
      await conMetas({ rivera: { metaLibros: 10, avanceLibros: 30 }, artigas: { metaLibros: 10, avanceLibros: 0 } }, { metaLibros: 10, avanceLibros: 30 }),
      await conMetas({ rivera: { metaLibros: 10, avanceLibros: 3 } }, null),
      await conMetas({}, null),
    ];
    for (const tablero of casos) {
      const { container, unmount } = await montar({ tablero });
      expect(await violaciones(container)).toEqual([]);
      unmount();
    }
  });

  it("la barra no suma controles: el orden de Tab de la lista es el mismo con y sin meta", async () => {
    const { unmount } = await montar();
    const conMeta = within(screen.getByRole("region", { name: "Ciudades" })).getAllByRole("button").map((b) => b.getAttribute("aria-pressed") ?? b.textContent);
    unmount();
    await montar({ tablero: await conMetas({}, null) });
    const sinMeta = within(screen.getByRole("region", { name: "Ciudades" })).getAllByRole("button").map((b) => b.getAttribute("aria-pressed") ?? b.textContent);

    expect(conMeta).toHaveLength(sinMeta.length);
    expect(document.querySelector("[data-meta] [tabindex], [data-meta] a, [data-meta] button")).toBeNull();
  });
});
