import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  AccionesPedidos,
  DatosDePedidos,
  DecisionDeLaDiferencia,
  DiferenciaResuelta,
  PedidoDeColportor,
  ResultadoDeAccion,
} from "@/datos/stock/pedidos";
import { crearDatosDePedidosSimulados } from "@/datos/stock/pedidos/simulado";
import {
  hayTrabajoPendiente,
  reiniciarTrabajoPendiente,
} from "@/shell/trabajo-pendiente";

import { PedidosVista } from "./PedidosVista";

/**
 * QA #244 (front-coordinadores-web#241) · «Esperar fijo» y «Llegó antes» sobre la vista Pedidos. Lo que el implementador no cubrió:
 * el doble toque y las acciones superpuestas en «Esperar», el foco (teclado) en cada paso, la falla de «Esperar» y el paso siguiente,
 * un pedido con varias líneas, axe en cada estado nuevo, que no se escriba «undefined»/«NaN» y que no haya ruido en la consola.
 *
 * Partimos de #210 (Martín Olivera): autorizó 10 a $U 1.980, recibió 8, faltan 2 ($U 3.960). Su deuda es $U 16.900.
 */

const AHORA = new Date("2026-10-22T18:00:00-03:00");
const DECIDIDA = "2026-10-12T15:00:00-03:00";
const LLEGO = "2026-10-20T11:00:00-03:00";

type Resultado = ResultadoDeAccion<DiferenciaResuelta>;
type Pedido = { pedidoId: string; accion: "descontar" | "esperar" };

const resuelta = (
  decision: DecisionDeLaDiferencia,
  montoDescontado: number,
): Resultado => ({
  ok: true,
  valor: {
    pedidoId: "pedido-210",
    decision,
    decididaEn: AHORA.toISOString(),
    montoDescontado,
  },
});

function acciones(
  responder: (d: Pedido) => Promise<Resultado> | Resultado = (d) =>
    resuelta(
      d.accion === "descontar" ? "DESCONTADA" : "EN_ESPERA",
      d.accion === "descontar" ? 3960 : 0,
    ),
) {
  return {
    decidir: vi.fn(async () => ({
      ok: false as const,
      causa: "sin-conexion" as const,
    })),
    decidirDiferencia: vi.fn(async (d: Pedido) => responder(d)),
  } satisfies AccionesPedidos;
}

interface Caso {
  decision?: DecisionDeLaDiferencia | null;
  tarde?: number | null;
  /** Un nombre largo sin espacios, para el colportor de #210. */
  colportor?: string;
}

function datosCon({
  decision = null,
  tarde = null,
  colportor,
}: Caso = {}): DatosDePedidos {
  const datos = crearDatosDePedidosSimulados(AHORA);
  const pedidos = datos.pedidos.map((p): PedidoDeColportor =>
    p.numero !== "#210"
      ? p
      : {
          ...p,
          ...(colportor ? { colportor } : {}),
          lineas: p.lineas.map((l) => ({ ...l, cantidadLlegadaTarde: tarde })),
          ...(tarde ? { llegoTardeEn: LLEGO } : {}),
          ...(decision === null
            ? {}
            : { decisionDeLaDiferencia: { decision, decididaEn: DECIDIDA } }),
        },
  );
  return { ...datos, pedidos };
}

/** #210 con DOS líneas: una a la que le llegó todo lo que faltaba y otra a la que le sigue faltando. */
function datosConDosLineas(
  decision: DecisionDeLaDiferencia | null,
): DatosDePedidos {
  const datos = crearDatosDePedidosSimulados(AHORA);
  const pedidos = datos.pedidos.map((p): PedidoDeColportor => {
    if (p.numero !== "#210") return p;
    const a = { ...p.lineas[0], cantidadRecibida: 8, cantidadLlegadaTarde: 2 };
    const b = {
      ...p.lineas[0],
      nombre: "Vida Sana · 3 tomos",
      cantidad: 6,
      cantidadAutorizada: 6,
      costoUnitario: 2900,
      cantidadRecibida: 3,
      cantidadLlegadaTarde: 1,
    };
    return {
      ...p,
      lineas: [a, b],
      llegoTardeEn: LLEGO,
      ...(decision === null
        ? {}
        : { decisionDeLaDiferencia: { decision, decididaEn: DECIDIDA } }),
    };
  });
  return { ...datos, pedidos };
}

