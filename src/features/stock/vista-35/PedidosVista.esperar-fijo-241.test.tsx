import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AccionesPedidos, DatosDePedidos, DecisionDeLaDiferencia, DiferenciaResuelta, PedidoDeColportor, ResultadoDeAccion } from "@/datos/stock/pedidos";
import { crearAccionesSimuladas, crearDatosDePedidosSimulados } from "@/datos/stock/pedidos/simulado";
import { hayTrabajoPendiente, reiniciarTrabajoPendiente } from "@/shell/trabajo-pendiente";

import { PedidosConAcciones } from "./PedidosConAcciones";
import { PedidosVista } from "./PedidosVista";

/**
 * #241 · «Esperar fijo» y «Llegó antes» (decisiones de Cristian, 03/12):
 * - con la diferencia en espera, el bloque «Lo que no llegó» sigue ofreciendo «Descontar lo que no llegó» (con la misma confirmación)
 *   hasta que se descuente o llegue todo, y descuenta solo lo que sigue faltando;
 * - si la colportora confirmó lo que llegó antes de que la coordinadora decidiera, el bloque y la marca «Faltan N» cuentan solo lo que
 *   sigue faltando; si llegó todo, no hay botones ni marca.
 * El canvas aprobado no dibuja estos estados: se arman con el bloque de «Lo que no llegó» (#227).
 *
 * Partimos de #210 (Martín Olivera): autorizó 10 de «El Deseado de Todas las Gentes» a $U 1.980, recibió 8 y faltan 2 ($U 3.960).
 * Su deuda es $U 16.900.
 */

const AHORA = new Date("2026-10-22T18:00:00-03:00");
const DECIDIDA = "2026-10-12T15:00:00-03:00";
const LLEGO = "2026-10-20T11:00:00-03:00";

type Resultado = ResultadoDeAccion<DiferenciaResuelta>;

const resuelta = (decision: DecisionDeLaDiferencia, montoDescontado: number, pedidoId = "pedido-210"): Resultado => ({
  ok: true,
  valor: { pedidoId, decision, decididaEn: AHORA.toISOString(), montoDescontado },
});

function acciones(responder: (d: { pedidoId: string; accion: "descontar" | "esperar" }) => Promise<Resultado> | Resultado = (d) =>
  resuelta(d.accion === "descontar" ? "DESCONTADA" : "EN_ESPERA", d.accion === "descontar" ? 3960 : 0, d.pedidoId)) {
  return {
    decidir: vi.fn(async () => ({ ok: false as const, causa: "sin-conexion" as const })),
    decidirDiferencia: vi.fn(async (d: { pedidoId: string; accion: "descontar" | "esperar" }) => responder(d)),
  } satisfies AccionesPedidos;
}

interface Caso {
  decision?: DecisionDeLaDiferencia | null;
  tarde?: number | null;
  montoDevuelto?: number;
}

/** Los datos simulados con #210 en el punto que pide el caso. */
function datosCon({ decision = "EN_ESPERA", tarde = null, montoDevuelto }: Caso = {}): DatosDePedidos {
  const datos = crearDatosDePedidosSimulados(AHORA);
  const pedidos = datos.pedidos.map(
    (p): PedidoDeColportor =>
      p.numero !== "#210"
        ? p
        : {
            ...p,
            lineas: p.lineas.map((l) => ({ ...l, cantidadLlegadaTarde: tarde })),
            ...(tarde ? { llegoTardeEn: LLEGO } : {}),
            ...(montoDevuelto === undefined ? {} : { montoDevueltoALaDeuda: montoDevuelto }),
            ...(decision === null ? {} : { decisionDeLaDiferencia: { decision, decididaEn: DECIDIDA } }),
          },
  );
  return { ...datos, pedidos };
}

