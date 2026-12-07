import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DatosDePedidos } from "@/datos/stock/pedidos";
import { crearAccionesPedidosRpc, crearFuentePedidosRpc } from "@/datos/stock/pedidos/rpc";
import { ErrorSupabase, type ClienteRpc } from "@/datos/supabase/cliente";
import { MS_DESHACER } from "@/features/cuentas/vista-29/modelo";
import { hayTrabajoPendiente, reiniciarTrabajoPendiente } from "@/shell/trabajo-pendiente";

import { PedidosVista } from "./PedidosVista";

/**
 * #248 · «Cargar pedido» y los borradores contra la fuente real (backend-supabase#350, 0221): los datos salen de `pedidos_de_campania`,
 * `colportores_para_pedir` y `productos_para_pedir`, y el alta va a `cargar_pedido_a_nombre_del_colportor` y
 * `eliminar_borrador_de_pedido`, con un cliente de Supabase de mentira que contesta lo que contesta la base.
 */

const CAMPANIA = "11111111-1111-4111-8111-111111111111";
const LUCIA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const JOAQUIN = "aaaaaaaa-aaaa-4aaa-8aaa-000000000009";
const RIVERA = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const PEDIDO = "dddddddd-dddd-4ddd-8ddd-000000000001";
const BORRADOR = "dddddddd-dddd-4ddd-8ddd-0000000000b1";
const NUEVO = "dddddddd-dddd-4ddd-8ddd-0000000000b2";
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

const filaDePedido = (extra: Record<string, unknown> = {}) => ({
  pedido_id: PEDIDO,
  numero: 231,
  colportor_id: LUCIA,
  nombre: "Lucía",
  apellido: "Fernández",
  ciudad_id: RIVERA,
  ciudad_nombre: "Rivera",
  departamento: "Rivera",
  de_baja: false,
  estado: "PENDIENTE_AUTORIZACION",
  origen: "COLPORTOR",
  fecha_pedido: "2026-12-04T10:00:00+00:00",
  productos: 1,
  unidades: 2,
  unidades_autorizadas: null,
  monto_total: 290_000,
  monto_autorizado: null,
  excede_limite: false,
  decidido_en: null,
  motivo_rechazo: null,
  deshacer_hasta: null,
  nota: null,
  ...extra,
});

const lineas = [{ producto_id: PRODUCTO_A, producto_nombre: "La Gran Esperanza", cantidad: 2, cantidad_autorizada: null, precio_unitario: 145_000, stock: 1 }];

const contexto = (extra: Record<string, unknown> = {}) => ({
  numero: 231,
  colportor_id: LUCIA,
  nombre: "Lucía",
  apellido: "Fernández",
  estado: "PENDIENTE_AUTORIZACION",
  monto_total: 290_000,
  monto_autorizado: null,
  deuda_actual: 1_000_000,
  deuda_con_pedido: 1_290_000,
  por_cobrar: 100_000,
  libros_por_entregar: 0,
  ultimo_deposito_fecha: null,
  ultimo_deposito_monto: null,
  ...extra,
});

const joaquin = {
  colportor_id: JOAQUIN,
  nombre: "Joaquín",
  apellido: "Duarte",
  ciudad_id: RIVERA,
  ciudad_nombre: "Rivera",
  departamento: "Rivera",
  deuda_actual: 1_240_000,
  por_cobrar: 390_000,
  libros_por_entregar: 2,
  ultimo_deposito_fecha: null,
  ultimo_deposito_monto: null,
  stock: [{ producto_id: PRODUCTO_A, nombre: "La Gran Esperanza", cantidad: 1 }],
  limite_deuda: 5_000_000,
};

const productos = [
  { producto_id: PRODUCTO_A, nombre: "La Gran Esperanza", categoria: "BONIFICABLES", precio_base_compra: 145_000 },
  { producto_id: PRODUCTO_B, nombre: "Revista Vida Feliz", categoria: "REVISTAS", precio_base_compra: 19_000 },
];

const alta = (extra: Record<string, unknown> = {}) => [
  { pedido_id: NUEVO, numero: 232, estado: "BORRADOR", monto_total: 725_000, monto_autorizado: null, limite_deuda: 5_000_000, supera_limite_por: null, cargado_en: "2026-12-04T13:40:00+00:00", decidido_en: null, deshacer_hasta: null, ya_estaba: false, ...extra },
];

