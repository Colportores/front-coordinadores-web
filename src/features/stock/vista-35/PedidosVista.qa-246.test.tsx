import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AccionesPedidos, DatosDePedidos, PedidoCargado, PedidoNuevo, ResultadoDeAccion } from "@/datos/stock/pedidos";
import { crearAccionesSimuladas, crearDatosDePedidosSimulados } from "@/datos/stock/pedidos/simulado";
import { MS_DESHACER } from "@/features/cuentas/vista-29/modelo";
import { reiniciarTrabajoPendiente } from "@/shell/trabajo-pendiente";

import { PedidosVista } from "./PedidosVista";

/**
 * QA de la vista 35 con «Cargar pedido» (front-coordinadores-web#94, PR #246): lo que el QA verificó en un navegador real y en
 * jsdom además de lo que ya cubre `PedidosVista.alta-94.test.tsx`. Un test con `skip` por cada bloqueante.
 */

const AHORA = new Date("2026-10-22T18:00:00-03:00");

const cargadoOk = (p: PedidoNuevo, numero = "#232"): ResultadoDeAccion<PedidoCargado> => ({
  ok: true,
  valor: { id: p.id ?? `pedido-${numero.slice(1)}`, numero, estado: p.autorizar ? "AUTORIZADO" : "BORRADOR", cargadoEn: AHORA.toISOString() },
});

function acciones() {
  return {
    ...crearAccionesSimuladas(),
    cargarPedido: vi.fn(async (p: PedidoNuevo) => cargadoOk(p)),
    eliminarBorrador: vi.fn(async (id: string) => ({ ok: true as const, valor: { id } })),
  } satisfies AccionesPedidos;
}

const montar = (a: AccionesPedidos = acciones(), datos: DatosDePedidos = crearDatosDePedidosSimulados(AHORA)) => render(<PedidosVista datos={datos} acciones={a} />);

const tocar = (el: HTMLElement) => act(async () => fireEvent.click(el));
const escribir = (el: HTMLElement, texto: string) => act(async () => fireEvent.change(el, { target: { value: texto } }));
const avanzar = (ms: number) =>
  act(async () => {
    vi.advanceTimersByTime(ms);
  });
const vaciar = () => act(async () => {});

const formulario = () => screen.getByRole("region", { name: "Nuevo pedido a nombre de un colportor" });
const cantidad = (producto: string) => screen.getByRole("textbox", { name: `Cantidad de ${producto}` });
const abrir = () => tocar(screen.getByRole("button", { name: "+ Cargar pedido" }));

async function armar(nota = "Me lo pidió por teléfono") {
  await escribir(within(formulario()).getByLabelText("Colportor"), "joaquin-duarte");
  await escribir(within(formulario()).getByLabelText(/^Nota/), nota);
  await escribir(cantidad("La Gran Esperanza"), "2");
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: false });
});

afterEach(() => {
  vi.useRealTimers();
  reiniciarTrabajoPendiente();
  vi.restoreAllMocks();
});

describe("QA #94 · foco al pedir la confirmación de «Eliminar borrador»", () => {
  async function conBorrador() {
    const a = acciones();
    montar(a);
    await abrir();
    await armar();
    await tocar(within(formulario()).getByRole("button", { name: "Guardar borrador" }));
    await vaciar();
    return a;
  }

  // Verificado en Chromium (1280×800): al tocar «Eliminar borrador» el botón se desmonta, el foco cae al <body> y el bloque de
  // confirmación queda debajo del borde visible del panel (top 800 de 800): quien usa teclado o lector no sabe que hay que confirmar.
  it.skip("QA #94: el foco cae al <body> al tocar «Eliminar borrador»; debe pasar al bloque de confirmación (DetalleDePedido.tsx, confirmandoEliminar)", async () => {
    await conBorrador();
    await tocar(screen.getByRole("button", { name: /^Eliminar borrador de/ }));
    const confirmacion = screen.getByRole("group", { name: "Eliminar el borrador" });
    expect(confirmacion.contains(document.activeElement)).toBe(true);
  });

  it.skip("QA #94: tras «Cancelar» la confirmación el foco cae al <body>; debe volver a «Eliminar borrador» (DetalleDePedido.tsx)", async () => {
    await conBorrador();
    await tocar(screen.getByRole("button", { name: /^Eliminar borrador de/ }));
    await tocar(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("button", { name: /^Eliminar borrador de/ })).toHaveFocus();
  });
});

