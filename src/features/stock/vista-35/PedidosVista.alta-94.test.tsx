import { act, fireEvent, render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AccionesPedidos, DatosDePedidos, PedidoCargado, PedidoNuevo, ResultadoDeAccion } from "@/datos/stock/pedidos";
import { crearAccionesSimuladas, crearDatosDePedidosSimulados } from "@/datos/stock/pedidos/simulado";
import { MS_DESHACER } from "@/features/cuentas/vista-29/modelo";
import { hayTrabajoPendiente, reiniciarTrabajoPendiente } from "@/shell/trabajo-pendiente";

import { PedidosVista } from "./PedidosVista";

/**
 * Cargar un pedido a nombre del colportor (front-coordinadores-web#94, HU-STK-001; vista 35 grupo B del canvas del 04/12, docs#255):
 * el formulario, «Autorizar» en el mismo paso (con el «Deshacer» de 8 s), «Guardar borrador», y sobre el borrador «Autorizar»,
 * «Editar» y «Eliminar borrador». Con los casos límite de cada flujo.
 */

const AHORA = new Date("2026-10-22T18:00:00-03:00");
type Cargar = (p: PedidoNuevo) => Promise<ResultadoDeAccion<PedidoCargado>> | ResultadoDeAccion<PedidoCargado>;

const cargadoOk = (p: PedidoNuevo, numero = "#232"): ResultadoDeAccion<PedidoCargado> => ({
  ok: true,
  valor: { id: p.id ?? `pedido-${numero.slice(1)}`, numero, estado: p.autorizar ? "AUTORIZADO" : "BORRADOR", cargadoEn: AHORA.toISOString() },
});

function acciones(cargar: Cargar = (p) => cargadoOk(p), eliminar?: (id: string) => Promise<ResultadoDeAccion<{ id: string }>>) {
  return {
    ...crearAccionesSimuladas(),
    cargarPedido: vi.fn(async (p: PedidoNuevo) => cargar(p)),
    eliminarBorrador: vi.fn(eliminar ?? (async (id: string) => ({ ok: true as const, valor: { id } }))),
  } satisfies AccionesPedidos;
}

const simulados = (): DatosDePedidos => crearDatosDePedidosSimulados(AHORA);

function montar(a: AccionesPedidos = acciones(), datos = simulados()) {
  const vista = render(<PedidosVista datos={datos} acciones={a} />);
  return { ...vista, acciones: a };
}

const tocar = (el: HTMLElement) => act(async () => fireEvent.click(el));
const escribir = (el: HTMLElement, texto: string) => act(async () => fireEvent.change(el, { target: { value: texto } }));
const avanzar = (ms: number) =>
  act(async () => {
    vi.advanceTimersByTime(ms);
  });
/** Deja correr lo que está en camino (las respuestas que no esperan nada). */
const vaciar = () => act(async () => {});

const pestana = (nombre: RegExp) => screen.getByRole("tab", { name: nombre });
const fila = (numero: string) => screen.getByRole("button", { name: new RegExp(`^${numero},`) });
const detalle = (titulo: string) => screen.getByRole("region", { name: titulo });
const formulario = () => screen.getByRole("region", { name: "Nuevo pedido a nombre de un colportor" });
const botonCargar = () => screen.getByRole("button", { name: "+ Cargar pedido" });
const cantidad = (producto: string) => screen.getByRole("textbox", { name: `Cantidad de ${producto}` });

async function abrirFormulario() {
  await tocar(botonCargar());
}

/** El del canvas (35B·01): Joaquín, «me lo pidió por teléfono», 25 de La Gran Esperanza y 25 de la Revista Vida Feliz. */
async function armarElDelCanvas() {
  await escribir(within(formulario()).getByLabelText("Colportor"), "joaquin-duarte");
  await escribir(within(formulario()).getByLabelText(/^Nota/), "Me lo pidió por teléfono");
  await escribir(cantidad("La Gran Esperanza"), "25");
  await escribir(cantidad("Revista Vida Feliz"), "25");
}

const autorizarDelFormulario = () => tocar(within(formulario()).getByRole("button", { name: "Autorizar" }));
const guardarElBorrador = () => tocar(within(formulario()).getByRole("button", { name: /^Guardar borrador|Guardando/ }));

async function violaciones(raiz: Element) {
  const r = await axe.run(raiz, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: false });
});

afterEach(() => {
  vi.useRealTimers();
  reiniciarTrabajoPendiente();
});