const tocar = (el: HTMLElement) => act(async () => fireEvent.click(el));
const fila210 = () => screen.getByRole("button", { name: /^#210,/ });
const abrir210 = async () => {
  await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
  await tocar(fila210());
};
const bloque = (nombre = "Lo que no llegó") => screen.getByRole("region", { name: nombre });
const descontar = (numero = "#210") => screen.getByRole("button", { name: new RegExp(`^Descontar lo que no llegó del pedido ${numero}`) });
const hayDescontar = () => screen.queryByRole("button", { name: /^Descontar lo que no llegó/ });
const hayEsperar = () => screen.queryByRole("button", { name: /^Esperar lo que falta/ });
const confirmar = () => screen.getByRole("button", { name: "Sí, descontar" });

afterEach(() => {
  reiniciarTrabajoPendiente();
  vi.clearAllMocks();
});

describe("esperaba y no llegó nada: sigue pudiendo descontar", () => {
  it("el bloque ofrece solo «Descontar» (ya espera), la marca «Esperando 2» queda y la deuda no cambia", async () => {
    render(<PedidosVista datos={datosCon()} acciones={acciones()} />);
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila210()).toHaveAccessibleName(/Recibido, Esperando 2$/);
    await tocar(fila210());
    expect(descontar()).toBeInTheDocument();
    expect(hayEsperar()).not.toBeInTheDocument();
    expect(within(bloque()).getByText(/Dejaste el pedido esperando lo que falta por llegar \(2 unidades\) el 12\/10\. La deuda de Martín sigue como estaba\. Si no llega, podés descontarlo de la deuda\./)).toBeInTheDocument();
    expect(screen.getByText("$U 16.900")).toBeInTheDocument();
  });

  it("descontar pide confirmar en el lugar, dice cuánto baja la deuda y, al confirmar, descuenta y saca la marca y los botones", async () => {
    const a = acciones();
    render(<PedidosVista datos={datosCon()} acciones={a} />);
    await abrir210();
    await tocar(descontar());
    expect(a.decidirDiferencia).not.toHaveBeenCalled();
    expect(within(bloque()).getByText("La deuda de Martín baja de $U 16.900 a $U 12.940 y queda en el registro con tu nombre y la fecha. Después no se cambia.")).toBeInTheDocument();
    await tocar(confirmar());
    expect(a.decidirDiferencia).toHaveBeenCalledExactlyOnceWith({ pedidoId: "pedido-210", accion: "descontar" });
    expect(screen.getByRole("status")).toHaveTextContent("Descontaste $U 3.960 de la deuda de Martín por lo que no llegó del pedido #210. Quedó en el registro.");
    expect(screen.getByText("$U 12.940")).toBeInTheDocument();
    expect(within(bloque()).getByText(/Descontaste \$U 3\.960 de la deuda de Martín el \d\d\/\d\d\. Quedó en el registro\./)).toBeInTheDocument();
    expect(hayDescontar()).not.toBeInTheDocument();
    expect(fila210().getAttribute("aria-label")).not.toMatch(/Esperando|Faltan/);
    expect(hayTrabajoPendiente()).toBe(false);
  });

  it("cancelar la confirmación no manda nada y deja el pedido esperando", async () => {
    const a = acciones();
    render(<PedidosVista datos={datosCon()} acciones={a} />);
    await abrir210();
    await tocar(descontar());
    await tocar(screen.getByRole("button", { name: "Cancelar" }));
    expect(a.decidirDiferencia).not.toHaveBeenCalled();
    expect(descontar()).toHaveFocus();
    expect(fila210()).toHaveAccessibleName(/Esperando 2$/);
  });

  it("doble toque en confirmar manda una sola vez; si falla, vuelve a poder confirmarse y el pedido sigue esperando", async () => {
    let terminar!: (r: Resultado) => void;
    const a = acciones(() => new Promise<Resultado>((res) => (terminar = res)));
    render(<PedidosVista datos={datosCon()} acciones={a} />);
    await abrir210();
    await tocar(descontar());
    await tocar(confirmar());
    await tocar(confirmar());
    expect(a.decidirDiferencia).toHaveBeenCalledTimes(1);
    expect(hayTrabajoPendiente()).toBe(true);
    await act(async () => terminar({ ok: false, causa: "sin-conexion" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Necesitás conexión para descontar lo que no llegó del pedido #210. Revisá la conexión y probá de nuevo. Sigue sin decidir.");
    expect(confirmar()).not.toHaveAttribute("aria-disabled", "true");
    expect(confirmar()).toHaveFocus();
    expect(hayTrabajoPendiente()).toBe(false);
    expect(screen.getByText("$U 16.900")).toBeInTheDocument();
    expect(fila210()).toHaveAccessibleName(/Esperando 2$/);
  });

  it("si la base lanza una excepción (se cayó la red a mitad de la acción) el control no queda trabado", async () => {
    const a = acciones(() => Promise.reject(new Error("sin red")));
    render(<PedidosVista datos={datosCon()} acciones={a} />);
    await abrir210();
    await tocar(descontar());
    await tocar(confirmar());
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(confirmar()).not.toHaveAttribute("aria-disabled", "true");
    expect(hayTrabajoPendiente()).toBe(false);
  });

  it("la otra coordinadora ya descontó (PE009): se cierra la confirmación, se vuelve a leer el pedido y se ve como quedó", async () => {
    const mensaje = "Ya se descontó lo que no llegó de este pedido y no se cambia. Si llegó después, la colportora lo confirma en su teléfono y vuelve a su deuda.";
    const descontado = datosCon({ decision: "DESCONTADA" }).pedidos.find((p) => p.numero === "#210")!;
    const a = {
      ...acciones(() => ({ ok: false, causa: "rechazado", yaDecidido: true, mensaje })),
      releerPedido: vi.fn(async () => ({ ok: true as const, valor: { ...descontado, cuenta: { ...descontado.cuenta, deuda: 12_940 } } })),
    };
    render(<PedidosVista datos={datosCon()} acciones={a} />);
    await abrir210();
    await tocar(descontar());
    await tocar(confirmar());
    expect(a.decidirDiferencia).toHaveBeenCalledTimes(1);
    expect(a.releerPedido).toHaveBeenCalledExactlyOnceWith("pedido-210");
    expect(screen.getByRole("alert")).toHaveTextContent(mensaje);
    expect(screen.getByRole("alert")).not.toHaveTextContent("Recargá la lista");
    expect(screen.queryByRole("button", { name: "Sí, descontar" })).not.toBeInTheDocument();
    expect(hayDescontar()).not.toBeInTheDocument();
    expect(hayEsperar()).not.toBeInTheDocument();
    expect(within(bloque()).getByText(/Descontaste \$U 3\.960 de la deuda de Martín el 12\/10\. Quedó en el registro\./)).toBeInTheDocument();
    expect(fila210().getAttribute("aria-label")).not.toMatch(/Esperando|Faltan/);
    expect(screen.getByText("$U 12.940")).toBeInTheDocument();
    expect(hayTrabajoPendiente()).toBe(false);
  });

  it("PE009 y no se puede volver a leer el pedido (sin la acción o con una falla): se cierra la confirmación y el aviso pide recargar la lista", async () => {
    const mensaje = "Ya se descontó lo que no llegó de este pedido y no se cambia.";
    for (const releer of [undefined, vi.fn(async () => Promise.reject(new Error("sin red"))), vi.fn(async () => ({ ok: false as const, causa: "sin-conexion" as const }))]) {
      const a = { ...acciones(() => ({ ok: false, causa: "rechazado", yaDecidido: true, mensaje })), ...(releer ? { releerPedido: releer } : {}) };
      const r = render(<PedidosVista datos={datosCon()} acciones={a} />);
      await abrir210();
      await tocar(descontar());
      await tocar(confirmar());
      expect(screen.getByRole("alert")).toHaveTextContent(`${mensaje} Recargá la lista para verlo.`);
      expect(screen.queryByRole("button", { name: "Sí, descontar" })).not.toBeInTheDocument();
      expect(hayTrabajoPendiente()).toBe(false);
      r.unmount();
    }
  });

  it("un rechazo que no es «ya decidido» deja la confirmación abierta para reintentar", async () => {
    const a = acciones(() => ({ ok: false, causa: "rechazado", mensaje: "No podés decidir este pedido." }));
    render(<PedidosVista datos={datosCon()} acciones={a} />);
    await abrir210();
    await tocar(descontar());
    await tocar(confirmar());
    expect(screen.getByRole("alert")).toHaveTextContent("No podés decidir este pedido.");
    expect(confirmar()).not.toHaveAttribute("aria-disabled", "true");
  });

  it("el aviso de lo que se decide reemplaza al anterior del mismo pedido: esperar y después descontar no deja dos avisos que se contradicen", async () => {
    const a = acciones();
    render(<PedidosVista datos={datosCon({ decision: null })} acciones={a} />);
    await abrir210();
    await tocar(screen.getByRole("button", { name: /^Esperar lo que falta del pedido #210/ }));
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("queda esperando lo que falta por llegar");
    await tocar(descontar());
    await tocar(confirmar());
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("Descontaste $U 3.960");
    expect(screen.queryByText(/queda esperando lo que falta por llegar/)).not.toBeInTheDocument();
  });

  it("los avisos de pedidos distintos no se pisan", async () => {
    const datos = datosCon({ decision: null });
    const dos = { ...datos, pedidos: datos.pedidos.map((p) => (p.id === "pedido-214" ? { ...p, lineas: p.lineas.map((l) => ({ ...l, cantidadRecibida: 4 })) } : p)) };
    render(<PedidosVista datos={dos} acciones={acciones()} />);
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    await tocar(fila210());
    await tocar(screen.getByRole("button", { name: /^Esperar lo que falta del pedido #210/ }));
    await tocar(screen.getByRole("button", { name: /^#214,/ }));
    await tocar(screen.getByRole("button", { name: /^Esperar lo que falta del pedido #214/ }));
    expect(screen.getAllByRole("status")).toHaveLength(2);
  });

  it("dos descuentos seguidos, de dos pedidos, antes de que termine el primero: no se pisan ni se pierde ninguno", async () => {
    const datos = datosCon();
    // #214 (Julieta) también recibió de menos y dejó esperar: 4 de 6 de «Vida Sana · 3 tomos» a $U 2.900 (faltan $U 5.800).
    const dos = {
      ...datos,
      pedidos: datos.pedidos.map((p) =>
        p.id === "pedido-214" ? { ...p, decisionDeLaDiferencia: { decision: "EN_ESPERA" as const, decididaEn: DECIDIDA }, lineas: p.lineas.map((l) => ({ ...l, cantidadRecibida: 4 })) } : p,
      ),
    };
    const terminar: Array<(r: Resultado) => void> = [];
    const a = acciones(() => new Promise<Resultado>((res) => terminar.push(res)));
    render(<PedidosVista datos={dos} acciones={a} />);
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));

    await tocar(fila210());
    await tocar(descontar());
    await tocar(confirmar());
    await tocar(screen.getByRole("button", { name: /^#214,/ }));
    await tocar(descontar("#214"));
    await tocar(confirmar());
    expect(a.decidirDiferencia).toHaveBeenCalledTimes(2);

    await act(async () => terminar[1](resuelta("DESCONTADA", 5800, "pedido-214")));
    await act(async () => terminar[0](resuelta("DESCONTADA", 3960)));
    expect(fila210().getAttribute("aria-label")).not.toMatch(/Esperando/);
    expect(screen.getByRole("button", { name: /^#214,/ }).getAttribute("aria-label")).not.toMatch(/Esperando/);
    expect(hayTrabajoPendiente()).toBe(false);
  });

  it("volver atrás y reentrar: lo descontado en la simulada no se ofrece dos veces, y esperar no impide descontar", async () => {
    const datos = crearDatosDePedidosSimulados(AHORA);
    const simuladas = crearAccionesSimuladas(datos);
    const { unmount } = render(<PedidosVista datos={datos} acciones={simuladas} />);
    await abrir210();
    await tocar(screen.getByRole("button", { name: /^Esperar lo que falta del pedido #210/ }));
    await tocar(descontar());
    await tocar(confirmar());
    unmount();

    // Reentra con los mismos datos de antes (el servidor todavía no los refrescó): la fuente no deja descontar dos veces.
    render(<PedidosVista datos={datos} acciones={simuladas} />);
    await abrir210();
    await tocar(descontar());
    await tocar(confirmar());
    // La fuente dice «ya decidido»: se cierra la confirmación y el aviso pide recargar (la simulada no puede volver a leer).
    expect(screen.getByRole("alert")).toHaveTextContent("Ya se decidió qué pasa con lo que no llegó de este pedido. Recargá la lista para verlo.");
    expect(screen.queryByRole("button", { name: "Sí, descontar" })).not.toBeInTheDocument();
  });

  it("de punta a punta con las acciones simuladas de la página: esperar y después descontar", async () => {
    render(<PedidosConAcciones datos={crearDatosDePedidosSimulados(AHORA)} />);
    await abrir210();
    await tocar(screen.getByRole("button", { name: /^Esperar lo que falta del pedido #210/ }));
    expect(fila210()).toHaveAccessibleName(/Esperando 2$/);
    expect(hayEsperar()).not.toBeInTheDocument();
    await tocar(descontar());
    await tocar(confirmar());
    expect(within(bloque()).getByText(/Descontaste \$U 3\.960/)).toBeInTheDocument();
    expect(screen.getByText("$U 12.940")).toBeInTheDocument();
    expect(hayDescontar()).not.toBeInTheDocument();
  });

  it("sin la acción en la fuente, «Descontar» queda como acción no disponible y no manda nada", async () => {
    const sinAccion = { decidir: vi.fn(async () => ({ ok: false as const, causa: "sin-conexion" as const })) } satisfies AccionesPedidos;
    render(<PedidosVista datos={datosCon()} acciones={sinAccion} />);
    await abrir210();
    expect(descontar()).toHaveAttribute("aria-disabled", "true");
    await tocar(descontar());
    expect(hayTrabajoPendiente()).toBe(false);
  });

  it("textos largos y muchas líneas: la lista parte en renglones y «Descontar» sigue a mano", async () => {
    const datos = datosCon();
    const largo = "Producto con un nombre larguísimo ".repeat(6).trim();
    const lineas = Array.from({ length: 12 }, (_, i) => ({ nombre: `${largo} ${i}`, cantidad: 5, costoUnitario: 100, cantidadRecibida: 3 }));
    const muchas = { ...datos, pedidos: datos.pedidos.map((p) => (p.id === "pedido-210" ? { ...p, lineas } : p)) };
    render(<PedidosVista datos={muchas} acciones={acciones()} />);
    await abrir210();
    const lista = within(bloque()).getByRole("list", { name: "Productos que no llegaron" });
    expect(within(lista).getAllByRole("listitem")).toHaveLength(12);
    expect(lista.querySelector("li")).toHaveClass("wrap-anywhere");
    await tocar(descontar());
    expect(within(bloque()).getByText(/baja de \$U 16\.900 a \$U 14\.500 /)).toBeInTheDocument();
  });
});

describe("esperaba y llegó una parte: descuenta solo lo que sigue faltando", () => {
  it("el bloque dice lo que sigue faltando, «Esperando 1» queda y se ofrece «Descontar» sin «Esperar»", async () => {
    render(<PedidosVista datos={datosCon({ tarde: 1 })} acciones={acciones()} />);
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila210()).toHaveAccessibleName(/Recibido, Esperando 1$/);
    await tocar(fila210());
    const b = within(bloque("Lo que llegó tarde"));
    expect(b.getByText("LLEGÓ UNA PARTE")).toBeInTheDocument();
    expect(b.getByText(/Siguen faltando 1 unidad, por \$U 1\.980\./)).toBeInTheDocument();
    expect(b.getByText(/Si no llega, podés descontar lo que sigue faltando \(\$U 1\.980\)\./)).toBeInTheDocument();
    expect(descontar()).toBeInTheDocument();
    expect(hayEsperar()).not.toBeInTheDocument();
  });

  it("la confirmación dice y descuenta solo lo que sigue faltando, no la diferencia original", async () => {
    const a = acciones((d) => resuelta("DESCONTADA", 1980, d.pedidoId));
    render(<PedidosVista datos={datosCon({ tarde: 1 })} acciones={a} />);
    await abrir210();
    await tocar(descontar());
    expect(within(bloque("Lo que llegó tarde")).getByText("La deuda de Martín baja de $U 16.900 a $U 14.920: se descuenta solo lo que sigue faltando (1 unidad) y queda en el registro con tu nombre y la fecha. Después no se cambia.")).toBeInTheDocument();
    await tocar(confirmar());
    expect(screen.getByRole("status")).toHaveTextContent("Descontaste $U 1.980 de la deuda de Martín por lo que no llegó del pedido #210. Quedó en el registro.");
    expect(screen.getByText("$U 14.920")).toBeInTheDocument();
    // Lo que llegó mientras esperaba no se descontó ni vuelve a la deuda.
    const b = within(bloque("Lo que llegó tarde"));
    expect(b.getByText(/Descontaste \$U 1\.980 de la deuda de Martín el .*: solo lo que seguía faltando\. Lo que llegó antes de descontar \(\$U 1\.980\) no se descontó\. Quedó en el registro\./)).toBeInTheDocument();
    expect(hayDescontar()).not.toBeInTheDocument();
    expect(fila210().getAttribute("aria-label")).not.toMatch(/Esperando|Faltan/);
  });

  it("si llegó todo mientras esperaba, ya no hay nada que descontar: «Llegó», sin botones", async () => {
    render(<PedidosVista datos={datosCon({ tarde: 2 })} acciones={acciones()} />);
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila210()).toHaveAccessibleName(/Recibido, Llegó$/);
    await tocar(fila210());
    expect(hayDescontar()).not.toBeInTheDocument();
    expect(hayEsperar()).not.toBeInTheDocument();
  });
});

describe("«Llegó antes»: llegó lo que faltaba antes de que la coordinadora decidiera", () => {
  it("si llegó una parte, la marca y el bloque cuentan solo lo que sigue faltando, con sus dos salidas", async () => {
    render(<PedidosVista datos={datosCon({ decision: null, tarde: 1 })} acciones={acciones()} />);
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila210()).toHaveAccessibleName(/Recibido, Faltan 1$/);
    await tocar(fila210());
    const b = within(bloque());
    expect(b.getByText("LO QUE NO LLEGÓ")).toBeInTheDocument();
    expect(b.getByText(/Martín confirmó que le llegaron 8 de las 10 unidades que autorizaste y después 1 de las 2 unidades que no habían llegado el 20\/10\. Siguen sin llegar 1 unidad, por \$U 1\.980\./)).toBeInTheDocument();
    expect(b.getByText("El Deseado de Todas las Gentes: llegaron 8 de 10 · después llegaron 1 · siguen faltando 1")).toBeInTheDocument();
    expect(b.getByText(/«Descontar lo que no llegó» la baja en \$U 1\.980, solo por lo que sigue faltando/)).toBeInTheDocument();
    expect(descontar()).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Esperar lo que falta del pedido #210/ })).toBeInTheDocument();
  });

  it("descontar después de que llegó una parte descuenta solo lo que sigue faltando", async () => {
    const a = acciones((d) => resuelta("DESCONTADA", 1980, d.pedidoId));
    render(<PedidosVista datos={datosCon({ decision: null, tarde: 1 })} acciones={a} />);
    await abrir210();
    await tocar(descontar());
    expect(within(bloque()).getByText(/baja de \$U 16\.900 a \$U 14\.920: se descuenta solo lo que sigue faltando \(1 unidad\)/)).toBeInTheDocument();
    await tocar(confirmar());
    expect(a.decidirDiferencia).toHaveBeenCalledExactlyOnceWith({ pedidoId: "pedido-210", accion: "descontar" });
    expect(screen.getByText("$U 14.920")).toBeInTheDocument();
    expect(fila210().getAttribute("aria-label")).not.toMatch(/Esperando|Faltan/);
  });

  it("esperar después de que llegó una parte deja «Esperando 1» y sigue ofreciendo descontar", async () => {
    render(<PedidosVista datos={datosCon({ decision: null, tarde: 1 })} acciones={acciones()} />);
    await abrir210();
    await tocar(screen.getByRole("button", { name: /^Esperar lo que falta del pedido #210/ }));
    expect(fila210()).toHaveAccessibleName(/Esperando 1$/);
    expect(hayEsperar()).not.toBeInTheDocument();
    expect(descontar()).toBeInTheDocument();
    expect(screen.getByText("$U 16.900")).toBeInTheDocument();
  });

  it("si llegó todo, no queda nada por decidir: sin botones ni marca, y la deuda no cambia", async () => {
    render(<PedidosVista datos={datosCon({ decision: null, tarde: 2 })} acciones={acciones()} />);
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila210()).toHaveAccessibleName(/Recibido$/);
    await tocar(fila210());
    const b = within(bloque("Lo que llegó tarde"));
    expect(b.getByText("LLEGÓ")).toBeInTheDocument();
    expect(b.getByText(/Llegó el 20\/10 lo que faltaba antes de que decidieras: Martín confirmó 2 unidades, por \$U 3\.960\./)).toBeInTheDocument();
    expect(b.getByText("La deuda de Martín no cambia: ya estaba cargada y no queda nada por decidir.")).toBeInTheDocument();
    expect(hayDescontar()).not.toBeInTheDocument();
    expect(hayEsperar()).not.toBeInTheDocument();
    expect(screen.getByText("$U 16.900")).toBeInTheDocument();
  });

  it("no inventa fecha si la fuente no la trae, ni hay «undefined» en el texto", async () => {
    const datos = datosCon({ decision: null, tarde: 1 });
    const sinFecha = { ...datos, pedidos: datos.pedidos.map((p) => (p.numero === "#210" ? { ...p, llegoTardeEn: null } : p)) };
    render(<PedidosVista datos={sinFecha} acciones={acciones()} />);
    await abrir210();
    expect(bloque().textContent).not.toMatch(/undefined|null|NaN|Invalid/);
    expect(within(bloque()).getByText(/y después 1 de las 2 unidades que no habían llegado\. Siguen sin llegar/)).toBeInTheDocument();
  });

  it("volver atrás y reentrar: abrir otro pedido y volver a #210 lo sigue mostrando con lo que sigue faltando", async () => {
    render(<PedidosVista datos={datosCon({ decision: null, tarde: 1 })} acciones={acciones()} />);
    await abrir210();
    await tocar(screen.getByRole("button", { name: /^#214,/ }));
    expect(screen.queryByRole("region", { name: "Lo que no llegó" })).not.toBeInTheDocument();
    await tocar(fila210());
    expect(within(bloque()).getByText(/Siguen sin llegar 1 unidad/)).toBeInTheDocument();
    expect(fila210()).toHaveAccessibleName(/Faltan 1$/);
  });
});

describe("descontada con lo que llegó antes de descontar", () => {
  it("lo que llegó antes no se descontó ni vuelve a la deuda: la nota dice solo lo que seguía faltando", async () => {
    render(<PedidosVista datos={datosCon({ decision: "DESCONTADA", tarde: 1, montoDevuelto: 0 })} acciones={acciones()} />);
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila210().getAttribute("aria-label")).not.toMatch(/Esperando|Faltan|Llegó/);
    await tocar(fila210());
    expect(within(bloque("Lo que llegó tarde")).getByText(/Descontaste \$U 1\.980 de la deuda de Martín el 12\/10: solo lo que seguía faltando\. Lo que llegó antes de descontar \(\$U 1\.980\) no se descontó\. Quedó en el registro\./)).toBeInTheDocument();
    expect(hayDescontar()).not.toBeInTheDocument();
  });

  it("si además llegó algo después de descontar, esa parte vuelve a la deuda con su movimiento", async () => {
    // 4 faltaron por $U 4.000 (2 llegaron antes y 1 después): se descontaron $U 2.000 y volvió $U 1.000.
    const datos = datosCon();
    const mixto = {
      ...datos,
      pedidos: datos.pedidos.map(
        (p): PedidoDeColportor =>
          p.numero !== "#210"
            ? p
            : {
                ...p,
                lineas: [{ nombre: "Producto", cantidad: 10, costoUnitario: 1000, cantidadRecibida: 6, cantidadLlegadaTarde: 3 }],
                llegoTardeEn: LLEGO,
                montoDevueltoALaDeuda: 1000,
                decisionDeLaDiferencia: { decision: "DESCONTADA", decididaEn: DECIDIDA },
              },
      ),
    };
    render(<PedidosVista datos={mixto} acciones={acciones()} />);
    await abrir210();
    expect(
      within(bloque("Lo que llegó tarde")).getByText(/El descuento de \$U 2\.000 del 12\/10 sigue en el registro\. Al llegar una parte, la deuda de Martín volvió a subir \$U 1\.000, con su propio movimiento\. Lo que sigue faltando \(\$U 1\.000\) queda descontado\. Lo que llegó antes de descontar \(\$U 2\.000\) no se descontó\./),
    ).toBeInTheDocument();
  });
});
