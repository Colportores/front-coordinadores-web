import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DatosDePedidos } from "@/datos/stock/pedidos";
import { crearAccionesPedidosRpc, crearFuentePedidosRpc } from "@/datos/stock/pedidos/rpc";
import { ErrorSupabase, type ClienteRpc } from "@/datos/supabase/cliente";
import { hayTrabajoPendiente, reiniciarTrabajoPendiente } from "@/shell/trabajo-pendiente";

import { PedidosVista } from "./PedidosVista";

/**
 * #229 · lo que no llegó contra la fuente real: los datos salen de `pedidos_de_campania` y `pedido_lineas` (backend-supabase#334, 0216)
 * y la decisión va a `decidir_lo_que_no_llego`, con un cliente de Supabase de mentira que contesta lo que contesta la base.
 *
 * El pedido #231 de Lucía Fernández (Rivera) autorizó 8 de «Salud y Hogar» (a $U 1.650) y 4 de «Vida Feliz» (a $U 140) y recibió
 * 8 y 1: faltan 3 de Vida Feliz, $U 420 (`monto_faltante` = 42.150 centavos).
 */

const CAMPANIA = "11111111-1111-4111-8111-111111111111";
const LUCIA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const RIVERA = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const PEDIDO = "dddddddd-dddd-4ddd-8ddd-000000000001";
const PRODUCTO_A = "ffffffff-ffff-4fff-8fff-00000000000a";
const PRODUCTO_B = "ffffffff-ffff-4fff-8fff-00000000000b";

type Respuesta = unknown | ((argumentos: Record<string, unknown>) => unknown);

function clienteCon(respuestas: Record<string, Respuesta>) {
  const llamarRpc = vi.fn<(nombre: string, argumentos: Record<string, unknown>) => Promise<unknown>>(async (nombre, argumentos) => {
    if (!(nombre in respuestas)) throw new Error(`Sin respuesta preparada para ${nombre}`);
    const respuesta = respuestas[nombre];
    const valor = typeof respuesta === "function" ? (respuesta as (a: Record<string, unknown>) => unknown)(argumentos) : respuesta;
    if (valor instanceof Error) throw valor;
    return valor;
  });
  return { cliente: { llamarRpc } as unknown as ClienteRpc, llamarRpc };
}

const filaRecibida = (extra: Record<string, unknown> = {}) => ({
  pedido_id: PEDIDO,
  numero: 231,
  colportor_id: LUCIA,
  nombre: "Lucía",
  apellido: "Fernández",
  ciudad_id: RIVERA,
  ciudad_nombre: "Rivera",
  departamento: "Rivera",
  de_baja: false,
  estado: "RECIBIDO",
  origen: "COLPORTOR",
  fecha_pedido: "2026-11-23T14:35:00+00:00",
  productos: 2,
  unidades: 12,
  unidades_autorizadas: 12,
  monto_total: 1_500_000,
  monto_autorizado: 1_500_000,
  excede_limite: false,
  decidido_en: "2026-11-24T10:00:00+00:00",
  motivo_rechazo: null,
  deshacer_hasta: null,
  despachado_en: "2026-11-25T12:00:00+00:00",
  recibido_en: "2026-11-26T17:40:00+00:00",
  unidades_recibidas: 9,
  monto_faltante: 42_000,
  faltante_decision: null,
  monto_descontado: null,
  ...extra,
});

const lineasRecibidas = [
  { producto_id: PRODUCTO_A, producto_nombre: "Salud y Hogar", cantidad: 8, cantidad_autorizada: null, precio_unitario: 165_000, stock: 8, cantidad_recibida: 8 },
  { producto_id: PRODUCTO_B, producto_nombre: "Vida Feliz", cantidad: 4, cantidad_autorizada: 4, precio_unitario: 14_000, stock: 1, cantidad_recibida: 1 },
];

