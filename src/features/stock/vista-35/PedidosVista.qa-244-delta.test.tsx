import { act, fireEvent, render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";

import type {
  AccionesPedidos,
  DatosDePedidos,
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
 * QA #244 (delta fc0a90d) · PE009 («otra coordinadora ya descontó») cierra la confirmación y vuelve a leer el pedido, y el aviso de
 * éxito de un pedido reemplaza al anterior del mismo pedido. Partimos de #210 en espera (deuda $U 16.900, faltan 2 por $U 3.960).
 */

const AHORA = new Date("2026-10-22T18:00:00-03:00");
const DECIDIDA = "2026-10-12T15:00:00-03:00";
const PE009 =
  "Ya se descontó lo que no llegó de este pedido y no se cambia. Si llegó después, la colportora lo confirma en su teléfono y vuelve a su deuda.";

type Pedido = { pedidoId: string; accion: "descontar" | "esperar" };
type Resultado = ResultadoDeAccion<DiferenciaResuelta>;

const yaDescontado: Resultado = {
  ok: false,
  causa: "rechazado",
  mensaje: PE009,
  yaDecidido: true,
};

function datosEnEspera(): DatosDePedidos {
  const datos = crearDatosDePedidosSimulados(AHORA);
  return {
    ...datos,
    pedidos: datos.pedidos.map((p): PedidoDeColportor =>
      p.numero === "#210"
        ? {
            ...p,
            decisionDeLaDiferencia: {
              decision: "EN_ESPERA",
              decididaEn: DECIDIDA,
            },
          }
        : p,
    ),
  };
}

/** El pedido como lo lee la base después de que la otra coordinadora descontó: descontado y con la deuda más baja. */
function comoQuedo(): PedidoDeColportor {
  const p = datosEnEspera().pedidos.find((x) => x.numero === "#210")!;
  return {
    ...p,
    decisionDeLaDiferencia: {
      decision: "DESCONTADA",
      decididaEn: AHORA.toISOString(),
    },
    montoDevueltoALaDeuda: 0,
    cuenta: { ...p.cuenta, deuda: p.cuenta.deuda - 3960 },
  };
}

function acciones(
  opciones: {
    responder?: (d: Pedido) => Promise<Resultado> | Resultado;
    releer?: AccionesPedidos["releerPedido"] | null;
  } = {},
) {
  const {
    responder = () => yaDescontado,
    releer = async () => ({ ok: true as const, valor: comoQuedo() }),
  } = opciones;
  const base = {
    decidir: vi.fn(async () => ({
      ok: false as const,
      causa: "sin-conexion" as const,
    })),
    decidirDiferencia: vi.fn(async (d: Pedido) => responder(d)),
  };
  const releerPedido = releer === null ? undefined : vi.fn(releer);
  return {
    ...base,
    ...(releerPedido ? { releerPedido } : {}),
  } as typeof base & {
    releerPedido?: ReturnType<typeof vi.fn>;
  } & AccionesPedidos;
}

const tocar = (el: HTMLElement) => act(async () => fireEvent.click(el));
const fila210 = () => screen.getByRole("button", { name: /^#210,/ });
const abrir210 = async () => {
  await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
  await tocar(fila210());
};
const descontar = () =>
  screen.getByRole("button", {
    name: /^Descontar lo que no llegó del pedido #210/,
  });
const hayDescontar = () =>
  screen.queryByRole("button", { name: /^Descontar lo que no llegó/ });
const hayConfirmar = () =>
  screen.queryByRole("button", { name: "Sí, descontar" });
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

afterEach(() => {
  reiniciarTrabajoPendiente();
  vi.restoreAllMocks();
});

describe("QA #244 delta · otra coordinadora ya descontó (PE009)", () => {
  it("cierra la confirmación, vuelve a leer el pedido una vez y lo muestra descontado con la deuda de la base, sin pedir recargar", async () => {
    const a = acciones();
    render(<PedidosVista datos={datosEnEspera()} acciones={a} />);
    await abrir210();
    await tocar(descontar());
    await tocar(confirmar());
    expect(a.decidirDiferencia).toHaveBeenCalledTimes(1);
    expect(a.releerPedido).toHaveBeenCalledExactlyOnceWith("pedido-210");
    expect(screen.getByRole("alert")).toHaveTextContent(PE009);
    expect(screen.getByRole("alert")).not.toHaveTextContent("Recargá");
    expect(hayConfirmar()).not.toBeInTheDocument();
    expect(hayDescontar()).not.toBeInTheDocument();
    expect(screen.getByText("$U 12.940")).toBeInTheDocument();
    expect(fila210().getAttribute("aria-label")).not.toMatch(
      /Esperando|Faltan/,
    );
    expect(hayTrabajoPendiente()).toBe(false);
    expect(document.activeElement).not.toBe(document.body);
  });

  it("doble toque en «Sí, descontar» con PE009: una sola decisión y una sola relectura", async () => {
    let terminar!: (r: Resultado) => void;
    const a = acciones({
      responder: () => new Promise<Resultado>((res) => (terminar = res)),
    });
    render(<PedidosVista datos={datosEnEspera()} acciones={a} />);
    await abrir210();
    await tocar(descontar());
    await tocar(confirmar());
    await tocar(confirmar());
    await act(async () => terminar(yaDescontado));
    expect(a.decidirDiferencia).toHaveBeenCalledTimes(1);
    expect(a.releerPedido).toHaveBeenCalledTimes(1);
  });

  it("mientras se vuelve a leer, el pedido cuenta como trabajo pendiente y los botones no mandan otra decisión", async () => {
    let leer!: (r: ResultadoDeAccion<PedidoDeColportor>) => void;
    const a = acciones({ releer: () => new Promise((res) => (leer = res)) });
    render(<PedidosVista datos={datosEnEspera()} acciones={a} />);
    await abrir210();
    await tocar(descontar());
    await tocar(confirmar());
    expect(hayTrabajoPendiente()).toBe(true);
    if (hayDescontar()) await tocar(descontar());
    await act(async () => leer({ ok: true, valor: comoQuedo() }));
    expect(a.decidirDiferencia).toHaveBeenCalledTimes(1);
    expect(hayTrabajoPendiente()).toBe(false);
  });

  it("si no se puede volver a leer (rechazo o excepción), el aviso pide recargar la lista y nada queda trabado", async () => {
    for (const releer of [
      async () => ({
        ok: false as const,
        causa: "rechazado" as const,
        mensaje: "No existe",
      }),
      async (): Promise<never> => Promise.reject(new Error("red")),
    ]) {
      const a = acciones({ releer });
      const { unmount } = render(
        <PedidosVista datos={datosEnEspera()} acciones={a} />,
      );
      await abrir210();
      await tocar(descontar());
      await tocar(confirmar());
      expect(screen.getByRole("alert")).toHaveTextContent(
        /Ya se descontó.*Recargá la lista para verlo\./,
      );
      expect(hayConfirmar()).not.toBeInTheDocument();
      expect(hayTrabajoPendiente()).toBe(false);
      expect(document.activeElement).not.toBe(document.body);
      unmount();
      reiniciarTrabajoPendiente();
    }
  });

  it("sin «releerPedido» en la fuente (la simulada) el aviso también pide recargar", async () => {
    const a = acciones({ releer: null });
    render(<PedidosVista datos={datosEnEspera()} acciones={a} />);
    await abrir210();
    await tocar(descontar());
    await tocar(confirmar());
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Recargá la lista para verlo\./,
    );
    expect(hayConfirmar()).not.toBeInTheDocument();
  });

  it("axe A/AA sin violaciones en el estado en que queda después de PE009 (con y sin relectura)", async () => {
    for (const releer of [undefined, null] as const) {
      const a = acciones(releer === null ? { releer: null } : {});
      const { container, unmount } = render(
        <PedidosVista datos={datosEnEspera()} acciones={a} />,
      );
      await abrir210();
      await tocar(descontar());
      await tocar(confirmar());
      expect(await violaciones(container)).toEqual([]);
      unmount();
      reiniciarTrabajoPendiente();
    }
  });
});

describe("QA #244 delta · el aviso de éxito de un pedido reemplaza al anterior", () => {
  it("«Esperar» y después «Descontar» dejan un solo aviso de éxito: el de lo descontado", async () => {
    let n = 0;
    const a = acciones({
      responder: (): Resultado => {
        n += 1;
        return n === 1
          ? {
              ok: true,
              valor: {
                pedidoId: "pedido-210",
                decision: "EN_ESPERA",
                decididaEn: AHORA.toISOString(),
                montoDescontado: 0,
              },
            }
          : {
              ok: true,
              valor: {
                pedidoId: "pedido-210",
                decision: "DESCONTADA",
                decididaEn: AHORA.toISOString(),
                montoDescontado: 3960,
              },
            };
      },
    });
    const datos = crearDatosDePedidosSimulados(AHORA);
    render(<PedidosVista datos={datos} acciones={a} />);
    await abrir210();
    await tocar(
      screen.getByRole("button", {
        name: /^Esperar lo que falta del pedido #210/,
      }),
    );
    expect(screen.getByRole("status")).toHaveTextContent("queda esperando");
    await tocar(descontar());
    await tocar(confirmar());
    const avisos = screen
      .getAllByRole("status")
      .filter((e) => e.id !== "__next-route-announcer__");
    expect(avisos.map((e) => e.textContent).join(" | ")).not.toMatch(
      /queda esperando/,
    );
    expect(avisos.map((e) => e.textContent).join(" | ")).toMatch(
      /Descontaste \$U 3\.960/,
    );
    expect(
      within(screen.getByRole("status")).getAllByText(
        /Descontaste|queda esperando/,
      ),
    ).toHaveLength(1);
  });
});
