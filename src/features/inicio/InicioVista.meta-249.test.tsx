import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { AvanceDeMeta, ResultadoTablero, TableroDelDia } from "@/datos/inicio";
import { crearFuenteInicioSimulada } from "@/datos/inicio/simulado";
import { olvidarAjustes } from "@/features/inicio/ajustes";
import { InicioVista, type AccionesInicio } from "@/features/inicio/InicioVista";
import { fijarFlags } from "@/test/flags";

/**
 * «N% de la meta» por ciudad y por campaña en la lista de ciudades de Inicio (vista 31, HU-CAM-008, regla V2 «Meta ciudad»;
 * seguimiento de backend-supabase#145, issue #249). El canvas dibuja la barra bajo las tres cifras de cada renglón, solo con
 * meta; la campaña es el renglón «Todas las ciudades» («% de la meta · campaña»).
 */

const AHORA = new Date("2026-10-21T13:40:00.000Z");
const fuente = crearFuenteInicioSimulada(() => AHORA);

function acciones(obtenerDia: AccionesInicio["obtenerDia"] = async (fecha) => ({ ok: true, tablero: await fuente.obtenerTablero({ fecha }) })) {
  return { obtenerDia: vi.fn(obtenerDia) } satisfies AccionesInicio;
}

async function montar(opciones: { tablero?: TableroDelDia; acciones?: ReturnType<typeof acciones> } = {}) {
  fijarFlags({ modoDev: true });
  olvidarAjustes();
  const a = opciones.acciones ?? acciones();
  render(<InicioVista tablero={opciones.tablero ?? (await fuente.obtenerTablero())} acciones={a} />);
  return a;
}

/** El renglón de la lista de ciudades (el botón cuyo nombre empieza con el de la ciudad). */
const renglon = (nombre: RegExp) => screen.getByRole("button", { name: nombre });
const relleno = (el: HTMLElement) => el.querySelector<HTMLElement>("[data-meta] [style]");

async function conMetas(metas: Record<string, AvanceDeMeta | null>, campania: AvanceDeMeta | null): Promise<TableroDelDia> {
  const base = await fuente.obtenerTablero();
  return { ...base, ciudades: base.ciudades.map((c) => ({ ...c, meta: metas[c.id] ?? null })), meta: campania };
}

