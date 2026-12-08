import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AccionesPedidos, DatosDePedidos, DecisionDeDiferencia, DiferenciaResuelta, ResultadoDeAccion } from "@/datos/stock/pedidos";
import { crearAccionesSimuladas, crearDatosDePedidosSimulados } from "@/datos/stock/pedidos/simulado";
import { hayTrabajoPendiente, reiniciarTrabajoPendiente } from "@/shell/trabajo-pendiente";

import { PedidosConAcciones } from "./PedidosConAcciones";
import { PedidosVista } from "./PedidosVista";

/**
 * #227 · lo que no llegó de un pedido recibido (decisión de Cristian, 30/11, «No llegó»): el pedido se marca con la diferencia y su
 * monto, y la coordinadora elige «Descontar lo que no llegó» (baja la deuda, con confirmación) o «Esperar». El canvas aprobado no
 * lo dibuja: se arma con los patrones de Pedidos (bloque de nota, botones del detalle, paso de confirmar en el mismo lugar).
 *
 * En los datos simulados, #210 (Martín Olivera, Rivera) autorizó 10 de «El Deseado de Todas las Gentes» a $U 1.980 y recibió 8:
 * faltan 2, $U 3.960. #214 (Julieta Moreira) recibió todo.
 */

const AHORA = new Date("2026-10-22T18:00:00-03:00");
type Resultado = ResultadoDeAccion<DiferenciaResuelta>;

const hecho = (d: DecisionDeDiferencia, montoDescontado = 3960): Resultado => ({
  ok: true,
  valor: { pedidoId: d.pedidoId, decision: d.accion === "descontar" ? "DESCONTADA" : "EN_ESPERA", decididaEn: AHORA.toISOString(), montoDescontado: d.accion === "descontar" ? montoDescontado : 0 },
});

function acciones(decidirDiferencia: (d: DecisionDeDiferencia) => Promise<Resultado> | Resultado = (d) => hecho(d)) {
  return {
    decidir: vi.fn(async () => ({ ok: false as const, causa: "sin-conexion" as const })),
    decidirDiferencia: vi.fn(async (d: DecisionDeDiferencia) => decidirDiferencia(d)),
  } satisfies AccionesPedidos;
}

function montar(a: AccionesPedidos = acciones(), cambios: Partial<DatosDePedidos> = {}) {
  const datos = { ...crearDatosDePedidosSimulados(AHORA), ...cambios };
  const r = render(<PedidosVista datos={datos} acciones={a} />);
  return { a, ...r };
}