async function montar(extra: Record<string, Respuesta> = {}, pedidos: Record<string, unknown>[] = [filaDePedido()]) {
  const { cliente, llamarRpc } = clienteCon({
    campanias_del_coordinador: [{ id: CAMPANIA, nombre: "Primavera 2026", tipo: "VERANO", fecha_inicio: "2026-09-01", fecha_fin: "2026-12-31" }],
    ciudades_de_campania: [{ campania_ciudad_id: "x1", ciudad_id: RIVERA, nombre: "Rivera", departamento: "Rivera", lat_centro: 0, lon_centro: 0, zoom_inicial: 12, cantidad_zonas: 2 }],
    pedidos_de_campania: pedidos,
    pedido_lineas: lineas,
    pedido_contexto: (a: Record<string, unknown>) => [a.p_pedido_id === BORRADOR ? contexto({ estado: "BORRADOR", colportor_id: JOAQUIN, nombre: "Joaquín", apellido: "Duarte" }) : contexto()],
    transferencias_de_campania: [],
    transferencia_lineas: [],
    colportores_para_pedir: [joaquin],
    productos_para_pedir: productos,
    // Volver a guardar un borrador devuelve su mismo id; uno nuevo recibe el que le da la base.
    cargar_pedido_a_nombre_del_colportor: (a: Record<string, unknown>) => alta({ pedido_id: a.p_pedido_id ?? NUEVO, numero: 232 }),
    eliminar_borrador_de_pedido: [{ pedido_id: BORRADOR, ya_estaba: false }],
    ...extra,
  });
  const datos = (await crearFuentePedidosRpc(cliente).obtenerPedidos()) as DatosDePedidos;
  render(<PedidosVista datos={datos} acciones={crearAccionesPedidosRpc(cliente)} />);
  return { llamarRpc };
}

const tocar = (el: HTMLElement) => act(async () => fireEvent.click(el));
const escribir = (el: HTMLElement, texto: string) => act(async () => fireEvent.change(el, { target: { value: texto } }));
const vaciar = () => act(async () => {});
const avanzar = (ms: number) =>
  act(async () => {
    vi.advanceTimersByTime(ms);
  });
const formulario = () => screen.getByRole("region", { name: "Nuevo pedido a nombre de un colportor" });

async function armar() {
  await tocar(screen.getByRole("button", { name: "+ Cargar pedido" }));
  await escribir(within(formulario()).getByLabelText("Colportor"), JOAQUIN);
  await escribir(within(formulario()).getByLabelText(/^Nota/), "Me lo pidió por teléfono");
  await escribir(screen.getByRole("textbox", { name: "Cantidad de La Gran Esperanza" }), "5");
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: false });
});

afterEach(() => {
  vi.useRealTimers();
  reiniciarTrabajoPendiente();
});

