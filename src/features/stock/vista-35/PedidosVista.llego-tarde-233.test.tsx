import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AccionesPedidos, DatosDePedidos, DecisionDeLaDiferencia, PedidoDeColportor } from "@/datos/stock/pedidos";
import { crearDatosDePedidosSimulados } from "@/datos/stock/pedidos/simulado";
import { reiniciarTrabajoPendiente } from "@/shell/trabajo-pendiente";

import { PedidosVista } from "./PedidosVista";

/**
 * #233 · lo que llegó tarde (decisión de Cristian, 02/12, «Llegó tarde»): la colportora confirma desde el teléfono lo que llegó de
 * la diferencia que la coordinadora dejó en espera o descontó, y el panel muestra la diferencia cerrada («Llegó», con la fecha) o,
 * si llegó una parte, lo que sigue faltando. El canvas aprobado no lo dibuja: se arma con el bloque de «Lo que no llegó» (#227).
 *
 * Partimos de #210 (Martín Olivera): autorizó 10 de «El Deseado de Todas las Gentes» a $U 1.980, recibió 8 y faltan 2 ($U 3.960).
 */

const AHORA = new Date("2026-10-22T18:00:00-03:00");
const DECIDIDA = "2026-10-12T15:00:00-03:00";
const LLEGO = "2026-10-20T11:00:00-03:00";

const acciones = { decidir: vi.fn(async () => ({ ok: false as const, causa: "sin-conexion" as const })), decidirDiferencia: vi.fn() } satisfies AccionesPedidos;

interface Caso {
  decision?: DecisionDeLaDiferencia | null;
  tarde?: number | null;
  llegoTardeEn?: string | null;
  decididaEn?: string | null;
}

/** Los datos simulados con #210 en el punto que pide el caso. */
function datosCon({ decision = "EN_ESPERA", tarde = null, llegoTardeEn = LLEGO, decididaEn = DECIDIDA }: Caso): DatosDePedidos {
  const datos = crearDatosDePedidosSimulados(AHORA);
  const pedidos = datos.pedidos.map(
    (p): PedidoDeColportor =>
      p.numero !== "#210"
        ? p
        : {
            ...p,
            lineas: p.lineas.map((l) => ({ ...l, cantidadLlegadaTarde: tarde })),
            llegoTardeEn,
            ...(decision === null ? {} : { decisionDeLaDiferencia: { decision, decididaEn } }),
          },
  );
  return { ...datos, pedidos };
}

function montar(caso: Caso) {
  return render(<PedidosVista datos={datosCon(caso)} acciones={acciones} />);
}

const tocar = (el: HTMLElement) => act(async () => fireEvent.click(el));
const fila210 = () => screen.getByRole("button", { name: /^#210,/ });
const abrir210 = async () => {
  await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
  await tocar(fila210());
};
const bloque = (nombre: string) => screen.getByRole("region", { name: nombre });

afterEach(() => {
  reiniciarTrabajoPendiente();
  vi.clearAllMocks();
});

describe("esperaba lo que faltaba y llegó todo", () => {
  it("la bandeja lo marca «Llegó» y ya no «Esperando»", async () => {
    montar({ decision: "EN_ESPERA", tarde: 2 });
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila210()).toHaveAccessibleName(/Recibido, Llegó$/);
  });

  it("el detalle lo ve como «Llegó», con la fecha, sin botones y con la deuda como estaba", async () => {
    montar({ decision: "EN_ESPERA", tarde: 2 });
    await abrir210();
    const b = within(bloque("Lo que llegó tarde"));
    expect(b.getByText("LLEGÓ")).toBeInTheDocument();
    expect(b.getByText(/^Llegó el 20\/10 lo que faltaba: Martín confirmó 2 unidades, por \$U 3\.960\./)).toBeInTheDocument();
    expect(b.getByText("El Deseado de Todas las Gentes: llegaron 8 de 10 · después llegaron 2 · ya llegó todo")).toBeInTheDocument();
    expect(b.getByText(/Lo que dejaste esperando el .* ya llegó\. La deuda de Martín no cambia: ya estaba cargada\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Descontar lo que no llegó/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Esperar lo que falta/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Lo que no llegó" })).not.toBeInTheDocument();
    expect(screen.getByText("$U 16.900")).toBeInTheDocument(); // «Deuda actual»: la que manda la fuente, sin tocar
  });
});

describe("esperaba y llegó una parte", () => {
  it("sigue esperando solo lo que falta, y lo dice", async () => {
    montar({ decision: "EN_ESPERA", tarde: 1 });
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila210()).toHaveAccessibleName(/Recibido, Esperando 1$/);
    await tocar(fila210());
    const b = within(bloque("Lo que llegó tarde"));
    expect(b.getByText("LLEGÓ UNA PARTE")).toBeInTheDocument();
    expect(b.getByText(/Llegó una parte el 20\/10: Martín confirmó 1 de las 2 unidades que no habían llegado\. Siguen faltando 1 unidad, por \$U 1\.980\./)).toBeInTheDocument();
    expect(b.getByText("El Deseado de Todas las Gentes: llegaron 8 de 10 · después llegaron 1 · siguen faltando 1")).toBeInTheDocument();
    expect(b.getByText(/Seguís esperando lo que falta \(1 unidad\)/)).toBeInTheDocument();
  });
});

describe("estaba descontada: el descuento no se borra", () => {
  it("si llegó todo, la bandeja dice «Llegó» y el detalle muestra el descuento y el movimiento que la devuelve a la deuda", async () => {
    montar({ decision: "DESCONTADA", tarde: 2 });
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila210()).toHaveAccessibleName(/Recibido, Llegó$/);
    await tocar(fila210());
    const b = within(bloque("Lo que llegó tarde"));
    expect(b.getByText(/El descuento de \$U 3\.960 del 12\/10 sigue en el registro\. Al llegar, la deuda de Martín volvió a subir \$U 3\.960, con su propio movimiento\./)).toBeInTheDocument();
  });

  it("si llegó una parte, vuelve a la deuda solo esa parte y lo que sigue faltando queda descontado, sin marca en la bandeja", async () => {
    montar({ decision: "DESCONTADA", tarde: 1 });
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila210()).toHaveAccessibleName(/Recibido$/);
    await tocar(fila210());
    const b = within(bloque("Lo que llegó tarde"));
    expect(b.getByText(/El descuento de \$U 3\.960 del 12\/10 sigue en el registro\. Al llegar una parte, la deuda de Martín volvió a subir \$U 1\.980, con su propio movimiento\. Lo que sigue faltando \(\$U 1\.980\) queda descontado\./)).toBeInTheDocument();
  });
});