const contexto = {
  numero: 231,
  colportor_id: LUCIA,
  nombre: "Lucía",
  apellido: "Fernández",
  estado: "RECIBIDO",
  monto_total: 1_500_000,
  monto_autorizado: 1_500_000,
  deuda_actual: 1_840_000,
  deuda_con_pedido: 1_840_000,
  por_cobrar: 580_000,
  libros_por_entregar: 4,
  ultimo_deposito_fecha: null,
  ultimo_deposito_monto: null,
};

const decidida = (extra: Record<string, unknown> = {}) => [
  { pedido_id: PEDIDO, estado: "RECIBIDO", faltante_decision: "DESCONTAR", monto_faltante: 42_000, monto_descontado: 42_000, decidido_en: "2026-11-27T15:00:00+00:00", ya_estaba: false, ...extra },
];

async function montar(decidir: Respuesta = decidida(), pedido: Record<string, unknown> = {}, lineas: unknown = lineasRecibidas, despues?: Record<string, unknown>) {
  // `despues`: lo que trae la base cuando se vuelve a leer el pedido después de que `decidir_lo_que_no_llego` la rechazó.
  let rechazada = false;
  const { cliente, llamarRpc } = clienteCon({
    campanias_del_coordinador: [{ id: CAMPANIA, nombre: "Primavera 2026", tipo: "VERANO", fecha_inicio: "2026-09-01", fecha_fin: "2026-12-31" }],
    ciudades_de_campania: [{ campania_ciudad_id: "x1", ciudad_id: RIVERA, nombre: "Rivera", departamento: "Rivera", lat_centro: 0, lon_centro: 0, zoom_inicial: 12, cantidad_zonas: 2 }],
    pedidos_de_campania: () => [filaRecibida(rechazada && despues ? { ...pedido, ...despues } : pedido)],
    pedido_lineas: lineas,
    pedido_contexto: [contexto],
    transferencias_de_campania: [],
    transferencia_lineas: [],
    decidir_lo_que_no_llego: (argumentos: Record<string, unknown>) => {
      const valor = typeof decidir === "function" ? (decidir as (a: Record<string, unknown>) => unknown)(argumentos) : decidir;
      if (valor instanceof Error) rechazada = true;
      return valor;
    },
  });
  const datos = (await crearFuentePedidosRpc(cliente).obtenerPedidos()) as DatosDePedidos;
  const acciones = crearAccionesPedidosRpc(cliente);
  render(<PedidosVista datos={datos} acciones={acciones} />);
  return { llamarRpc };
}

