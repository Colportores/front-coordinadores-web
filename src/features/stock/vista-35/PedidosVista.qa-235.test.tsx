import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DatosDePedidos } from "@/datos/stock/pedidos";
import { crearAccionesPedidosRpc, crearFuentePedidosRpc } from "@/datos/stock/pedidos/rpc";
import type { ClienteRpc } from "@/datos/supabase/cliente";
import { reiniciarTrabajoPendiente } from "@/shell/trabajo-pendiente";

import { PedidosVista } from "./PedidosVista";

/**
 * QA #237 (front-coordinadores-web#235) · lo que llegó tarde leído de la base (0217). Casos límite de la lectura con la forma exacta
 * que devuelve PostgREST (bigint como número, timestamptz con microsegundos y desfase) y de la vista armada con ella: la hora del
 * teléfono cerca de la medianoche de Montevideo, varias llegadas, centavos, líneas sin hora, datos incoherentes y una base vieja.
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

const fila = (extra: Record<string, unknown> = {}) => ({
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
  fecha_pedido: "2026-11-23T14:35:00.123456+00:00",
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
  monto_por_llegar: 28_000,
  unidades_por_llegar: 2,
  ...extra,
});

const lineaA = { producto_id: PRODUCTO_A, producto_nombre: "Salud y Hogar", cantidad: 8, cantidad_autorizada: null, precio_unitario: 165_000, stock: 8, cantidad_recibida: 8, cantidad_recibida_tarde: null, falta_llegar: 0, recibido_tarde_en: null };
const lineaB = { producto_id: PRODUCTO_B, producto_nombre: "Vida Feliz", cantidad: 4, cantidad_autorizada: 4, precio_unitario: 14_000, stock: 1, cantidad_recibida: 1, cantidad_recibida_tarde: 1, falta_llegar: 2, recibido_tarde_en: "2026-11-30T17:40:00.987654+00:00" };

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

function clienteDe(pedido: Record<string, unknown>, lineas: unknown[]) {
  return clienteCon({
    campanias_del_coordinador: [{ id: CAMPANIA, nombre: "Primavera 2026", tipo: "VERANO", fecha_inicio: "2026-09-01", fecha_fin: "2026-12-31" }],
    ciudades_de_campania: [{ campania_ciudad_id: "x1", ciudad_id: RIVERA, nombre: "Rivera", departamento: "Rivera", lat_centro: 0, lon_centro: 0, zoom_inicial: 12, cantidad_zonas: 2 }],
    pedidos_de_campania: [fila(pedido)],
    pedido_lineas: lineas,
    pedido_contexto: [contexto],
    transferencias_de_campania: [],
    transferencia_lineas: [],
  });
}

async function leer(pedido: Record<string, unknown>, lineas: unknown[]) {
  const { cliente } = clienteDe(pedido, lineas);
  return (await crearFuentePedidosRpc(cliente).obtenerPedidos()) as DatosDePedidos;
}

async function montar(pedido: Record<string, unknown>, lineas: unknown[]) {
  const { cliente } = clienteDe(pedido, lineas);
  const datos = (await crearFuentePedidosRpc(cliente).obtenerPedidos()) as DatosDePedidos;
  render(<PedidosVista datos={datos} acciones={crearAccionesPedidosRpc(cliente)} />);
}

const tocar = (el: HTMLElement) => act(async () => fireEvent.click(el));
async function abrir() {
  await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
  await tocar(screen.getByRole("button", { name: /^#231,/ }));
}
const textoDelBloque = () => (screen.queryByRole("region", { name: "Lo que llegó tarde" })?.textContent ?? "");

afterEach(() => {
  reiniciarTrabajoPendiente();
  vi.restoreAllMocks();
});

describe("QA #237 · lectura de lo que llegó tarde (0217)", () => {
  it("la hora del teléfono con microsegundos y desfase se lee, y la más reciente de varias llegadas gana aunque no sea la última línea", async () => {
    const datos = await leer({}, [
      { ...lineaA, cantidad_recibida: 5, cantidad_recibida_tarde: 3, recibido_tarde_en: "2026-12-01T09:00:00.000001+00:00" },
      { ...lineaB, recibido_tarde_en: "2026-11-30T17:40:00.987654+00:00" },
    ]);
    const p = datos.pedidos[0];
    expect(p.llegoTardeEn).toBe("2026-12-01T09:00:00.000001+00:00");
    expect(p.lineas.map((l) => l.cantidadLlegadaTarde)).toEqual([3, 1]);
  });

  it("una línea sin nada llegado no aporta hora aunque la base le haya dejado una vieja, y una con 0 tampoco", async () => {
    const datos = await leer({}, [
      { ...lineaA, cantidad_recibida_tarde: 0, recibido_tarde_en: "2026-12-05T09:00:00+00:00" },
      { ...lineaB, recibido_tarde_en: "2026-11-30T17:40:00+00:00" },
    ]);
    expect(datos.pedidos[0].llegoTardeEn).toBe("2026-11-30T17:40:00+00:00");
    expect(datos.pedidos[0].lineas[0].cantidadLlegadaTarde).toBe(0);
  });

  it("monto_devuelto con centavos de la base (14 050) llega a la vista en pesos, sin redondear a entero", async () => {
    const datos = await leer({ monto_devuelto: 14_050 }, [lineaA, lineaB]);
    expect(datos.pedidos[0].montoDevueltoALaDeuda).toBe(140.5);
  });

  it("monto_devuelto = 0 es un dato (no «ausente»): no se reemplaza por unidades × costo", async () => {
    const datos = await leer({ monto_devuelto: 0 }, [lineaA, lineaB]);
    expect(datos.pedidos[0].montoDevueltoALaDeuda).toBe(0);
  });

  it("un monto_devuelto como texto o negativo no pasa en silencio: falla como respuesta inesperada, no con datos a medias", async () => {
    await expect(leer({ monto_devuelto: "14000" }, [lineaA, lineaB])).rejects.toThrow();
  });

  it("una hora ilegible en una línea con algo llegado falla como respuesta inesperada", async () => {
    await expect(leer({}, [lineaA, { ...lineaB, recibido_tarde_en: "ayer a la tarde" }])).rejects.toThrow();
  });

  it("una cantidad que llegó tarde con decimales falla como respuesta inesperada", async () => {
    await expect(leer({}, [lineaA, { ...lineaB, cantidad_recibida_tarde: 1.5 }])).rejects.toThrow();
  });
});

describe("QA #237 · la vista con lo que lee de la base", () => {
  it("la hora del teléfono cerca de la medianoche UTC se dice con el día de Montevideo (01/12 01:30Z = 30/11 22:30)", async () => {
    await montar({}, [lineaA, { ...lineaB, recibido_tarde_en: "2026-12-01T01:30:00.250000+00:00" }]);
    await abrir();
    expect(textoDelBloque()).toContain("Llegó una parte el 30/11:");
    expect(textoDelBloque()).not.toContain("01/12");
  });

  it("estaba descontada y llegó todo: lo que volvió es el monto de la base ($U 140,50 se muestra en pesos enteros, como toda la vista), no unidades × costo ($U 420)", async () => {
    await montar({ monto_devuelto: 14_050, monto_llegado_tarde: 14_050 }, [lineaA, { ...lineaB, cantidad_recibida_tarde: 3, falta_llegar: 0 }]);
    await abrir();
    const t = textoDelBloque();
    expect(t).toContain("LLEGÓ");
    expect(t).toMatch(/volvió a subir \$U 141, con su propio movimiento\./);
    expect(t).not.toMatch(/volvió a subir \$U 420/);
  });

  it("sin hora en la línea (llegada anterior a la 0217 o dato perdido) no se escribe «Invalid Date» ni «el undefined»", async () => {
    await montar({}, [lineaA, { ...lineaB, recibido_tarde_en: null }]);
    await abrir();
    const t = textoDelBloque();
    expect(t).toContain("Llegó una parte: ");
    expect(t).not.toMatch(/Invalid|undefined|NaN|null/);
  });

  it("la base dice que llegaron más unidades que las que faltaron: la vista no inventa unidades de más", async () => {
    await montar({ faltante_decision: "ESPERAR", monto_descontado: null, monto_devuelto: null }, [lineaA, { ...lineaB, cantidad_recibida_tarde: 7, falta_llegar: 0 }]);
    await abrir();
    const t = textoDelBloque();
    expect(t).toContain("confirmó 3 unidades");
    expect(t).not.toMatch(/\b7 unidades/);
  });

  it("sin decisión de la coordinadora, lo que llegó antes cuenta (#241, «Llegó antes»): «Faltan» dice solo lo que sigue faltando", async () => {
    await montar({ faltante_decision: null, monto_descontado: null, monto_devuelto: null, monto_llegado_tarde: null }, [lineaA, lineaB]);
    await tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
    expect(screen.getByRole("button", { name: /^#231,/ })).toHaveAccessibleName(/Faltan 2$/);
    await tocar(screen.getByRole("button", { name: /^#231,/ }));
    expect(screen.queryByRole("region", { name: "Lo que llegó tarde" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Lo que no llegó" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Descontar lo que no llegó/ })).toBeInTheDocument();
  });

  it("nada de lo que llegó tarde se filtra a un texto con datos personales ajenos a la cuenta (solo el primer nombre)", async () => {
    await montar({}, [lineaA, lineaB]);
    await abrir();
    expect(within(screen.getByRole("region", { name: "Lo que llegó tarde" })).queryByText(/Fernández/)).not.toBeInTheDocument();
  });
});