describe("InicioVista · «N% de la meta» (#249)", () => {
  it("cada ciudad muestra su porcentaje y la campaña, el suyo en «Todas las ciudades»", async () => {
    await montar();

    expect(renglon(/^Rivera/)).toHaveTextContent("62% de la meta");
    expect(renglon(/^Artigas/)).toHaveTextContent("71% de la meta");
    expect(renglon(/^Bella Unión/)).toHaveTextContent("48% de la meta");
    expect(renglon(/^Todas las ciudades/)).toHaveTextContent("62% de la meta · campaña");
    expect(relleno(renglon(/^Rivera/))).toHaveStyle({ width: "62%" });
    expect(relleno(renglon(/^Bella Unión/))).toHaveStyle({ width: "48%" });
  });

  it("«Todo el departamento» no tiene meta propia: no hay barra", async () => {
    await montar();

    const departamento = renglon(/^Todo el departamento/);
    expect(departamento).not.toHaveTextContent("de la meta");
    expect(departamento.querySelector("[data-meta]")).toBeNull();
  });

  it("la barra es decoración: el porcentaje va escrito y la barra no entra en el árbol de accesibilidad", async () => {
    await montar();

    const barra = renglon(/^Rivera/).querySelector("[data-meta] > [aria-hidden]");
    expect(barra).not.toBeNull();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(renglon(/^Rivera/)).toHaveAccessibleName(expect.stringContaining("62% de la meta"));
  });

  it("sin meta (la base manda null) no se pinta ninguna barra, ni 0 %", async () => {
    await montar({ tablero: await conMetas({}, null) });

    expect(screen.queryByText(/de la meta/)).not.toBeInTheDocument();
    expect(document.querySelector("[data-meta]")).toBeNull();
  });

  it("una base sin la meta (campos ausentes) tampoco rompe la lista", async () => {
    const base = await fuente.obtenerTablero();
    const sinCampos: TableroDelDia = { ...base, ciudades: base.ciudades.map((c) => ({ ...c })) };
    delete sinCampos.meta;
    for (const c of sinCampos.ciudades) delete c.meta;
    await montar({ tablero: sinCampos });

    expect(screen.getByRole("heading", { level: 2, name: "Todas las ciudades" })).toBeInTheDocument();
    expect(screen.queryByText(/de la meta/)).not.toBeInTheDocument();
  });

  it("solo las que tienen meta llevan barra", async () => {
    await montar({ tablero: await conMetas({ rivera: { metaLibros: 200, avanceLibros: 50 } }, { metaLibros: 200, avanceLibros: 50 }) });

    expect(renglon(/^Rivera/)).toHaveTextContent("25% de la meta");
    expect(renglon(/^Artigas/)).not.toHaveTextContent("de la meta");
    expect(renglon(/^Todas las ciudades/)).toHaveTextContent("25% de la meta · campaña");
  });

  it("pasa de 100: el texto dice el porcentaje real y el relleno se queda en el ancho de la barra", async () => {
    await montar({ tablero: await conMetas({ rivera: { metaLibros: 100, avanceLibros: 130 } }, { metaLibros: 100, avanceLibros: 130 }) });

    expect(renglon(/^Rivera/)).toHaveTextContent("130% de la meta");
    expect(relleno(renglon(/^Rivera/))).toHaveStyle({ width: "100%" });
  });

  it("con avance cero dice «0% de la meta» (hay meta; la barra vacía es información)", async () => {
    await montar({ tablero: await conMetas({ rivera: { metaLibros: 100, avanceLibros: 0 } }, null) });

    expect(renglon(/^Rivera/)).toHaveTextContent("0% de la meta");
    expect(relleno(renglon(/^Rivera/))).toHaveStyle({ width: "0%" });
  });

  it("redondea al entero más cercano", async () => {
    await montar({ tablero: await conMetas({ rivera: { metaLibros: 3, avanceLibros: 1 }, artigas: { metaLibros: 3, avanceLibros: 2 } }, null) });

    expect(renglon(/^Rivera/)).toHaveTextContent("33% de la meta");
    expect(renglon(/^Artigas/)).toHaveTextContent("67% de la meta");
  });

  it("995 de 1000 dice 99% y 1000 de 1000 dice 100%: «100%» solo al cumplir la meta", async () => {
    await montar({ tablero: await conMetas({ rivera: { metaLibros: 1000, avanceLibros: 995 }, artigas: { metaLibros: 1000, avanceLibros: 1000 } }, null) });

    expect(renglon(/^Rivera/)).toHaveTextContent("99% de la meta");
    expect(renglon(/^Artigas/)).toHaveTextContent("100% de la meta");
  });

  it("mirando un día anterior se ve el de ese día, y volver a hoy trae el de hoy", async () => {
    const a = await montar();
    expect(renglon(/^Rivera/)).toHaveTextContent("62% de la meta");

    await userEvent.click(screen.getByRole("button", { name: "Día anterior" }));
    await waitFor(() => expect(renglon(/^Rivera/)).toHaveTextContent("56% de la meta"));
    expect(renglon(/^Todas las ciudades/)).toHaveTextContent("56% de la meta · campaña");
    expect(a.obtenerDia).toHaveBeenCalledWith("2026-10-20");

    await userEvent.click(screen.getByRole("button", { name: "Día siguiente" }));
    await waitFor(() => expect(renglon(/^Rivera/)).toHaveTextContent("62% de la meta"));
  });

  it("mientras carga otro día no queda la barra del anterior y, si falla, tampoco: se ve el aviso y «Reintentar»", async () => {
    const fallo: ResultadoTablero = { ok: false, causa: "sin-conexion" };
    await montar({ acciones: acciones(async () => fallo) });

    await userEvent.click(screen.getByRole("button", { name: "Día anterior" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar el día");
    expect(screen.queryByText(/de la meta/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeEnabled();
  });

  it("elegir una ciudad (con o sin barra) no cambia la barra de los renglones", async () => {
    await montar();

    await userEvent.click(renglon(/^Bella Unión/));

    expect(renglon(/^Bella Unión/)).toHaveAttribute("aria-pressed", "true");
    expect(renglon(/^Bella Unión/)).toHaveTextContent("48% de la meta");
    expect(within(screen.getByRole("region", { name: "Ciudades" })).getAllByText(/de la meta/)).toHaveLength(4);
  });

  it("texto ampliado y nombres largos: la barra y el texto siguen en su renglón, sin recortar el porcentaje", async () => {
    const base = await fuente.obtenerTablero();
    const largo = "Villa Constitución del Departamento de Artigas y alrededores rurales";
    await montar({
      tablero: { ...base, ciudades: base.ciudades.map((c, i) => ({ ...c, nombre: i === 0 ? largo : c.nombre, meta: { metaLibros: 1000, avanceLibros: 1234 } })), meta: { metaLibros: 1000, avanceLibros: 1234 } },
    });

    const fila = screen.getByRole("button", { name: new RegExp(`^${largo}`) });
    expect(fila).toHaveTextContent("123% de la meta");
    expect(within(fila).getByText("123% de la meta")).toBeVisible();
  });
});
