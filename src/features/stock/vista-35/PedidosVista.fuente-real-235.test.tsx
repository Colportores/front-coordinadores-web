import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DatosDePedidos } from "@/datos/stock/pedidos";
import { crearAccionesPedidosRpc, crearFuentePedidosRpc } from "@/datos/stock/pedidos/rpc";
import type { ClienteRpc } from "@/datos/supabase/cliente";
import { reiniciarTrabajoPendiente } from "@/shell/trabajo-pendiente";

import { PedidosVista } from "./PedidosVista";

/**
 * #235 · lo que llegó tarde contra la fuente real: los datos salen de `pedidos_de_campania` y `pedido_lineas` con las columnas de la
 * 0217 (backend-supabase#341: `cantidad_recibida_tarde`, `recibido_tarde_en`, `monto_devuelto`), con un cliente de Supabase de mentira
 * que contesta lo que contesta la base.
 *
 * El pedido #231 de Lucía Fernández (Rivera) autorizó 8 de «Salud y Hogar» y 4 de «Vida Feliz» (a $U 140) y recibió 8 y 1: faltaron 3
 * de Vida Feliz, $U 420. Mariela confirmó sin señal a las 14:40 del 30/11 y la base ya tiene lo que llegó después.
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
  faltante_decision: "DESCONTAR",
  monto_descontado: 42_000,
  monto_llegado_tarde: 14_000,
  monto_devuelto: 14_000,
  ...extra,
});

const LLEGO = "2026-11-30T17:40:00+00:00"; // 14:40 en Montevideo

const lineasRecibidas = [
  { producto_id: PRODUCTO_A, producto_nombre: "Salud y Hogar", cantidad: 8, cantidad_autorizada: null, precio_unitario: 165_000, stock: 8, cantidad_recibida: 8, cantidad_recibida_tarde: null, falta_llegar: 0, recibido_tarde_en: null },
  { producto_id: PRODUCTO_B, producto_nombre: "Vida Feliz", cantidad: 4, cantidad_autorizada: 4, precio_unitario: 14_000, stock: 1, cantidad_recibida: 1, cantidad_recibida_tarde: 1, falta_llegar: 2, recibido_tarde_en: LLEGO },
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

async function montar(pedido: Record<string, unknown> = {}, lineas: unknown = lineasRecibidas) {
  const { cliente, llamarRpc } = clienteCon({
    campanias_del_coordinador: [{ id: CAMPANIA, nombre: "Primavera 2026", tipo: "VERANO", fecha_inicio: "2026-09-01", fecha_fin: "2026-12-31" }],
    ciudades_de_campania: [{ campania_ciudad_id: "x1", ciudad_id: RIVERA, nombre: "Rivera", departamento: "Rivera", lat_centro: 0, lon_centro: 0, zoom_inicial: 12, cantidad_zonas: 2 }],
    pedidos_de_campania: [filaRecibida(pedido)],
    pedido_lineas: lineas,
    pedido_contexto: [contexto],
    transferencias_de_campania: [],
    transferencia_lineas: [],
  });
  const datos = (await crearFuentePedidosRpc(cliente).obtenerPedidos()) as DatosDePedidos;
  render(<PedidosVista datos={datos} acciones={crearAccionesPedidosRpc(cliente)} />);
  return { llamarRpc };
}

const tocar = (el: HTMLElement) => act(async () => fireEvent.click(el));
const fila = () => screen.getByRole("button", { name: /^#231,/ });
const bloque = () => screen.getByRole("region", { name: "Lo que llegó tarde" });

async function abrir() {
  await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
  await tocar(fila());
}

afterEach(() => {
  reiniciarTrabajoPendiente();
  vi.restoreAllMocks();
});

describe("lo que llegó tarde con datos de la base (#235)", () => {
  it("estaba descontada y llegó una parte: la hora es la del teléfono y lo que vuelve a la deuda sale del monto de la base", async () => {
    await montar();
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila()).toHaveAccessibleName(/Recibido$/);
    await tocar(fila());
    const b = within(bloque());
    expect(b.getByText("LLEGÓ UNA PARTE")).toBeInTheDocument();
    expect(b.getByText(/^Llegó una parte el 30\/11: Lucía confirmó 1 de las 3 unidades que no habían llegado\. Siguen faltando 2 unidades, por \$U 280\./)).toBeInTheDocument();
    expect(b.getByText("Vida Feliz: llegaron 1 de 4 · después llegaron 1 · siguen faltando 2")).toBeInTheDocument();
    expect(b.getByText(/Al llegar una parte, la deuda de Lucía volvió a subir \$U 140, con su propio movimiento\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Descontar lo que no llegó/ })).not.toBeInTheDocument();
  });

  it("lo que vuelve a la deuda es lo que guardó la base, aunque unidades por costo dé otra cuenta", async () => {
    await montar({ monto_devuelto: 13_000 });
    await abrir();
    expect(within(bloque()).getByText(/la deuda de Lucía volvió a subir \$U 130, con su propio movimiento\./)).toBeInTheDocument();
  });

  it("estaba esperando y llegó todo: se ve «Llegó», sin botones, y la deuda no cambia", async () => {
    await montar(
      { faltante_decision: "ESPERAR", monto_descontado: null, monto_devuelto: null, monto_llegado_tarde: 42_000 },
      [lineasRecibidas[0], { ...lineasRecibidas[1], cantidad_recibida_tarde: 3, falta_llegar: 0 }],
    );
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila()).toHaveAccessibleName(/Recibido, Llegó$/);
    await tocar(fila());
    const b = within(bloque());
    expect(b.getByText("LLEGÓ")).toBeInTheDocument();
    expect(b.getByText(/^Llegó el 30\/11 lo que faltaba: Lucía confirmó 3 unidades, por \$U 420\./)).toBeInTheDocument();
    expect(b.getByText(/La deuda de Lucía no cambia: ya estaba cargada\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Esperar lo que falta/ })).not.toBeInTheDocument();
  });

  it("con una base sin lo que llegó tarde (0216) la diferencia se ve como antes, sin inventar nada", async () => {
    await montar(
      { faltante_decision: null, monto_descontado: null, monto_devuelto: undefined, monto_llegado_tarde: undefined },
      lineasRecibidas.map((l) => Object.fromEntries(Object.entries(l).filter(([campo]) => !["cantidad_recibida_tarde", "falta_llegar", "recibido_tarde_en"].includes(campo)))),
    );
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(fila()).toHaveAccessibleName(/Recibido, Faltan 3$/);
    await tocar(fila());
    expect(screen.getByRole("region", { name: "Lo que no llegó" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Lo que llegó tarde" })).not.toBeInTheDocument();
  });
});