describe("35B·01 · «+ Cargar pedido» abre el formulario al costado de la bandeja", () => {
  it("con el foco en el colportor, el costo de la casa editora sin editar y los avisos de la cuenta", async () => {
    montar();
    await abrirFormulario();

    expect(within(formulario()).getByRole("heading", { name: "Nuevo pedido a nombre de un colportor" })).toBeInTheDocument();
    expect(within(formulario()).getByText("Para cuando te lo pide de palabra.")).toBeInTheDocument();
    expect(within(formulario()).getByLabelText("Colportor")).toHaveFocus();
    expect(within(formulario()).getByText("Elegí un colportor para ver su deuda y cómo queda con el pedido.")).toBeInTheDocument();
    expect(within(formulario()).getByText("El borrador solo lo ves vos hasta que lo autorizás.")).toBeInTheDocument();
    // El costo de la casa editora se ve, pero no es un campo: nadie lo tipea.
    expect(within(formulario()).getByText("$U 1.450 c/u")).toBeInTheDocument();
    expect(within(formulario()).queryByRole("textbox", { name: /costo|precio/i })).not.toBeInTheDocument();
    expect(within(formulario()).getByText("COSTO CES")).toBeInTheDocument();
  });

  it("el colportor se elige entre los de la campaña, por nombre y con su ciudad", async () => {
    montar();
    await abrirFormulario();
    const opciones = within(within(formulario()).getByLabelText("Colportor")).getAllByRole("option").map((o) => o.textContent);
    expect(opciones[0]).toBe("Elegí un colportor");
    expect(opciones).toContain("Joaquín Duarte · Rivera");
    expect(opciones).toContain("Sofía Cabral · Artigas");
    expect([...opciones].slice(1)).toEqual([...opciones].slice(1).sort((a, b) => a.localeCompare(b, "es", { sensitivity: "base" })));
  });

  it("al armarlo muestra el total, la deuda con el pedido y el aviso del límite (solo avisa)", async () => {
    montar();
    await abrirFormulario();
    await armarElDelCanvas();

    const f = within(formulario());
    expect(f.getByText("Total · 50 unidades")).toBeInTheDocument();
    expect(f.getByText("$U 41.000")).toBeInTheDocument();
    expect(f.getByText("CUENTA DE JOAQUÍN")).toBeInTheDocument();
    expect(f.getByText("$U 12.400")).toBeInTheDocument();
    expect(f.getByText("$U 53.400")).toBeInTheDocument();
    expect(f.getByText("Con este pedido la deuda de Joaquín queda en $U 53.400 y supera el límite de $U 50.000 por $U 3.400. Podés autorizarlo igual.")).toBeInTheDocument();
    expect(f.getByText("Al autorizar se suma $U 41.000 a la deuda de Joaquín. El borrador solo lo ves vos.")).toBeInTheDocument();
    expect(f.getByRole("button", { name: "Autorizar" })).not.toHaveAttribute("aria-disabled", "true");
  });

  it("sin acciones para cargar, «+ Cargar pedido» queda como acción no disponible", async () => {
    const { decidir, editarLimite } = crearAccionesSimuladas() as Required<Pick<AccionesPedidos, "decidir" | "editarLimite">>;
    montar({ decidir, editarLimite });
    const boton = screen.getByRole("button", { name: "Cargar pedido" });
    expect(boton).toHaveAttribute("aria-disabled", "true");
    await tocar(boton);
    expect(screen.queryByRole("region", { name: "Nuevo pedido a nombre de un colportor" })).not.toBeInTheDocument();
  });

  it("sin la lista de a quién y qué se puede pedir (la fuente no la trae) tampoco se ofrece", () => {
    const datos = simulados();
    delete datos.paraCargarPedido;
    montar(acciones(), datos);
    expect(screen.getByRole("button", { name: "Cargar pedido" })).toHaveAttribute("aria-disabled", "true");
  });

  it("cumple las reglas de accesibilidad de axe, vacío y armado", async () => {
    vi.useRealTimers();
    const { container } = montar();
    await abrirFormulario();
    expect(await violaciones(container)).toEqual([]);
    await armarElDelCanvas();
    expect(await violaciones(container)).toEqual([]);
  });
});

describe("35B·02 · faltan datos", () => {
  it("el aviso de arriba dice qué falta, cada campo lo repite y lo ya cargado no se pierde", async () => {
    const a = acciones();
    montar(a);
    await abrirFormulario();
    await escribir(within(formulario()).getByLabelText(/^Nota/), "Me lo pidió por teléfono");
    await autorizarDelFormulario();

    const f = within(formulario());
    expect(f.getByRole("alert")).toHaveTextContent("Falta elegir el colportor y agregar al menos un producto.");
    expect(f.getByText("Elegí a quién es el pedido.")).toBeInTheDocument();
    expect(f.getByText("Agregá al menos un producto con el +.")).toBeInTheDocument();
    expect(f.getByLabelText("Colportor")).toHaveAttribute("aria-invalid", "true");
    expect(f.getByLabelText("Colportor")).toHaveFocus();
    expect(f.getByLabelText(/^Nota/)).toHaveValue("Me lo pidió por teléfono");
    expect(a.cargarPedido).not.toHaveBeenCalled();
    expect(hayTrabajoPendiente()).toBe(false);

    // Elegido el colportor, el aviso pasa a decir solo lo que falta.
    await escribir(f.getByLabelText("Colportor"), "joaquin-duarte");
    expect(f.getByRole("alert")).toHaveTextContent("Falta agregar al menos un producto.");
    await tocar(f.getByRole("button", { name: "Guardar borrador" }));
    expect(f.getByLabelText("Buscar producto")).toHaveFocus();
    expect(a.cargarPedido).not.toHaveBeenCalled();
  });

  it("cumple las reglas de accesibilidad de axe con los errores a la vista", async () => {
    vi.useRealTimers();
    const { container } = montar();
    await abrirFormulario();
    await tocar(within(formulario()).getByRole("button", { name: "Autorizar" }));
    expect(await violaciones(container)).toEqual([]);
  });
});