const tocar = (el: HTMLElement) => act(async () => fireEvent.click(el));
const fila = () => screen.getByRole("button", { name: /^#231,/ });
const descontar = () => screen.getByRole("button", { name: /^Descontar lo que no llegó del pedido #231/ });
const esperar = () => screen.getByRole("button", { name: /^Esperar lo que falta del pedido #231/ });
const confirmar = () => screen.getByRole("button", { name: "Sí, descontar" });
const bloque = () => screen.getByRole("region", { name: "Lo que no llegó" });

async function abrir() {
  await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
  await tocar(fila());
}

afterEach(() => {
  reiniciarTrabajoPendiente();
  vi.restoreAllMocks();
});

describe("lo que no llegó con datos de la base (#229)", () => {
  it("el pedido recibido de menos se marca y dice cuánto no llegó, al centavo de lo que dice la base", async () => {
    await montar();
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila()).toHaveAccessibleName(/Recibido, Faltan 3$/);
    await tocar(fila());
    const b = within(bloque());
    expect(b.getByText("Lucía confirmó que le llegaron 9 de las 12 unidades que autorizaste. No llegaron 3 unidades, por $U 420.")).toBeInTheDocument();
    expect(b.getByText("Vida Feliz: llegaron 1 de 4 · faltan 3 · $U 420")).toBeInTheDocument();
    expect(descontar()).toBeInTheDocument();
    expect(esperar()).toBeInTheDocument();
  });

  it("al confirmar, la vista le manda a la base el pedido y «DESCONTAR» y baja la deuda por lo que descontó la base", async () => {
    const { llamarRpc } = await montar();
    await abrir();
    await tocar(descontar());
    await tocar(confirmar());

    expect(llamarRpc).toHaveBeenCalledWith("decidir_lo_que_no_llego", { p_pedido_id: PEDIDO, p_decision: "DESCONTAR" });
    expect(llamarRpc.mock.calls.filter(([nombre]) => nombre === "decidir_lo_que_no_llego")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("Descontaste $U 420 de la deuda de Lucía por lo que no llegó del pedido #231. Quedó en el registro.");
    expect(screen.queryByRole("button", { name: /^Descontar lo que no llegó/ })).not.toBeInTheDocument();
    expect(hayTrabajoPendiente()).toBe(false);
  });

  it("el doble toque en «Sí, descontar» llega una sola vez a la base", async () => {
    let terminar!: (valor: unknown) => void;
    const { llamarRpc } = await montar(() => new Promise((res) => (terminar = res)) as never);
    await abrir();
    await tocar(descontar());
    await tocar(confirmar());
    await tocar(confirmar());
    expect(llamarRpc.mock.calls.filter(([nombre]) => nombre === "decidir_lo_que_no_llego")).toHaveLength(1);
    expect(hayTrabajoPendiente()).toBe(true);

    await act(async () => terminar(decidida()));
    expect(llamarRpc.mock.calls.filter(([nombre]) => nombre === "decidir_lo_que_no_llego")).toHaveLength(1);
    expect(hayTrabajoPendiente()).toBe(false);
  });

  it("«Esperar» manda «ESPERAR», no toca la deuda y deja el pedido «Esperando 3»", async () => {
    const { llamarRpc } = await montar(decidida({ faltante_decision: "ESPERAR", monto_descontado: null }));
    await abrir();
    await tocar(esperar());

    expect(llamarRpc).toHaveBeenCalledWith("decidir_lo_que_no_llego", { p_pedido_id: PEDIDO, p_decision: "ESPERAR" });
    expect(fila()).toHaveAccessibleName(/Recibido, Esperando 3$/);
    expect(screen.getByText("$U 18.400")).toBeInTheDocument();
  });

  it("si la base rechaza (ya se descontó), dice qué pasó, cierra la confirmación y deja el pedido como lo trae la base al volver a leerlo (#241)", async () => {
    await montar(new ErrorSupabase("", 400, "PE009"));
    await abrir();
    await tocar(descontar());
    await tocar(confirmar());

    const aviso = screen.getByRole("alert");
    expect(aviso).toHaveTextContent("Ya se descontó lo que no llegó de este pedido y no se cambia. Si llegó después, la colportora lo confirma en su teléfono y vuelve a su deuda.");
    expect(aviso).not.toHaveTextContent("Sigue sin decidir");
    expect(aviso).not.toHaveTextContent("Recargá la lista");
    expect(screen.queryByRole("button", { name: "Sí, descontar" })).not.toBeInTheDocument();
    expect(descontar()).not.toHaveAttribute("aria-disabled", "true");
    expect(hayTrabajoPendiente()).toBe(false);
  });

  it("si cae la red a mitad, avisa que sigue sin decidir, no pierde nada y al reintentar sale", async () => {
    let cae = true;
    const { llamarRpc } = await montar(() => (cae ? new ErrorSupabase("sin red", 0) : decidida()));
    await abrir();
    await tocar(descontar());
    await tocar(confirmar());

    expect(screen.getByRole("alert")).toHaveTextContent("Necesitás conexión para descontar lo que no llegó del pedido #231. Revisá la conexión y probá de nuevo. Sigue sin decidir.");
    expect(confirmar()).not.toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("$U 18.400")).toBeInTheDocument();
    expect(hayTrabajoPendiente()).toBe(false);

    cae = false;
    await tocar(confirmar());
    expect(llamarRpc.mock.calls.filter(([nombre]) => nombre === "decidir_lo_que_no_llego")).toHaveLength(2);
    expect(within(bloque()).getByText(/Descontaste \$U 420/)).toBeInTheDocument();
  });

  it("un pedido que la base ya trae esperando solo ofrece descontar (#241); uno descontado no ofrece nada", async () => {
    await montar(decidida(), { faltante_decision: "ESPERAR" });
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila()).toHaveAccessibleName(/Recibido, Esperando 3$/);
    await tocar(fila());
    expect(screen.getByRole("button", { name: /^Descontar lo que no llegó/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Esperar lo que falta/ })).not.toBeInTheDocument();
    expect(within(bloque()).getByText(/Dejaste el pedido esperando lo que falta por llegar \(3 unidades\)/)).toBeInTheDocument();
  });

  it("un pedido que la base ya trae descontado no ofrece nada, y la recarga después de que otra coordinadora descontó lo muestra así", async () => {
    await montar(decidida(), { faltante_decision: "DESCONTAR", monto_descontado: 42_000 });
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila().getAttribute("aria-label")).not.toMatch(/Faltan|Esperando/);
    await tocar(fila());
    expect(screen.queryByRole("button", { name: /^Descontar lo que no llegó/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Esperar lo que falta/ })).not.toBeInTheDocument();
    expect(within(bloque()).getByText(/Descontaste \$U 420 de la deuda de Lucía\. Quedó en el registro\./)).toBeInTheDocument();
  });

  it("esperando y con una parte llegada (#241): descontar manda DESCONTAR y baja la deuda solo por lo que seguía faltando, lo que dice la base", async () => {
    // «Vida Feliz»: faltaban 3 ($U 420) y 1 llegó mientras esperaba; sigue faltando 2 ($U 280).
    const conUnaTarde = lineasRecibidas.map((l) => (l.producto_id === PRODUCTO_B ? { ...l, cantidad_recibida_tarde: 1 } : l));
    const { llamarRpc } = await montar(decidida({ faltante_decision: "DESCONTAR", monto_descontado: 28_000 }), { faltante_decision: "ESPERAR", monto_llegado_tarde: 14_000 }, conUnaTarde);
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila()).toHaveAccessibleName(/Recibido, Esperando 2$/);
    await tocar(fila());
    await tocar(descontar());
    expect(within(screen.getByRole("region", { name: "Lo que llegó tarde" })).getByText(/baja de \$U 18\.400 a \$U 18\.120: se descuenta solo lo que sigue faltando \(2 unidades\)/)).toBeInTheDocument();
    await tocar(confirmar());
    expect(llamarRpc).toHaveBeenCalledWith("decidir_lo_que_no_llego", { p_pedido_id: PEDIDO, p_decision: "DESCONTAR" });
    expect(screen.getByRole("status")).toHaveTextContent("Descontaste $U 280 de la deuda de Lucía por lo que no llegó del pedido #231. Quedó en el registro.");
    expect(screen.getByText("$U 18.120")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Descontar lo que no llegó/ })).not.toBeInTheDocument();
  });

  it("descontada con una parte llegada antes de descontar y `monto_devuelto` null, al recargar dice lo que se descontó y que nada volvió a la deuda (#241)", async () => {
    // «Vida Feliz»: faltaban 3 ($U 420), 1 llegó antes y se descontaron los 2 que seguían faltando ($U 280). La base deja `monto_devuelto` en null.
    const conUnaTarde = lineasRecibidas.map((l) => (l.producto_id === PRODUCTO_B ? { ...l, cantidad_recibida_tarde: 1, recibido_tarde_en: "2026-11-27T12:00:00+00:00" } : l));
    await montar(decidida(), { faltante_decision: "DESCONTAR", monto_descontado: 28_000, monto_llegado_tarde: 14_000, monto_devuelto: null }, conUnaTarde);
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    await tocar(fila());
    const texto = screen.getByRole("region", { name: "Lo que llegó tarde" }).textContent ?? "";
    expect(texto).toContain("Descontaste $U 280 de la deuda de Lucía: solo lo que seguía faltando. Lo que llegó antes de descontar ($U 140) no se descontó. Quedó en el registro.");
    expect(texto).not.toMatch(/volvió a subir|\$U 420 sigue|descuento de \$U 420/);
    expect(screen.queryByRole("button", { name: /^Descontar lo que no llegó/ })).not.toBeInTheDocument();
  });

  it("esperando, si la base dice PE009 (otra coordinadora ya descontó), se cierra la confirmación y se vuelve a leer el pedido: se ve descontado", async () => {
    const { llamarRpc } = await montar(
      () => new ErrorSupabase("Ya se descontó lo que no llegó de este pedido y no se cambia.", 400, "PE009"),
      { faltante_decision: "ESPERAR" },
      lineasRecibidas,
      { faltante_decision: "DESCONTAR", monto_descontado: 42_000 },
    );
    await abrir();
    expect(fila()).toHaveAccessibleName(/Esperando 3$/);
    await tocar(descontar());
    await tocar(confirmar());
    expect(llamarRpc.mock.calls.filter(([nombre]) => nombre === "decidir_lo_que_no_llego")).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Ya se descontó lo que no llegó de este pedido y no se cambia.");
    expect(screen.getByRole("alert")).not.toHaveTextContent("Recargá la lista");
    expect(screen.queryByRole("button", { name: "Sí, descontar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Descontar lo que no llegó/ })).not.toBeInTheDocument();
    expect(within(bloque()).getByText(/Descontaste \$U 420 de la deuda de Lucía\. Quedó en el registro\./)).toBeInTheDocument();
    expect(fila().getAttribute("aria-label")).not.toMatch(/Esperando|Faltan/);
    expect(hayTrabajoPendiente()).toBe(false);
  });

  it("si al volver a leer el pedido la base falla, el aviso pide recargar la lista y no se ofrece la confirmación otra vez", async () => {
    let leyendo = 0;
    const { llamarRpc } = await montar(() => new ErrorSupabase("Ya se descontó lo que no llegó de este pedido y no se cambia.", 400, "PE009"), { faltante_decision: "ESPERAR" });
    await abrir();
    await tocar(descontar());
    llamarRpc.mockImplementation(async (nombre) => {
      leyendo += 1;
      if (nombre === "decidir_lo_que_no_llego") throw new ErrorSupabase("Ya se descontó lo que no llegó de este pedido y no se cambia.", 400, "PE009");
      throw new ErrorSupabase("sin red", 0);
    });
    await tocar(confirmar());
    expect(leyendo).toBeGreaterThan(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Ya se descontó lo que no llegó de este pedido y no se cambia. Recargá la lista para verlo.");
    expect(screen.queryByRole("button", { name: "Sí, descontar" })).not.toBeInTheDocument();
    expect(hayTrabajoPendiente()).toBe(false);
  });

  it("un recibido completo, o cuyas líneas la base todavía no contó, no se marca ni afirma nada", async () => {
    const completo = lineasRecibidas.map((l) => ({ ...l, cantidad_recibida: l.cantidad }));
    await montar(decidida(), { monto_faltante: 0 }, completo);
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila()).toHaveAccessibleName(/Recibido$/);
    await tocar(fila());
    expect(screen.queryByRole("region", { name: "Lo que no llegó" })).not.toBeInTheDocument();
  });

  it("con las líneas sin contar (null) el pedido recibido no se marca: no se afirma lo que no se sabe", async () => {
    await montar(decidida(), { monto_faltante: null }, lineasRecibidas.map((l) => ({ ...l, cantidad_recibida: null })));
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila()).toHaveAccessibleName(/Recibido$/);
  });
});