describe("casos límite", () => {
  it("sin decisión y sin nada que llegó, sigue «Faltan 2» con sus dos salidas", async () => {
    montar({ decision: null, tarde: null });
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila210()).toHaveAccessibleName(/Recibido, Faltan 2$/);
    await tocar(fila210());
    expect(within(bloque("Lo que no llegó")).getByText("LO QUE NO LLEGÓ")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Descontar lo que no llegó del pedido #210/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Esperar lo que falta del pedido #210/ })).toBeInTheDocument();
  });

  it("lo que llegó tarde no pasa de lo que faltó, y un dato en cero o vacío no cambia nada", async () => {
    const { unmount } = montar({ decision: "EN_ESPERA", tarde: 99 });
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila210()).toHaveAccessibleName(/Recibido, Llegó$/);
    unmount();
    for (const tarde of [0, null, -3]) {
      const r = montar({ decision: "EN_ESPERA", tarde });
      await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
      expect(fila210()).toHaveAccessibleName(/Recibido, Esperando 2$/);
      await tocar(fila210());
      expect(within(bloque("Lo que no llegó")).getByText(/Dejaste el pedido esperando lo que falta por llegar \(2 unidades\)/)).toBeInTheDocument();
      r.unmount();
    }
  });

  it("si la fuente no trae la fecha de lo que llegó, no inventa ninguna", async () => {
    montar({ decision: "EN_ESPERA", tarde: 2, llegoTardeEn: null, decididaEn: null });
    await abrir210();
    const b = within(bloque("Lo que llegó tarde"));
    expect(b.getByText("Llegó lo que faltaba: Martín confirmó 2 unidades, por $U 3.960. Martín confirmó que le llegaron 8 de las 10 unidades que autorizaste. No llegaron 2 unidades, por $U 3.960.")).toBeInTheDocument();
    expect(b.getByText("Lo que dejaste esperando ya llegó. La deuda de Martín no cambia: ya estaba cargada.")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Lo que llegó tarde" }).textContent).not.toMatch(/undefined|null|NaN/);
  });

  it("volver atrás y reentrar: abrir otro pedido y volver a #210 lo sigue mostrando cerrado", async () => {
    montar({ decision: "EN_ESPERA", tarde: 2 });
    await abrir210();
    await tocar(screen.getByRole("button", { name: /^#214,/ }));
    expect(screen.queryByRole("region", { name: "Lo que llegó tarde" })).not.toBeInTheDocument();
    await tocar(fila210());
    expect(bloque("Lo que llegó tarde")).toBeInTheDocument();
    expect(within(bloque("Lo que llegó tarde")).getByText("LLEGÓ")).toBeInTheDocument();
  });

  it("varios productos y nombres largos: cada línea dice lo suyo y el texto parte en lugar de desbordar", async () => {
    const largo = "Edición ilustrada de «El Deseado de Todas las Gentes» con estudio bíblico completo y comentarios al margen para toda la familia";
    const datos = crearDatosDePedidosSimulados(AHORA);
    const pedidos = datos.pedidos.map(
      (p): PedidoDeColportor =>
        p.numero !== "#210"
          ? p
          : {
              ...p,
              llegoTardeEn: LLEGO,
              decisionDeLaDiferencia: { decision: "EN_ESPERA", decididaEn: DECIDIDA },
              lineas: [
                { nombre: largo, cantidad: 10, costoUnitario: 1980, cantidadRecibida: 8, cantidadLlegadaTarde: 2 },
                { nombre: "Revista Salud y Hogar", cantidad: 40, costoUnitario: 190, cantidadRecibida: 30, cantidadLlegadaTarde: 4 },
                { nombre: "Historias para Niños", cantidad: 5, costoUnitario: 1650, cantidadRecibida: 5 },
              ],
            },
    );
    render(<PedidosVista datos={{ ...datos, pedidos }} acciones={acciones} />);
    await abrir210();
    const b = within(bloque("Lo que llegó tarde"));
    expect(b.getByText(`${largo}: llegaron 8 de 10 · después llegaron 2 · ya llegó todo`)).toHaveClass("wrap-anywhere");
    expect(b.getByText("Revista Salud y Hogar: llegaron 30 de 40 · después llegaron 4 · siguen faltando 6")).toBeInTheDocument();
    expect(b.queryByText(/Historias para Niños/)).not.toBeInTheDocument();
    expect(b.getByText("LLEGÓ UNA PARTE")).toBeInTheDocument();
    expect(fila210()).toHaveAccessibleName(/Recibido, Esperando 6$/);
  });

  it("el que nunca se decidió y el que recibió todo siguen como antes", async () => {
    montar({ decision: null, tarde: null });
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila210()).toHaveAccessibleName(/Recibido, Faltan 2$/);
    expect(screen.getByRole("button", { name: /^#214,/ })).toHaveAccessibleName(/Recibido$/);
  });
});