describe("35B·03 · guardar el borrador", () => {
  it("queda en «Borradores» a su nombre: sin deuda, sin salir al colportor, con Autorizar, Editar y Eliminar", async () => {
    const a = acciones();
    montar(a);
    await abrirFormulario();
    await armarElDelCanvas();
    await guardarElBorrador();
    await vaciar();

    expect(a.cargarPedido).toHaveBeenCalledTimes(1);
    expect(a.cargarPedido).toHaveBeenCalledWith({
      colportorId: "joaquin-duarte",
      nota: "Me lo pidió por teléfono",
      lineas: [
        { productoId: "producto-la-gran-esperanza", nombre: "La Gran Esperanza", cantidad: 25 },
        { productoId: "producto-revista-vida-feliz", nombre: "Revista Vida Feliz", cantidad: 25 },
      ],
      autorizar: false,
    });
    expect(screen.queryByRole("region", { name: "Nuevo pedido a nombre de un colportor" })).not.toBeInTheDocument();
    expect(screen.getByText("✓ Guardaste el borrador del pedido de Joaquín. Solo lo ves vos y todavía no suma deuda.")).toBeInTheDocument();
    expect(pestana(/^Borradores/)).toHaveAttribute("aria-selected", "true");
    expect(pestana(/^Borradores/)).toHaveTextContent("1");
    expect(fila("#232")).toHaveAttribute("aria-current", "true");
    expect(fila("#232")).toHaveAccessibleName(/Joaquín Duarte, 2 productos · 50 unidades, \$U 41\.000, .*, Borrador$/);

    const d = detalle("Pedido #232");
    expect(within(d).getByText("Borrador", { selector: "span" })).toBeInTheDocument();
    expect(within(d).getByText(/Rivera · cargado por vos/)).toBeInTheDocument();
    expect(within(d).getByText("Mientras sea borrador no suma deuda y Joaquín no lo ve. Nota: “Me lo pidió por teléfono”.")).toBeInTheDocument();
    // La deuda no cambió: «Deuda actual» sin «ya incluye» y «Deuda con el pedido» como si se autorizara.
    expect(within(d).getByText("Deuda actual").closest("div")).toHaveTextContent("$U 12.400");
    expect(within(d).queryByText("ya incluye este pedido")).not.toBeInTheDocument();
    expect(within(d).getByText("Deuda con el pedido").closest("div")).toHaveTextContent("$U 53.400");
    expect(within(d).getByRole("button", { name: /^Autorizar/ })).toBeInTheDocument();
    expect(within(d).getByRole("button", { name: /^Editar/ })).toBeInTheDocument();
    expect(within(d).getByRole("button", { name: /^Eliminar borrador/ })).toBeInTheDocument();
    expect(within(d).queryByRole("button", { name: /^Rechazar/ })).not.toBeInTheDocument();
    const pasos = within(within(d).getByRole("list", { name: "Estado del pedido" })).getAllByRole("listitem");
    expect(pasos.map((p) => p.textContent)).toEqual(["Borrador (estado actual)", "Autorizado (falta)", "Recibido (falta)"]);
    // Nadie lo ve en «Por autorizar»: ahí no hay nada nuevo.
    await tocar(pestana(/^Por autorizar/));
    expect(pestana(/^Por autorizar/)).toHaveTextContent("4");
  });

  it("si falla, el formulario sigue con todo lo cargado, el aviso dice qué pasó y los botones vuelven", async () => {
    const a = acciones(() => ({ ok: false, causa: "sin-conexion" }));
    montar(a);
    await abrirFormulario();
    await armarElDelCanvas();
    await guardarElBorrador();
    await vaciar();

    expect(screen.getByRole("alert")).toHaveTextContent(/guardar el borrador/);
    expect(screen.getByRole("alert")).toHaveTextContent("Lo que cargaste sigue en el formulario.");
    expect(within(formulario()).getByLabelText("Colportor")).toHaveValue("joaquin-duarte");
    expect(cantidad("La Gran Esperanza")).toHaveValue("25");
    expect(within(formulario()).getByRole("button", { name: "Guardar borrador" })).not.toHaveAttribute("aria-disabled", "true");
    expect(pestana(/^Borradores/)).toHaveTextContent("0");

    // Se puede volver a intentar.
    a.cargarPedido.mockImplementationOnce(async (p) => cargadoOk(p));
    await guardarElBorrador();
    await vaciar();
    expect(a.cargarPedido).toHaveBeenCalledTimes(2);
    expect(pestana(/^Borradores/)).toHaveTextContent("1");
  });

  it("el doble toque no guarda dos veces y mientras guarda no se puede tocar nada que lo pise", async () => {
    let responder!: (r: ResultadoDeAccion<PedidoCargado>) => void;
    const a = acciones(() => new Promise((res) => (responder = res)));
    montar(a);
    await abrirFormulario();
    await armarElDelCanvas();
    await guardarElBorrador();
    expect(screen.getByRole("button", { name: "Guardando…" })).toHaveAttribute("aria-disabled", "true");
    await tocar(screen.getByRole("button", { name: "Guardando…" }));
    await tocar(within(formulario()).getByRole("button", { name: "Autorizar" }));
    await tocar(within(formulario()).getByRole("button", { name: "Cerrar sin guardar" }));
    await escribir(cantidad("La Gran Esperanza"), "99");
    expect(a.cargarPedido).toHaveBeenCalledTimes(1);
    expect(cantidad("La Gran Esperanza")).toHaveValue("25");
    expect(formulario()).toBeInTheDocument();
    expect(hayTrabajoPendiente()).toBe(true);

    await act(async () => responder(cargadoOk({ colportorId: "", nota: null, lineas: [], autorizar: false })));
    expect(a.cargarPedido).toHaveBeenCalledTimes(1);
    expect(pestana(/^Borradores/)).toHaveTextContent("1");
    expect(hayTrabajoPendiente()).toBe(false);
  });
});