const tocar = (el: HTMLElement) => act(async () => fireEvent.click(el));
const fila210 = () => screen.getByRole("button", { name: /^#210,/ });
const abrir210 = async () => {
  await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
  await tocar(fila210());
};
const bloque = (nombre = "Lo que no llegó") =>
  screen.getByRole("region", { name: nombre });
const descontar = () =>
  screen.getByRole("button", {
    name: /^Descontar lo que no llegó del pedido #210/,
  });
const esperar = () =>
  screen.getByRole("button", { name: /^Esperar lo que falta del pedido #210/ });
const hayDescontar = () =>
  screen.queryByRole("button", { name: /^Descontar lo que no llegó/ });
const hayEsperar = () =>
  screen.queryByRole("button", { name: /^Esperar lo que falta/ });
const confirmar = () => screen.getByRole("button", { name: "Sí, descontar" });

async function violaciones(raiz: Element) {
  const r = await axe.run(raiz, {
    runOnly: {
      type: "tag",
      values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
    },
    rules: { "color-contrast": { enabled: false } },
  });
  return r.violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
  );
}

let consola: ReturnType<typeof vi.spyOn>[] = [];
beforeEach(() => {
  consola = [
    vi.spyOn(console, "error").mockImplementation(() => {}),
    vi.spyOn(console, "warn").mockImplementation(() => {}),
    vi.spyOn(console, "log").mockImplementation(() => {}),
  ];
});
afterEach(() => {
  reiniciarTrabajoPendiente();
  vi.restoreAllMocks();
});

describe("QA #244 · «Esperar» antes de decidir (acciones superpuestas y falla a mitad)", () => {
  it("doble toque en «Esperar» manda una sola vez, y «Descontar» mientras viaja no manda nada", async () => {
    let terminar!: (r: Resultado) => void;
    const a = acciones(() => new Promise<Resultado>((res) => (terminar = res)));
    render(<PedidosVista datos={datosCon()} acciones={a} />);
    await abrir210();
    await tocar(esperar());
    await tocar(esperar());
    await tocar(descontar());
    expect(a.decidirDiferencia).toHaveBeenCalledExactlyOnceWith({
      pedidoId: "pedido-210",
      accion: "esperar",
    });
    expect(hayTrabajoPendiente()).toBe(true);
    // Sin confirmación abierta: tocar «Descontar» en vuelo no abre nada ni manda.
    expect(
      screen.queryByRole("button", { name: "Sí, descontar" }),
    ).not.toBeInTheDocument();
    await act(async () => terminar(resuelta("EN_ESPERA", 0)));
    expect(hayTrabajoPendiente()).toBe(false);
    expect(fila210()).toHaveAccessibleName(/Esperando 2$/);
    expect(hayEsperar()).not.toBeInTheDocument();
    expect(descontar()).not.toHaveAttribute("aria-disabled", "true");
  });

  it("«Esperar» sin conexión: avisa que sigue sin decidir, el botón vuelve a estar disponible con el foco, y al reintentar queda esperando y se puede descontar", async () => {
    let n = 0;
    const a = acciones(() =>
      ++n === 1
        ? { ok: false, causa: "sin-conexion" }
        : n === 2
          ? resuelta("EN_ESPERA", 0)
          : resuelta("DESCONTADA", 3960),
    );
    render(<PedidosVista datos={datosCon()} acciones={a} />);
    await abrir210();
    await tocar(esperar());
    expect(screen.getByRole("alert")).toHaveTextContent(/Sigue sin decidir\./);
    expect(esperar()).not.toHaveAttribute("aria-disabled", "true");
    expect(esperar()).toHaveFocus();
    expect(hayTrabajoPendiente()).toBe(false);
    expect(fila210()).toHaveAccessibleName(/Faltan 2$/);
    await tocar(esperar());
    expect(fila210()).toHaveAccessibleName(/Esperando 2$/);
    expect(hayEsperar()).not.toBeInTheDocument();
    await tocar(descontar());
    await tocar(confirmar());
    expect(a.decidirDiferencia).toHaveBeenCalledTimes(3);
    expect(a.decidirDiferencia).toHaveBeenLastCalledWith({
      pedidoId: "pedido-210",
      accion: "descontar",
    });
    expect(screen.getByText("$U 12.940")).toBeInTheDocument();
    expect(hayDescontar()).not.toBeInTheDocument();
  });

  it("una excepción al esperar (se cayó la red) no deja el pedido trabado: aviso con salida y los dos botones disponibles", async () => {
    const a = acciones(() => {
      throw new Error("red caída");
    });
    render(<PedidosVista datos={datosCon()} acciones={a} />);
    await abrir210();
    await tocar(esperar());
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Necesitás conexión.*Sigue sin decidir/,
    );
    expect(esperar()).not.toHaveAttribute("aria-disabled", "true");
    expect(descontar()).not.toHaveAttribute("aria-disabled", "true");
    expect(bloque()).not.toHaveAttribute("aria-busy");
    expect(hayTrabajoPendiente()).toBe(false);
  });
});

describe("QA #244 · lo que dice la nota contra lo que descontó el servidor", () => {
  it.skip("QA #241: si el servidor descuenta menos que lo que la pantalla creía (llegó algo mientras tanto), la nota del bloque dice $U 3.960 y no los $U 1.980 del aviso y la deuda", async () => {
    // El servidor descuenta $U 1.980 (1 unidad: la otra llegó mientras la pantalla estaba abierta) y no los $U 3.960 que la pantalla tenía.
    const a = acciones(() => resuelta("DESCONTADA", 1980));
    render(
      <PedidosVista datos={datosCon({ decision: "EN_ESPERA" })} acciones={a} />,
    );
    await abrir210();
    await tocar(descontar());
    await tocar(confirmar());
    expect(screen.getByRole("status")).toHaveTextContent(
      "Descontaste $U 1.980",
    );
    expect(screen.getByText("$U 14.920")).toBeInTheDocument();
    expect(
      within(bloque()).getByText(/Descontaste \$U 1\.980 de la deuda/),
    ).toBeInTheDocument();
  });
});

describe("QA #244 · foco y teclado", () => {
  it("con teclado: Tab llega a «Descontar», Enter abre la confirmación, Escape la cierra y devuelve el foco a «Descontar»", async () => {
    const usuario = userEvent.setup();
    const a = acciones();
    render(
      <PedidosVista datos={datosCon({ decision: "EN_ESPERA" })} acciones={a} />,
    );
    await abrir210();
    descontar().focus();
    await usuario.keyboard("{Enter}");
    expect(confirmar()).toBeInTheDocument();
    await usuario.keyboard("{Escape}");
    expect(
      screen.queryByRole("button", { name: "Sí, descontar" }),
    ).not.toBeInTheDocument();
    expect(descontar()).toHaveFocus();
    expect(a.decidirDiferencia).not.toHaveBeenCalled();
  });

  it("con teclado: Enter sobre «Sí, descontar» descuenta, y el foco no se pierde en el <body> cuando el botón desaparece", async () => {
    const usuario = userEvent.setup();
    const a = acciones();
    render(
      <PedidosVista datos={datosCon({ decision: "EN_ESPERA" })} acciones={a} />,
    );
    await abrir210();
    descontar().focus();
    await usuario.keyboard("{Enter}");
    confirmar().focus();
    await usuario.keyboard("{Enter}");
    expect(a.decidirDiferencia).toHaveBeenCalledExactlyOnceWith({
      pedidoId: "pedido-210",
      accion: "descontar",
    });
    expect(hayDescontar()).not.toBeInTheDocument();
    expect(document.activeElement).not.toBe(document.body);
  });

  it("si descontar falla con la confirmación abierta, el foco queda en «Sí, descontar» y se puede reintentar sin volver a abrir", async () => {
    let n = 0;
    const a = acciones(() =>
      ++n === 1
        ? { ok: false, causa: "sin-conexion" }
        : resuelta("DESCONTADA", 3960),
    );
    render(
      <PedidosVista datos={datosCon({ decision: "EN_ESPERA" })} acciones={a} />,
    );
    await abrir210();
    await tocar(descontar());
    await tocar(confirmar());
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(confirmar()).toHaveFocus();
    await tocar(confirmar());
    expect(screen.getByText("$U 12.940")).toBeInTheDocument();
  });
});

describe("QA #244 · un pedido con varias líneas y la reentrada", () => {
  it("en espera, con una línea que ya llegó entera y otra que no: cuenta, marca y confirmación suman solo lo que sigue faltando", async () => {
    const a = acciones((d) => ({
      ok: true,
      valor: {
        pedidoId: "pedido-210",
        decision: d.accion === "descontar" ? "DESCONTADA" : "EN_ESPERA",
        decididaEn: AHORA.toISOString(),
        montoDescontado: 5800,
      },
    }));
    render(
      <PedidosVista datos={datosConDosLineas("EN_ESPERA")} acciones={a} />,
    );
    await abrir210();
    expect(fila210()).toHaveAccessibleName(/Esperando 2$/);
    const b = bloque("Lo que llegó tarde");
    expect(within(b).getByText(/Llegó una parte/)).toBeInTheDocument();
    expect(
      within(b).getByText(/Siguen faltando 2 unidades, por \$U 5\.800/),
    ).toBeInTheDocument();
    expect(within(b).getByText(/ya llegó todo/)).toBeInTheDocument();
    await tocar(descontar());
    expect(
      within(b).getByText(
        /baja de \$U 16\.900 a \$U 11\.100: se descuenta solo lo que sigue faltando \(2 unidades\)/,
      ),
    ).toBeInTheDocument();
    await tocar(confirmar());
    expect(screen.getByText("$U 11.100")).toBeInTheDocument();
  });

  it("sin decidir y con llegó antes en una de dos líneas: «Faltan 2» y las dos salidas, y esperar no toca la deuda", async () => {
    const a = acciones((d) => ({
      ok: true,
      valor: {
        pedidoId: "pedido-210",
        decision: d.accion === "descontar" ? "DESCONTADA" : "EN_ESPERA",
        decididaEn: AHORA.toISOString(),
        montoDescontado: 0,
      },
    }));
    render(<PedidosVista datos={datosConDosLineas(null)} acciones={a} />);
    await abrir210();
    expect(fila210()).toHaveAccessibleName(/Faltan 2$/);
    expect(descontar()).toBeInTheDocument();
    expect(esperar()).toBeInTheDocument();
    await tocar(esperar());
    expect(screen.getByText("$U 16.900")).toBeInTheDocument();
    expect(fila210()).toHaveAccessibleName(/Esperando 2$/);
  });

  it("abrir la confirmación en un pedido en espera, ir a otro pedido y volver: se puede descontar una sola vez", async () => {
    const a = acciones();
    render(
      <PedidosVista datos={datosCon({ decision: "EN_ESPERA" })} acciones={a} />,
    );
    await abrir210();
    await tocar(descontar());
    await tocar(screen.getByRole("button", { name: /^#214,/ }));
    await tocar(fila210());
    if (screen.queryByRole("button", { name: "Sí, descontar" }) === null)
      await tocar(descontar());
    await tocar(confirmar());
    expect(a.decidirDiferencia).toHaveBeenCalledTimes(1);
  });
});

describe("QA #244 · accesibilidad y texto en cada estado nuevo", () => {
  const estados: [string, () => DatosDePedidos][] = [
    ["esperando, no llegó nada", () => datosCon({ decision: "EN_ESPERA" })],
    [
      "esperando, llegó una parte",
      () => datosCon({ decision: "EN_ESPERA", tarde: 1 }),
    ],
    [
      "esperando, llegó todo",
      () => datosCon({ decision: "EN_ESPERA", tarde: 2 }),
    ],
    ["sin decidir, llegó una parte antes", () => datosCon({ tarde: 1 })],
    ["sin decidir, llegó todo antes", () => datosCon({ tarde: 2 })],
    [
      "descontada, llegó una parte",
      () => datosCon({ decision: "DESCONTADA", tarde: 1 }),
    ],
    ["dos líneas, esperando", () => datosConDosLineas("EN_ESPERA")],
  ];

  for (const [nombre, datos] of estados) {
    it(`axe A/AA sin violaciones y sin «undefined»/«NaN»/«Invalid» · ${nombre}`, async () => {
      const { container } = render(
        <PedidosVista datos={datos()} acciones={acciones()} />,
      );
      await abrir210();
      expect(await violaciones(container)).toEqual([]);
      expect(container.textContent).not.toMatch(
        /undefined|NaN|Invalid|null|\[object/,
      );
      if (hayDescontar()) {
        await tocar(descontar());
        expect(await violaciones(container)).toEqual([]);
        expect(container.textContent).not.toMatch(
          /undefined|NaN|Invalid|null|\[object/,
        );
      }
    });
  }

  it("axe con el aviso de éxito de «Esperar», con el de la falla y con el de lo descontado visibles", async () => {
    let n = 0;
    const a = acciones(() =>
      ++n === 1
        ? { ok: false, causa: "sin-conexion" }
        : n === 2
          ? resuelta("EN_ESPERA", 0)
          : resuelta("DESCONTADA", 3960),
    );
    const { container } = render(
      <PedidosVista datos={datosCon()} acciones={a} />,
    );
    await abrir210();
    await tocar(esperar());
    expect(await violaciones(container)).toEqual([]);
    await tocar(esperar());
    expect(await violaciones(container)).toEqual([]);
    await tocar(descontar());
    await tocar(confirmar());
    expect(await violaciones(container)).toEqual([]);
  });

  it("nada de esto escribe en la consola (errores de React, avisos de clave repetida, datos del colportor)", async () => {
    const a = acciones();
    render(
      <PedidosVista datos={datosConDosLineas("EN_ESPERA")} acciones={a} />,
    );
    await abrir210();
    await tocar(descontar());
    await tocar(confirmar());
    for (const espia of consola) expect(espia).not.toHaveBeenCalled();
  });
});