describe("QA #94 · lo que viaja al servidor", () => {
  it("la nota con emoji, comillas y HTML sale tal cual (recortada), sin costo ni deuda: solo ids, cantidades y la nota", async () => {
    const a = acciones();
    montar(a);
    await abrir();
    await armar('  Ñandú 😀 <b>negrita</b> & "comillas"  ');
    await tocar(within(formulario()).getByRole("button", { name: "Guardar borrador" }));
    await vaciar();

    const enviado = a.cargarPedido.mock.calls[0]![0];
    expect(enviado.nota).toBe('Ñandú 😀 <b>negrita</b> & "comillas"');
    expect(Object.keys(enviado).sort()).toEqual(["autorizar", "colportorId", "lineas", "nota"]);
    expect(enviado.lineas).toEqual([{ productoId: expect.any(String), nombre: "La Gran Esperanza", cantidad: 2 }]);
    expect(enviado.autorizar).toBe(false);
  });

  it("una nota de solo espacios no se manda (queda sin nota) y 999999 unidades se mandan como 9.999", async () => {
    const a = acciones();
    montar(a);
    await abrir();
    await armar("     ");
    await escribir(cantidad("La Gran Esperanza"), "999999");
    expect(cantidad("La Gran Esperanza")).toHaveValue("9999");
    await tocar(within(formulario()).getByRole("button", { name: "Autorizar" }));
    await avanzar(MS_DESHACER);
    await vaciar();

    const enviado = a.cargarPedido.mock.calls[0]![0];
    expect(enviado.nota).toBeNull();
    expect(enviado.lineas[0]?.cantidad).toBe(9999);
    expect(enviado.autorizar).toBe(true);
  });

  it("dos toques seguidos en «Autorizar» del formulario no mandan dos pedidos", async () => {
    const a = acciones();
    montar(a);
    await abrir();
    await armar();
    const autorizar = within(formulario()).getByRole("button", { name: "Autorizar" });
    await tocar(autorizar);
    await tocar(autorizar);
    await avanzar(MS_DESHACER);
    await vaciar();
    expect(a.cargarPedido).toHaveBeenCalledTimes(1);
  });
});

describe("QA #94 · privacidad", () => {
  it("cargar, autorizar, deshacer y eliminar no escriben nada en la consola", async () => {
    const consola = [vi.spyOn(console, "log"), vi.spyOn(console, "error"), vi.spyOn(console, "warn"), vi.spyOn(console, "info")];
    montar();
    await abrir();
    await armar();
    await tocar(within(formulario()).getByRole("button", { name: "Guardar borrador" }));
    await vaciar();
    await tocar(screen.getByRole("button", { name: /^Eliminar borrador de/ }));
    await tocar(screen.getByRole("button", { name: "Sí, eliminar" }));
    await vaciar();
    await abrir();
    await armar();
    await tocar(within(formulario()).getByRole("button", { name: "Autorizar" }));
    await tocar(screen.getByRole("button", { name: /^Deshacer · 8 s: autorización del pedido/ }));
    for (const espia of consola) expect(espia).not.toHaveBeenCalled();
  });
});

describe("QA #94 · datos límite", () => {
  it("con 150 colportores y 120 productos el formulario abre, busca y suma sin romperse", async () => {
    const datos = crearDatosDePedidosSimulados(AHORA);
    const base = datos.paraCargarPedido!;
    datos.paraCargarPedido = {
      colportores: Array.from({ length: 150 }, (_, i) => ({ ...base.colportores[0]!, id: `c-${i}`, nombre: `Colportor Número ${String(i).padStart(3, "0")}` })),
      productos: Array.from({ length: 120 }, (_, i) => ({ ...base.productos[0]!, id: `p-${i}`, nombre: `Libro ${String(i).padStart(3, "0")}`, costoUnitario: 100 + i })),
    };
    montar(acciones(), datos);
    await abrir();

    expect(within(within(formulario()).getByLabelText("Colportor")).getAllByRole("option")).toHaveLength(151);
    expect(within(formulario()).getAllByRole("listitem")).toHaveLength(120);
    await escribir(within(formulario()).getByLabelText("Buscar producto"), "libro 07");
    expect(within(formulario()).getAllByRole("listitem")).toHaveLength(10);
    await escribir(cantidad("Libro 070"), "3");
    expect(within(formulario()).getByText("Total · 3 unidades")).toBeInTheDocument();
  });

  it("el nombre de un colportor larguísimo y sin espacios no rompe el aviso de «Deshacer»", async () => {
    const datos = crearDatosDePedidosSimulados(AHORA);
    const largo = "Z".repeat(200);
    datos.paraCargarPedido!.colportores[0] = { ...datos.paraCargarPedido!.colportores[0]!, nombre: largo };
    montar(acciones(), datos);
    await abrir();
    await escribir(within(formulario()).getByLabelText("Colportor"), datos.paraCargarPedido!.colportores[0]!.id);
    await escribir(cantidad("La Gran Esperanza"), "1");
    await tocar(within(formulario()).getByRole("button", { name: "Autorizar" }));
    const aviso = screen.getByText(/^Autorizaste el pedido de /);
    expect(aviso.className).toContain("wrap-anywhere");
  });
});

describe("QA #94 · «Despachado» ya no existe en la vista", () => {
  it("ni la pestaña, ni «Marcar despachado», ni el paso «Despachado» en el detalle de un autorizado", async () => {
    montar();
    expect(screen.getAllByRole("tab").map((t) => t.textContent?.replace(/\d+$/, "").trim())).toEqual([
      "Todos",
      "Borradores",
      "Por autorizar",
      "Autorizados",
      "Recibidos",
      "Rechazados",
      "Transferencias",
    ]);
    await tocar(screen.getByRole("tab", { name: /Autorizados/ }));
    expect(document.body.textContent).not.toMatch(/despachad/i);
  });
});