const tocar = (el: HTMLElement) => act(async () => fireEvent.click(el));
const recibidos = () => tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
const fila210 = () => screen.getByRole("button", { name: /^#210,/ });
const descontar = () => screen.getByRole("button", { name: /^Descontar lo que no llegó del pedido #210/ });
const esperar = () => screen.getByRole("button", { name: /^Esperar lo que falta del pedido #210/ });
const bloque = () => screen.getByRole("region", { name: "Lo que no llegó" });

async function abrir210() {
  await recibidos();
  await tocar(fila210());
}

afterEach(() => {
  reiniciarTrabajoPendiente();
  vi.restoreAllMocks();
});

describe("la marca de un recibido con diferencia", () => {
  it("la bandeja marca solo #210 («Faltan 2») y no #214, que recibió todo", async () => {
    montar();
    await recibidos();
    expect(fila210()).toHaveAccessibleName(/Recibido, Faltan 2$/);
    expect(screen.getByRole("button", { name: /^#214,/ })).toHaveAccessibleName(/Recibido$/);
  });

  it("el detalle dice cuánto no llegó y su monto, sin datos de clientes, y ofrece las dos salidas", async () => {
    montar();
    await abrir210();
    const b = within(bloque());
    expect(b.getByText("LO QUE NO LLEGÓ")).toBeInTheDocument();
    expect(b.getByText("Martín confirmó que le llegaron 8 de las 10 unidades que autorizaste. No llegaron 2 unidades, por $U 3.960.")).toBeInTheDocument();
    expect(b.getByText("El Deseado de Todas las Gentes: llegaron 8 de 10 · faltan 2 · $U 3.960")).toBeInTheDocument();
    expect(b.getByText(/La deuda de Martín no cambia sola/)).toBeInTheDocument();
    expect(descontar()).toBeInTheDocument();
    expect(esperar()).toBeInTheDocument();
  });

  it("un recibido completo no muestra el bloque", async () => {
    montar();
    await recibidos();
    await tocar(screen.getByRole("button", { name: /^#214,/ }));
    expect(screen.queryByRole("region", { name: "Lo que no llegó" })).not.toBeInTheDocument();
  });

  it("si la fuente no trae lo recibido, el pedido no se marca ni se afirma nada", async () => {
    const datos = crearDatosDePedidosSimulados(AHORA);
    const sin = { ...datos, pedidos: datos.pedidos.map((p) => ({ ...p, lineas: p.lineas.map((l) => ({ ...l, cantidadRecibida: null })) })) };
    render(<PedidosVista datos={sin} acciones={acciones()} />);
    await recibidos();
    expect(fila210()).toHaveAccessibleName(/Recibido$/);
    await tocar(fila210());
    expect(screen.queryByRole("region", { name: "Lo que no llegó" })).not.toBeInTheDocument();
  });
});

describe("«Descontar lo que no llegó»", () => {
  it("pide confirmar en el mismo lugar, dice cuánto baja la deuda y no manda nada hasta confirmar", async () => {
    const { a } = montar();
    await abrir210();
    await tocar(descontar());
    expect(within(bloque()).getByText("La deuda de Martín baja de $U 16.900 a $U 12.940 y queda en el registro con tu nombre y la fecha. Después no se cambia.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sí, descontar" })).toHaveFocus();
    expect(a.decidirDiferencia).not.toHaveBeenCalled();
  });

  it("«Cancelar» y Esc vuelven a las dos salidas sin mandar nada, con el foco en «Descontar»", async () => {
    const { a } = montar();
    await abrir210();
    await tocar(descontar());
    await tocar(screen.getByRole("button", { name: "Cancelar" }));
    expect(descontar()).toHaveFocus();
    await tocar(descontar());
    await act(async () => fireEvent.keyDown(screen.getByRole("button", { name: "Sí, descontar" }), { key: "Escape" }));
    expect(descontar()).toBeInTheDocument();
    expect(a.decidirDiferencia).not.toHaveBeenCalled();
  });

  it("al confirmar manda el pedido, baja la deuda en todas las cuentas de Martín, avisa y deja el pedido sin marca", async () => {
    const { a } = montar();
    await abrir210();
    await tocar(descontar());
    await tocar(screen.getByRole("button", { name: "Sí, descontar" }));

    expect(a.decidirDiferencia).toHaveBeenCalledExactlyOnceWith({ pedidoId: "pedido-210", accion: "descontar" });
    expect(screen.getByRole("status")).toHaveTextContent("Descontaste $U 3.960 de la deuda de Martín por lo que no llegó del pedido #210. Quedó en el registro.");
    expect(within(bloque()).getByText(/Descontaste \$U 3\.960 de la deuda de Martín/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Descontar lo que no llegó/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Esperar lo que falta/ })).not.toBeInTheDocument();
    expect(fila210()).toHaveAccessibleName(/Recibido$/);
    expect(screen.getByText("$U 12.940")).toBeInTheDocument(); // «Deuda actual»
    expect(screen.getByRole("heading", { name: "Pedido #210" })).toHaveFocus();
  });

  it("el doble toque en «Sí, descontar» manda una sola vez y el botón espera mientras tanto", async () => {
    let terminar!: (r: Resultado) => void;
    const { a } = montar(acciones(() => new Promise<Resultado>((res) => (terminar = res))));
    await abrir210();
    await tocar(descontar());
    const confirmar = screen.getByRole("button", { name: "Sí, descontar" });
    await tocar(confirmar);
    await tocar(confirmar);
    expect(a.decidirDiferencia).toHaveBeenCalledTimes(1);
    expect(confirmar).toHaveAttribute("aria-disabled", "true");
    expect(hayTrabajoPendiente()).toBe(true);

    await act(async () => terminar(hecho({ pedidoId: "pedido-210", accion: "descontar" })));
    expect(a.decidirDiferencia).toHaveBeenCalledTimes(1);
    expect(hayTrabajoPendiente()).toBe(false);
  });

  it("si falla a mitad (sin conexión), avisa qué hacer, no pierde nada y el botón vuelve a estar disponible", async () => {
    let falla = true;
    const { a } = montar(acciones((d) => (falla ? { ok: false, causa: "sin-conexion" } : hecho(d))));
    await abrir210();
    await tocar(descontar());
    await tocar(screen.getByRole("button", { name: "Sí, descontar" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Necesitás conexión para descontar lo que no llegó del pedido #210. Revisá la conexión y probá de nuevo. Sigue sin decidir.");
    const confirmar = screen.getByRole("button", { name: "Sí, descontar" });
    expect(confirmar).not.toHaveAttribute("aria-disabled", "true");
    expect(confirmar).toHaveFocus();
    expect(screen.getByText("$U 16.900")).toBeInTheDocument();
    expect(hayTrabajoPendiente()).toBe(false);

    falla = false;
    await tocar(confirmar);
    expect(a.decidirDiferencia).toHaveBeenCalledTimes(2);
    expect(within(bloque()).getByText(/Descontaste/)).toBeInTheDocument();
  });

  it("un throw cuenta como sin conexión y no deja el botón trabado", async () => {
    montar(acciones(() => Promise.reject(new Error("caída"))));
    await abrir210();
    await tocar(descontar());
    await tocar(screen.getByRole("button", { name: "Sí, descontar" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Necesitás conexión");
    expect(screen.getByRole("button", { name: "Sí, descontar" })).not.toHaveAttribute("aria-disabled", "true");
    expect(hayTrabajoPendiente()).toBe(false);
  });

  it("un rechazo de la base se muestra con su texto, sin decir que «sigue sin decidir» si ya lo decidió otra persona", async () => {
    montar(acciones(() => ({ ok: false, causa: "rechazado", mensaje: "Otra persona ya decidió qué pasa con lo que no llegó de este pedido. Recargá la lista." })));
    await abrir210();
    await tocar(descontar());
    await tocar(screen.getByRole("button", { name: "Sí, descontar" }));
    const aviso = screen.getByRole("alert");
    expect(aviso).toHaveTextContent("Otra persona ya decidió");
    expect(aviso).not.toHaveTextContent("Sigue sin decidir");
  });

  it("la deuda no baja de cero si la base descuenta menos de lo previsto", async () => {
    montar(acciones((d) => hecho(d, 1000)));
    await abrir210();
    await tocar(descontar());
    await tocar(screen.getByRole("button", { name: "Sí, descontar" }));
    expect(screen.getByText("$U 15.900")).toBeInTheDocument();
  });

  it("con una deuda menor que lo que no llegó, la confirmación dice que queda en $U 0", async () => {
    const datos = crearDatosDePedidosSimulados(AHORA);
    const chica = { ...datos, pedidos: datos.pedidos.map((p) => (p.id === "pedido-210" ? { ...p, cuenta: { ...p.cuenta, deuda: 1000 } } : p)) };
    render(<PedidosVista datos={chica} acciones={acciones()} />);
    await abrir210();
    await tocar(descontar());
    expect(within(bloque()).getByText(/baja de \$U 1\.000 a \$U 0 /)).toBeInTheDocument();
  });
});

describe("«Esperar»", () => {
  it("deja el pedido esperando lo que falta, sin tocar la deuda, y lo marca «Esperando 2»", async () => {
    const { a } = montar();
    await abrir210();
    await tocar(esperar());
    expect(a.decidirDiferencia).toHaveBeenCalledExactlyOnceWith({ pedidoId: "pedido-210", accion: "esperar" });
    expect(screen.getByRole("status")).toHaveTextContent("El pedido #210 de Martín Olivera queda esperando lo que falta por llegar. La deuda de Martín sigue como estaba.");
    expect(fila210()).toHaveAccessibleName(/Recibido, Esperando 2$/);
    expect(screen.getByText("$U 16.900")).toBeInTheDocument();
    expect(within(bloque()).getByText(/Dejaste el pedido esperando lo que falta por llegar \(2 unidades\)/)).toBeInTheDocument();
    // «Esperar» no es definitivo (#241): sigue ofreciendo descontar, y ya no ofrece esperar.
    expect(screen.getByRole("button", { name: /^Descontar lo que no llegó/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Esperar lo que falta/ })).not.toBeInTheDocument();
  });

  it("el doble toque manda una sola vez; si falla, «Esperar» vuelve a estar disponible", async () => {
    let terminar!: (r: Resultado) => void;
    const { a } = montar(acciones(() => new Promise<Resultado>((res) => (terminar = res))));
    await abrir210();
    await tocar(esperar());
    await tocar(esperar());
    expect(a.decidirDiferencia).toHaveBeenCalledTimes(1);
    await act(async () => terminar({ ok: false, causa: "sin-conexion" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Necesitás conexión para dejar esperando el pedido #210.");
    expect(esperar()).not.toHaveAttribute("aria-disabled", "true");
    expect(esperar()).toHaveFocus();
  });
});

describe("casos límite", () => {
  it("dos pedidos con diferencia seguidos, antes de que termine el primero, no se pisan ni se pierde ninguno", async () => {
    const datos = crearDatosDePedidosSimulados(AHORA);
    // #214 (Julieta) también recibió de menos: 4 de 6 de «Vida Sana · 3 tomos» a $U 2.900.
    const dos = { ...datos, pedidos: datos.pedidos.map((p) => (p.id === "pedido-214" ? { ...p, lineas: p.lineas.map((l) => ({ ...l, cantidadRecibida: 4 })) } : p)) };
    const terminar: Array<(r: Resultado) => void> = [];
    const a = acciones(() => new Promise<Resultado>((res) => terminar.push(res)));
    render(<PedidosVista datos={dos} acciones={a} />);
    await recibidos();

    await tocar(fila210());
    await tocar(esperar());
    await tocar(screen.getByRole("button", { name: /^#214,/ }));
    await tocar(screen.getByRole("button", { name: /^Esperar lo que falta del pedido #214/ }));
    expect(a.decidirDiferencia).toHaveBeenCalledTimes(2);

    await act(async () => terminar[1]({ ok: true, valor: { pedidoId: "pedido-214", decision: "EN_ESPERA", decididaEn: AHORA.toISOString(), montoDescontado: 0 } }));
    await act(async () => terminar[0]({ ok: true, valor: { pedidoId: "pedido-210", decision: "EN_ESPERA", decididaEn: AHORA.toISOString(), montoDescontado: 0 } }));
    expect(fila210()).toHaveAccessibleName(/Esperando 2$/);
    expect(screen.getByRole("button", { name: /^#214,/ })).toHaveAccessibleName(/Esperando 2$/);
    expect(hayTrabajoPendiente()).toBe(false);
  });

  it("volver atrás y reentrar: lo decidido en la simulada sigue decidido (no se ofrece dos veces)", async () => {
    const datos = crearDatosDePedidosSimulados(AHORA);
    const simuladas = crearAccionesSimuladas(datos);
    const { unmount } = render(<PedidosVista datos={datos} acciones={simuladas} />);
    await abrir210();
    await tocar(esperar());
    unmount();

    // Reentra con los mismos datos de antes (el servidor todavía no los refrescó): la fuente no deja decidir dos veces.
    render(<PedidosVista datos={datos} acciones={simuladas} />);
    await abrir210();
    await tocar(esperar());
    expect(screen.getByRole("alert")).toHaveTextContent("Ya se decidió qué pasa con lo que no llegó de este pedido.");
    expect(esperar()).not.toHaveAttribute("aria-disabled", "true");
  });

  it("con las acciones simuladas de la página, descontar anda de punta a punta", async () => {
    render(<PedidosConAcciones datos={crearDatosDePedidosSimulados(AHORA)} />);
    await abrir210();
    await tocar(descontar());
    await tocar(screen.getByRole("button", { name: "Sí, descontar" }));
    expect(within(bloque()).getByText(/Descontaste \$U 3\.960/)).toBeInTheDocument();
    expect(screen.getByText("$U 12.940")).toBeInTheDocument();
  });

  it("textos y listas largas: cada producto en su renglón, con el texto largo envuelto", async () => {
    const datos = crearDatosDePedidosSimulados(AHORA);
    const largo = "Producto con un nombre larguísimo ".repeat(6).trim();
    const lineas = Array.from({ length: 12 }, (_, i) => ({ nombre: `${largo} ${i}`, cantidad: 5, costoUnitario: 100, cantidadRecibida: 3 }));
    const muchas = { ...datos, pedidos: datos.pedidos.map((p) => (p.id === "pedido-210" ? { ...p, lineas } : p)) };
    render(<PedidosVista datos={muchas} acciones={acciones()} />);
    await abrir210();
    const lista = within(bloque()).getByRole("list", { name: "Productos que no llegaron" });
    expect(within(lista).getAllByRole("listitem")).toHaveLength(12);
    expect(within(bloque()).getByText(/le llegaron 36 de las 60 unidades/)).toBeInTheDocument();
    expect(within(bloque()).getByText(/No llegaron 24 unidades, por \$U 2\.400\./)).toBeInTheDocument();
    expect(lista.querySelector("li")).toHaveClass("wrap-anywhere");
  });

  it("una sola unidad que no llegó se dice en singular", async () => {
    const datos = crearDatosDePedidosSimulados(AHORA);
    const una = { ...datos, pedidos: datos.pedidos.map((p) => (p.id === "pedido-210" ? { ...p, lineas: p.lineas.map((l) => ({ ...l, cantidadRecibida: 9 })) } : p)) };
    render(<PedidosVista datos={una} acciones={acciones()} />);
    await abrir210();
    expect(within(bloque()).getByText("Martín confirmó que le llegaron 9 de las 10 unidades que autorizaste. No llegó 1 unidad, por $U 1.980.")).toBeInTheDocument();
  });

  it("un pedido autorizado reducido cuenta la diferencia contra lo autorizado, no contra lo pedido", async () => {
    const datos = crearDatosDePedidosSimulados(AHORA);
    const reducido = { ...datos, pedidos: datos.pedidos.map((p) => (p.id === "pedido-210" ? { ...p, lineas: p.lineas.map((l) => ({ ...l, cantidadAutorizada: 8, cantidadRecibida: 8 })) } : p)) };
    render(<PedidosVista datos={reducido} acciones={acciones()} />);
    await recibidos();
    await tocar(fila210());
    expect(fila210()).toHaveAccessibleName(/Recibido$/);
    expect(screen.queryByRole("region", { name: "Lo que no llegó" })).not.toBeInTheDocument();
  });

  it("sin la acción en la fuente (todavía no hay RPC), los botones quedan como acciones no disponibles y no mandan nada", async () => {
    const sinAccion = { decidir: vi.fn(async () => ({ ok: false as const, causa: "sin-conexion" as const })) } satisfies AccionesPedidos;
    montar(sinAccion);
    await abrir210();
    const b = within(bloque());
    expect(b.getByRole("button", { name: /^Descontar lo que no llegó/ })).toHaveAttribute("aria-disabled", "true");
    expect(b.getByRole("button", { name: /^Esperar lo que falta/ })).toHaveAttribute("aria-disabled", "true");
    await tocar(b.getByRole("button", { name: /^Esperar lo que falta/ }));
    expect(hayTrabajoPendiente()).toBe(false);
  });
});