describe("35B·04 · autorizar al cargarlo", () => {
  it("se ve autorizado y suma deuda ya, con «Deshacer» 8 s: recién al cerrarse el plazo sale al servidor", async () => {
    const a = acciones();
    montar(a);
    await abrirFormulario();
    await armarElDelCanvas();
    await autorizarDelFormulario();

    expect(screen.queryByRole("region", { name: "Nuevo pedido a nombre de un colportor" })).not.toBeInTheDocument();
    expect(screen.getByText("Autorizaste el pedido de Joaquín: se suman $U 41.000 a su deuda cuando se cierre este aviso.")).toBeInTheDocument();
    expect(pestana(/^Autorizados/)).toHaveAttribute("aria-selected", "true");
    expect(pestana(/^Autorizados/)).toHaveTextContent("4");
    // Lo cargó y autorizó el coordinador: no pasó por «Por autorizar».
    expect(pestana(/^Por autorizar/)).toHaveTextContent("4");
    expect(fila("#232")).toHaveAttribute("aria-current", "true");
    const d = detalle("Pedido #232");
    expect(within(d).getByText("Autorizado", { selector: "span" })).toBeInTheDocument();
    expect(within(d).getByText("Lo cargaste y lo autorizaste vos. Nota: “Me lo pidió por teléfono”. Joaquín lo confirma como recibido desde el celular cuando le llegan los libros.")).toBeInTheDocument();
    expect(within(d).getByText("Deuda actual").closest("div")).toHaveTextContent("$U 53.400");
    expect(within(d).getByText("ya incluye este pedido")).toBeInTheDocument();
    const pasos = within(within(d).getByRole("list", { name: "Estado del pedido" })).getAllByRole("listitem");
    expect(pasos.map((p) => p.textContent)).toEqual(["✓Borrador (hecho)", "✓Autorizado (hecho)", "Recibido · lo confirma Joaquín (estado actual)"]);
    expect(within(d).queryByRole("button", { name: /^Autorizar|^Rechazar|^Editar/ })).not.toBeInTheDocument();
    expect(a.cargarPedido).not.toHaveBeenCalled();
    expect(hayTrabajoPendiente()).toBe(true);

    await avanzar(MS_DESHACER - 1);
    expect(a.cargarPedido).not.toHaveBeenCalled();
    await avanzar(1);
    expect(a.cargarPedido).toHaveBeenCalledTimes(1);
    expect(a.cargarPedido).toHaveBeenCalledWith(expect.objectContaining({ colportorId: "joaquin-duarte", nota: "Me lo pidió por teléfono", autorizar: true }));
    expect(screen.queryByRole("button", { name: /^Deshacer/ })).not.toBeInTheDocument();
    expect(fila("#232")).toBeInTheDocument();
    expect(hayTrabajoPendiente()).toBe(false);
  });

  it("«Deshacer» devuelve todo al formulario con lo cargado y la deuda como estaba: nada sale al servidor", async () => {
    const a = acciones();
    montar(a);
    await abrirFormulario();
    await armarElDelCanvas();
    await autorizarDelFormulario();
    await tocar(screen.getByRole("button", { name: "Deshacer · 8 s: autorización del pedido #232" }));

    expect(screen.queryByRole("button", { name: /^#232,/ })).not.toBeInTheDocument();
    expect(pestana(/^Autorizados/)).toHaveTextContent("3");
    expect(within(formulario()).getByLabelText("Colportor")).toHaveValue("joaquin-duarte");
    expect(within(formulario()).getByLabelText(/^Nota/)).toHaveValue("Me lo pidió por teléfono");
    expect(cantidad("La Gran Esperanza")).toHaveValue("25");
    expect(within(formulario()).getByText("$U 12.400")).toBeInTheDocument();
    await avanzar(MS_DESHACER * 2);
    expect(a.cargarPedido).not.toHaveBeenCalled();
    expect(hayTrabajoPendiente()).toBe(false);
  });

  it("si el servidor no lo acepta, el pedido sale de la bandeja, la deuda vuelve y el formulario reabre con todo", async () => {
    const a = acciones(() => ({ ok: false, causa: "rechazado", mensaje: "Ese producto ya no se pide." }));
    montar(a);
    await abrirFormulario();
    await armarElDelCanvas();
    await autorizarDelFormulario();
    await avanzar(MS_DESHACER);
    await vaciar();

    expect(screen.getByRole("alert")).toHaveTextContent("Ese producto ya no se pide. No se perdió nada de lo que cargaste.");
    expect(screen.queryByRole("button", { name: /^#232,/ })).not.toBeInTheDocument();
    expect(pestana(/^Autorizados/)).toHaveTextContent("3");
    expect(within(formulario()).getByLabelText("Colportor")).toHaveValue("joaquin-duarte");
    expect(cantidad("Revista Vida Feliz")).toHaveValue("25");
    expect(within(formulario()).getByText("$U 12.400")).toBeInTheDocument();
    expect(within(formulario()).getByRole("button", { name: "Autorizar" })).not.toHaveAttribute("aria-disabled", "true");
    expect(hayTrabajoPendiente()).toBe(false);
  });

  it("si no sale y ya hay otro pedido a medio cargar, no se le pisa: el aviso deja «Abrir de nuevo»", async () => {
    const a = acciones(() => ({ ok: false, causa: "sin-conexion" }));
    montar(a);
    await abrirFormulario();
    await armarElDelCanvas();
    await autorizarDelFormulario();

    // Mientras corre el plazo, empieza otro pedido.
    await abrirFormulario();
    await escribir(within(formulario()).getByLabelText("Colportor"), "micaela-rodriguez");
    await avanzar(MS_DESHACER);
    await vaciar();

    expect(within(formulario()).getByLabelText("Colportor")).toHaveValue("micaela-rodriguez");
    expect(screen.getByRole("alert")).toHaveTextContent(/Terminá o cerrá el pedido que tenés abierto/);
    await tocar(screen.getByRole("button", { name: "Abrir de nuevo" }));
    expect(screen.getByText(/antes de abrir este/)).toBeInTheDocument();
    expect(within(formulario()).getByLabelText("Colportor")).toHaveValue("micaela-rodriguez");

    await tocar(within(formulario()).getByRole("button", { name: "Cerrar sin guardar" }));
    await tocar(screen.getByRole("button", { name: "Abrir de nuevo" }));
    expect(within(formulario()).getByLabelText("Colportor")).toHaveValue("joaquin-duarte");
    expect(cantidad("La Gran Esperanza")).toHaveValue("25");
  });

  it("dos pedidos seguidos antes de que termine el primero no se pisan ni se pierde ninguno", async () => {
    const a = acciones((p) => cargadoOk(p, p.colportorId === "joaquin-duarte" ? "#232" : "#233"));
    montar(a);
    await abrirFormulario();
    await armarElDelCanvas();
    await autorizarDelFormulario();

    await abrirFormulario();
    await escribir(within(formulario()).getByLabelText("Colportor"), "micaela-rodriguez");
    await escribir(cantidad("Historias para Niños"), "3");
    await autorizarDelFormulario();

    expect(screen.getAllByRole("button", { name: /^Deshacer · 8 s: autorización del pedido/ })).toHaveLength(2);
    expect(pestana(/^Autorizados/)).toHaveTextContent("5");
    await avanzar(MS_DESHACER);
    await vaciar();
    expect(a.cargarPedido).toHaveBeenCalledTimes(2);
    expect(a.cargarPedido.mock.calls.map(([p]) => p.colportorId).sort()).toEqual(["joaquin-duarte", "micaela-rodriguez"]);
    expect(pestana(/^Autorizados/)).toHaveTextContent("5");
    expect(hayTrabajoPendiente()).toBe(false);
  });

  it("si la base le da otro número, la bandeja lo cambia y sigue abierto el mismo pedido", async () => {
    const a = acciones(() => ({ ok: true, valor: { id: "pedido-de-la-base", numero: "#240", estado: "AUTORIZADO", cargadoEn: AHORA.toISOString() } }));
    montar(a);
    await abrirFormulario();
    await armarElDelCanvas();
    await autorizarDelFormulario();
    await avanzar(MS_DESHACER);
    await vaciar();
    expect(fila("#240")).toHaveAttribute("aria-current", "true");
    expect(screen.queryByRole("button", { name: /^#232,/ })).not.toBeInTheDocument();
  });

  it("sumar la deuda se ve también en los otros pedidos del mismo colportor y se devuelve exacta al deshacer", async () => {
    const datos = simulados();
    montar(acciones(), datos);
    await abrirFormulario();
    await escribir(within(formulario()).getByLabelText("Colportor"), "valentina-silva");
    await escribir(cantidad("La Gran Esperanza"), "2");
    await autorizarDelFormulario();
    // Valentina tiene el #224 autorizado: su deuda de hoy ya lleva lo nuevo ($U 31.000 + $U 2.900).
    await tocar(pestana(/^Todos/));
    await tocar(fila("#224"));
    expect(within(detalle("Pedido #224")).getByText("Deuda actual").closest("div")).toHaveTextContent("$U 33.900");
    await tocar(screen.getByRole("button", { name: /^Deshacer · 8 s: autorización del pedido/ }));
    // Lo cargado vuelve al formulario; se cierra para volver a mirar la bandeja.
    await tocar(within(formulario()).getByRole("button", { name: "Cerrar sin guardar" }));
    await tocar(pestana(/^Todos/));
    await tocar(fila("#224"));
    expect(within(detalle("Pedido #224")).getByText("Deuda actual").closest("div")).toHaveTextContent("$U 31.000");
  });
});

describe("el borrador: Autorizar, Editar y Eliminar", () => {
  async function conBorrador(a = acciones()) {
    montar(a);
    await abrirFormulario();
    await armarElDelCanvas();
    await guardarElBorrador();
    await vaciar();
    return a;
  }

  it("«Autorizar» lo pasa a autorizado con 8 s de «Deshacer»; deshacer lo devuelve a «Borradores»", async () => {
    const a = await conBorrador();
    await tocar(within(detalle("Pedido #232")).getByRole("button", { name: /^Autorizar/ }));
    expect(pestana(/^Autorizados/)).toHaveAttribute("aria-selected", "true");
    expect(pestana(/^Borradores/)).toHaveTextContent("0");
    expect(within(detalle("Pedido #232")).getByText("Deuda actual").closest("div")).toHaveTextContent("$U 53.400");

    await tocar(screen.getByRole("button", { name: "Deshacer · 8 s: autorización del pedido #232" }));
    expect(pestana(/^Borradores/)).toHaveAttribute("aria-selected", "true");
    expect(pestana(/^Borradores/)).toHaveTextContent("1");
    expect(within(detalle("Pedido #232")).getByText("Deuda actual").closest("div")).toHaveTextContent("$U 12.400");
    await avanzar(MS_DESHACER * 2);
    expect(a.cargarPedido).toHaveBeenCalledTimes(1);

    // Sin deshacer: sale con el mismo id y autorizar.
    await tocar(within(detalle("Pedido #232")).getByRole("button", { name: /^Autorizar/ }));
    await avanzar(MS_DESHACER);
    await vaciar();
    expect(a.cargarPedido).toHaveBeenCalledTimes(2);
    expect(a.cargarPedido).toHaveBeenLastCalledWith(expect.objectContaining({ id: "pedido-232", autorizar: true }));
    expect(fila("#232")).toBeInTheDocument();
  });

  it("si no sale, el pedido vuelve a ser borrador con su deuda como estaba", async () => {
    const a = await conBorrador();
    a.cargarPedido.mockImplementationOnce(async () => ({ ok: false, causa: "sin-conexion" }));
    await tocar(within(detalle("Pedido #232")).getByRole("button", { name: /^Autorizar/ }));
    await avanzar(MS_DESHACER);
    await vaciar();

    expect(screen.getByRole("alert")).toHaveTextContent(/autorizar el pedido de Joaquín Duarte.*Sigue como borrador\./);
    expect(pestana(/^Borradores/)).toHaveTextContent("1");
    expect(pestana(/^Autorizados/)).toHaveTextContent("3");
    await tocar(pestana(/^Borradores/));
    expect(within(detalle("Pedido #232")).getByText("Deuda actual").closest("div")).toHaveTextContent("$U 12.400");
  });

  it("«Editar» abre el mismo formulario con lo cargado, y guardar conserva el número", async () => {
    const a = await conBorrador();
    await tocar(within(detalle("Pedido #232")).getByRole("button", { name: /^Editar/ }));
    expect(within(formulario()).getByLabelText("Colportor")).toHaveValue("joaquin-duarte");
    expect(within(formulario()).getByLabelText(/^Nota/)).toHaveValue("Me lo pidió por teléfono");
    expect(cantidad("La Gran Esperanza")).toHaveValue("25");
    expect(within(formulario()).getByText("Estás editando un borrador: sigue sin sumar deuda hasta que lo autorices.")).toBeInTheDocument();

    await escribir(cantidad("La Gran Esperanza"), "10");
    await guardarElBorrador();
    await vaciar();
    expect(a.cargarPedido).toHaveBeenLastCalledWith(expect.objectContaining({ id: "pedido-232", autorizar: false }));
    expect(pestana(/^Borradores/)).toHaveTextContent("1");
    expect(fila("#232")).toHaveAccessibleName(/2 productos · 35 unidades, \$U 19\.250,/);
  });

  it("«Eliminar borrador» pide confirmación; cancelar no borra, confirmar sí", async () => {
    const a = await conBorrador();
    await tocar(within(detalle("Pedido #232")).getByRole("button", { name: /^Eliminar borrador/ }));
    expect(screen.getByText("¿Eliminás este borrador? No suma deuda, pero no se puede recuperar.")).toBeInTheDocument();
    await tocar(screen.getByRole("button", { name: "Cancelar" }));
    expect(a.eliminarBorrador).not.toHaveBeenCalled();
    expect(fila("#232")).toBeInTheDocument();

    await tocar(within(detalle("Pedido #232")).getByRole("button", { name: /^Eliminar borrador/ }));
    await tocar(screen.getByRole("button", { name: "Sí, eliminar" }));
    await vaciar();
    expect(a.eliminarBorrador).toHaveBeenCalledWith("pedido-232");
    expect(screen.queryByRole("button", { name: /^#232,/ })).not.toBeInTheDocument();
    expect(pestana(/^Borradores/)).toHaveTextContent("0");
    expect(screen.getByText("✓ Eliminaste el borrador #232 de Joaquín Duarte.")).toBeInTheDocument();
    expect(pestana(/^Borradores/)).toHaveFocus();
  });

  it("si no se pudo eliminar, el borrador sigue y el botón vuelve; el doble toque no manda dos veces", async () => {
    let responder!: (r: ResultadoDeAccion<{ id: string }>) => void;
    const a = await conBorrador(acciones(undefined, () => new Promise((res) => (responder = res))));
    await tocar(within(detalle("Pedido #232")).getByRole("button", { name: /^Eliminar borrador/ }));
    await tocar(screen.getByRole("button", { name: "Sí, eliminar" }));
    await tocar(screen.getByRole("button", { name: "Eliminando…" }));
    expect(a.eliminarBorrador).toHaveBeenCalledTimes(1);

    await act(async () => responder({ ok: false, causa: "sin-conexion" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/eliminar el borrador #232.*Sigue en «Borradores»\./);
    expect(fila("#232")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sí, eliminar" })).not.toHaveAttribute("aria-disabled", "true");
  });

  it("un borrador con un producto que ya no está en el catálogo no se autoriza sin revisarlo", async () => {
    // El catálogo cambió después de guardar el borrador: una de sus líneas ya no se puede pedir.
    const datos = simulados();
    const base = datos.pedidos[0];
    datos.pedidos = [
      {
        ...base,
        id: "pedido-232",
        numero: "#232",
        estado: "BORRADOR",
        cargadoPorElCoordinador: true,
        lineas: [{ productoId: "producto-que-ya-no-esta", nombre: "Un libro que ya no se pide", cantidad: 2, costoUnitario: 100 }],
      },
      ...datos.pedidos.slice(1),
    ];
    const a = acciones();
    montar(a, datos);
    await tocar(pestana(/^Borradores/));
    await tocar(within(detalle("Pedido #232")).getByRole("button", { name: /^Autorizar/ }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Algún producto de este borrador ya no está en el catálogo/);
    expect(pestana(/^Borradores/)).toHaveTextContent("1");
    await avanzar(MS_DESHACER * 2);
    expect(a.cargarPedido).not.toHaveBeenCalled();
  });
});

describe("casos límite del formulario", () => {
  it("cerrar con ✕ descarta lo cargado y devuelve el foco a «+ Cargar pedido»", async () => {
    const a = acciones();
    montar(a);
    await abrirFormulario();
    await armarElDelCanvas();
    await tocar(within(formulario()).getByRole("button", { name: "Cerrar sin guardar" }));
    expect(screen.queryByRole("region", { name: "Nuevo pedido a nombre de un colportor" })).not.toBeInTheDocument();
    expect(botonCargar()).toHaveFocus();
    await abrirFormulario();
    expect(within(formulario()).getByLabelText("Colportor")).toHaveValue("");
    expect(a.cargarPedido).not.toHaveBeenCalled();
  });

  it("volver atrás y reentrar: un formulario con lo escrito no se pierde por tocar una fila o una pestaña", async () => {
    montar();
    await abrirFormulario();
    await armarElDelCanvas();
    await tocar(pestana(/^Recibidos/));
    expect(cantidad("La Gran Esperanza")).toHaveValue("25");
    await tocar(fila("#214"));
    expect(screen.getByText(/Tenés un pedido a medio cargar/)).toBeInTheDocument();
    expect(cantidad("La Gran Esperanza")).toHaveValue("25");
  });

  it("un formulario vacío sí se cierra al elegir otro pedido, y «+ Cargar pedido» con uno abierto solo lleva el foco", async () => {
    montar();
    await abrirFormulario();
    await tocar(botonCargar());
    expect(within(formulario()).getByLabelText("Colportor")).toHaveFocus();
    await tocar(fila("#231"));
    expect(screen.queryByRole("region", { name: "Nuevo pedido a nombre de un colportor" })).not.toBeInTheDocument();
    expect(detalle("Pedido #231")).toBeInTheDocument();
  });

  it("las cantidades: solo enteros, de cero a 9.999, con sumar y quitar", async () => {
    montar();
    await abrirFormulario();
    const c = cantidad("La Gran Esperanza");
    await escribir(c, "abc");
    expect(c).toHaveValue("0");
    await escribir(c, "12");
    expect(c).toHaveValue("12");
    // Lo que no es dígito se ignora (no se juntan los que quedan): «1.5» no es 15 y «-5» no es 5 (decisión del mapa, QA de #246).
    await escribir(c, "12 libros");
    expect(c).toHaveValue("12");
    await escribir(c, "1.5");
    expect(c).toHaveValue("12");
    await escribir(c, "-5");
    expect(c).toHaveValue("12");
    await escribir(c, "");
    expect(c).toHaveValue("0");
    await escribir(c, "5");
    expect(c).toHaveValue("5");
    await escribir(c, "999999");
    expect(c).toHaveValue("9999");
    expect(screen.getByRole("button", { name: "Agregar uno de La Gran Esperanza" })).toHaveAttribute("aria-disabled", "true");
    await tocar(screen.getByRole("button", { name: "Agregar uno de La Gran Esperanza" }));
    expect(c).toHaveValue("9999");
    await escribir(c, "1");
    await tocar(screen.getByRole("button", { name: "Quitar uno de La Gran Esperanza" }));
    expect(c).toHaveValue("0");
    expect(screen.getByRole("button", { name: "Quitar uno de La Gran Esperanza" })).toHaveAttribute("aria-disabled", "true");
    await tocar(screen.getByRole("button", { name: "Quitar uno de La Gran Esperanza" }));
    expect(c).toHaveValue("0");
    await tocar(screen.getByRole("button", { name: "Agregar uno de La Gran Esperanza" }));
    expect(c).toHaveValue("1");
  });

  it("un pedido enorme muestra el monto sin romper la fila ni el total", async () => {
    montar();
    await abrirFormulario();
    await escribir(within(formulario()).getByLabelText("Colportor"), "joaquin-duarte");
    await escribir(cantidad("Vida Sana · 3 tomos"), "9999");
    expect(within(formulario()).getByText("Total · 9999 unidades")).toBeInTheDocument();
    expect(within(formulario()).getAllByText("$U 28.997.100")).toHaveLength(2);
  });

  it("buscar producto y filtrar por Libros o Revistas; sin resultados, dice qué hacer y lo ya cargado no se pierde", async () => {
    montar();
    await abrirFormulario();
    await escribir(cantidad("La Gran Esperanza"), "4");
    const f = within(formulario());

    await tocar(f.getByRole("button", { name: "Revistas" }));
    expect(f.getByRole("button", { name: "Revistas" })).toHaveAttribute("aria-pressed", "true");
    expect(f.queryByRole("textbox", { name: "Cantidad de La Gran Esperanza" })).not.toBeInTheDocument();
    expect(f.getByRole("textbox", { name: "Cantidad de Revista Salud y Hogar" })).toBeInTheDocument();

    await tocar(f.getByRole("button", { name: "Todos" }));
    await escribir(f.getByLabelText("Buscar producto"), "ninos");
    expect(f.getByRole("textbox", { name: "Cantidad de Historias para Niños" })).toBeInTheDocument();
    expect(f.queryByRole("textbox", { name: "Cantidad de La Gran Esperanza" })).not.toBeInTheDocument();

    await escribir(f.getByLabelText("Buscar producto"), "zzz");
    expect(f.getByText("No hay productos con ese nombre. Probá con otro o con «Todos».")).toBeInTheDocument();
    await escribir(f.getByLabelText("Buscar producto"), "");
    expect(cantidad("La Gran Esperanza")).toHaveValue("4");
  });

  it("la nota lleva un contador n/500: pasarse marca el error y no deja autorizar ni guardar, sin perder lo escrito", async () => {
    const a = acciones();
    montar(a);
    await abrirFormulario();
    await escribir(within(formulario()).getByLabelText("Colportor"), "joaquin-duarte");
    await escribir(cantidad("La Gran Esperanza"), "1");
    const nota = within(formulario()).getByLabelText(/^Nota/);
    expect(nota).not.toHaveAttribute("maxlength");
    expect(within(formulario()).getByText("0/500")).toBeInTheDocument();

    await escribir(nota, "x".repeat(500));
    expect(within(formulario()).getByText("500/500")).toBeInTheDocument();
    expect(within(formulario()).queryByText(/La nota es muy larga/)).not.toBeInTheDocument();

    await escribir(nota, "x".repeat(700));
    expect(within(formulario()).getByText("700/500")).toBeInTheDocument();
    expect(within(formulario()).getByText("La nota es muy larga: usá hasta 500 caracteres.")).toBeInTheDocument();
    expect(nota).toHaveAttribute("aria-invalid", "true");
    await guardarElBorrador();
    await autorizarDelFormulario();
    expect(a.cargarPedido).not.toHaveBeenCalled();
    expect(nota).toHaveFocus();
    expect(nota).toHaveValue("x".repeat(700));

    await escribir(nota, "x".repeat(500));
    await guardarElBorrador();
    await vaciar();
    expect(a.cargarPedido).toHaveBeenCalledTimes(1);
  });

  it("los botones del formulario y los del detalle quedan fijos al pie del panel (no se pierden al desplazar)", async () => {
    montar();
    await abrirFormulario();
    const pie = within(formulario()).getByRole("button", { name: "Autorizar" }).parentElement!;
    expect(pie).toHaveClass("sticky", "bottom-0");
    expect(within(formulario()).getByRole("button", { name: "Guardar borrador" }).parentElement).toBe(pie);
    await tocar(within(formulario()).getByRole("button", { name: "Cerrar sin guardar" }));
    await tocar(fila("#231"));
    expect(within(detalle("Pedido #231")).getByRole("button", { name: /^Autorizar/ }).parentElement).toHaveClass("sticky", "bottom-0");
    await tocar(within(detalle("Pedido #231")).getByRole("button", { name: /^Rechazar/ }));
    expect(within(detalle("Pedido #231")).getByRole("button", { name: "Confirmar rechazo" }).closest(".sticky")).not.toBeNull();
  });

  it("la nota es opcional y no se manda vacía", async () => {
    const a = acciones();
    montar(a);
    await abrirFormulario();
    await escribir(within(formulario()).getByLabelText("Colportor"), "joaquin-duarte");
    await escribir(cantidad("La Gran Esperanza"), "1");
    await escribir(within(formulario()).getByLabelText(/^Nota/), "   ");
    await guardarElBorrador();
    await vaciar();
    expect(a.cargarPedido).toHaveBeenCalledWith(expect.objectContaining({ nota: null }));
  });

  it("sin colportores en la campaña el formulario lo dice y no se puede guardar", async () => {
    const datos = simulados();
    datos.paraCargarPedido = { colportores: [], productos: datos.paraCargarPedido!.productos };
    const a = acciones();
    montar(a, datos);
    await abrirFormulario();
    expect(within(formulario()).getByText("Todavía no hay colportores en la campaña para cargarles un pedido.")).toBeInTheDocument();
    expect(within(formulario()).getByLabelText("Colportor")).toBeDisabled();
    await autorizarDelFormulario();
    expect(a.cargarPedido).not.toHaveBeenCalled();
  });

  it("sin productos para pedir lo dice", async () => {
    const datos = simulados();
    datos.paraCargarPedido = { colportores: datos.paraCargarPedido!.colportores, productos: [] };
    montar(acciones(), datos);
    await abrirFormulario();
    expect(within(formulario()).getByText("Todavía no hay productos para pedir.")).toBeInTheDocument();
  });

  it("con la campaña vacía se puede cargar el primer pedido desde el vacío", async () => {
    const datos = { ...simulados(), pedidos: [], transferencias: [] };
    montar(acciones(), datos);
    expect(screen.getByRole("status")).toHaveTextContent(/cargalo vos con «\+ Cargar pedido»/);
    await abrirFormulario();
    expect(formulario()).toBeInTheDocument();
    await escribir(within(formulario()).getByLabelText("Colportor"), "joaquin-duarte");
    await escribir(cantidad("La Gran Esperanza"), "1");
    await autorizarDelFormulario();
    expect(fila("#1")).toBeInTheDocument();
  });

  it("si la ciudad que se mira no es la del pedido, pasa a verse la de su ciudad", async () => {
    montar();
    await tocar(within(screen.getByRole("navigation", { name: "Ciudades" })).getByRole("button", { name: /^Artigas/ }));
    await abrirFormulario();
    await escribir(within(formulario()).getByLabelText("Colportor"), "joaquin-duarte");
    await escribir(cantidad("La Gran Esperanza"), "1");
    await autorizarDelFormulario();
    expect(screen.getByRole("heading", { level: 2, name: "Rivera" })).toBeInTheDocument();
    expect(fila("#232")).toBeInTheDocument();
  });
});

describe("«Despachado» ya no se usa (docs#249)", () => {
  it("no hay pestaña «Despachados» y un pedido que la base traiga despachado se ve «Autorizado»", async () => {
    const datos = simulados();
    datos.pedidos = datos.pedidos.map((p) => (p.numero === "#224" ? { ...p, estado: "DESPACHADO" as const } : p));
    montar(acciones(), datos);
    expect(screen.queryByRole("tab", { name: /Despachados/ })).not.toBeInTheDocument();
    await tocar(pestana(/^Autorizados/));
    expect(fila("#224")).toHaveAccessibleName(/Autorizado$/);
    expect(screen.queryByText(/Despachado/)).not.toBeInTheDocument();
  });
});