describe("«+ Cargar pedido» con la base (#248)", () => {
  it("con las RPC de la 0221 el botón anda y el límite de la campaña ya se lee", async () => {
    await montar();
    expect(screen.getByRole("button", { name: "+ Cargar pedido" })).not.toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(/Límite de deuda de la campaña:/)).toHaveTextContent("$U 50.000 por colportor");
  });

  it("sin las RPC (una base sin la 0221) la bandeja sigue y «Cargar pedido» queda no disponible", async () => {
    const rechazo = new ErrorSupabase("Could not find the function", 404, "PGRST202");
    await montar({ colportores_para_pedir: rechazo });
    expect(screen.getByRole("button", { name: "Cargar pedido" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: /^#231,/ })).toBeInTheDocument();
    expect(screen.getByText("Límite de deuda de la campaña: todavía no se puede mostrar")).toBeInTheDocument();
  });

  it("guardar el borrador manda ids, cantidades y la nota; queda en «Borradores» con el número de la base", async () => {
    const { llamarRpc } = await montar();
    await armar();
    await tocar(within(formulario()).getByRole("button", { name: "Guardar borrador" }));
    await vaciar();

    expect(llamarRpc).toHaveBeenCalledWith("cargar_pedido_a_nombre_del_colportor", {
      p_colportor_id: JOAQUIN,
      p_lineas: [{ producto_id: PRODUCTO_A, cantidad: 5 }],
      p_nota: "Me lo pidió por teléfono",
      p_autorizar: false,
    });
    expect(screen.getByRole("tab", { name: /^Borradores/ })).toHaveTextContent("1");
    expect(screen.getByRole("button", { name: /^#232,/ })).toHaveAccessibleName(/Borrador$/);
  });

  it("autorizar al cargar sale a los 8 s con autorizar en true y el número de la base reemplaza al provisional", async () => {
    const { llamarRpc } = await montar({ cargar_pedido_a_nombre_del_colportor: alta({ numero: 240, estado: "AUTORIZADO", decidido_en: "2026-12-04T13:41:00+00:00" }) });
    await armar();
    await tocar(within(formulario()).getByRole("button", { name: "Autorizar" }));
    expect(llamarRpc.mock.calls.filter(([n]) => n === "cargar_pedido_a_nombre_del_colportor")).toHaveLength(0);
    expect(hayTrabajoPendiente()).toBe(true);

    await avanzar(MS_DESHACER);
    await vaciar();
    expect(llamarRpc).toHaveBeenCalledWith("cargar_pedido_a_nombre_del_colportor", expect.objectContaining({ p_autorizar: true, p_nota: "Me lo pidió por teléfono" }));
    expect(screen.getByRole("button", { name: /^#240,/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^#232,/ })).not.toBeInTheDocument();
    expect(hayTrabajoPendiente()).toBe(false);
  });

  it("si la base lo rechaza (PE011) el pedido sale de la bandeja y lo cargado vuelve al formulario con el texto de la base", async () => {
    await montar({ cargar_pedido_a_nombre_del_colportor: new ErrorSupabase("Algún producto ya no está en el catálogo.", 400, "PE011") });
    await armar();
    await tocar(within(formulario()).getByRole("button", { name: "Autorizar" }));
    await avanzar(MS_DESHACER);
    await vaciar();

    expect(screen.getByRole("alert")).toHaveTextContent("Algún producto ya no está en el catálogo. No se perdió nada de lo que cargaste.");
    expect(screen.queryByRole("button", { name: /^#232,/ })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Cantidad de La Gran Esperanza" })).toHaveValue("5");
  });

  it("un borrador que ya está en la base se ve, se edita con su id y se elimina con confirmación", async () => {
    const { llamarRpc } = await montar({}, [
      filaDePedido({ pedido_id: BORRADOR, numero: 232, colportor_id: JOAQUIN, nombre: "Joaquín", apellido: "Duarte", estado: "BORRADOR", origen: "COORDINADOR", nota: "Me lo pidió por teléfono" }),
    ]);
    await tocar(screen.getByRole("tab", { name: /^Borradores/ }));
    const detalle = screen.getByRole("region", { name: "Pedido #232" });
    expect(within(detalle).getByText(/Mientras sea borrador no suma deuda y Joaquín no lo ve\. Nota: “Me lo pidió por teléfono”\./)).toBeInTheDocument();

    await tocar(within(detalle).getByRole("button", { name: /^Editar/ }));
    await tocar(within(formulario()).getByRole("button", { name: "Guardar borrador" }));
    await vaciar();
    expect(llamarRpc).toHaveBeenCalledWith("cargar_pedido_a_nombre_del_colportor", expect.objectContaining({ p_pedido_id: BORRADOR, p_autorizar: false }));

    await tocar(screen.getByRole("tab", { name: /^Borradores/ }));
    await tocar(within(screen.getByRole("region", { name: "Pedido #232" })).getByRole("button", { name: /^Eliminar borrador/ }));
    await tocar(screen.getByRole("button", { name: "Sí, eliminar" }));
    await vaciar();
    expect(llamarRpc).toHaveBeenCalledWith("eliminar_borrador_de_pedido", { p_pedido_id: BORRADOR });
    // Era lo único que había: la campaña vuelve a estar sin pedidos.
    expect(screen.queryByRole("button", { name: /^#232,/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Todavía no hay pedidos ni transferencias en esta campaña/)).toBeInTheDocument();
  });
});
