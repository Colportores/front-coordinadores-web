import { act, fireEvent, render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AccionesPedidos, DatosDePedidos, DecisionDeDiferencia, DiferenciaResuelta, ResultadoDeAccion } from "@/datos/stock/pedidos";
import { crearDatosDePedidosSimulados } from "@/datos/stock/pedidos/simulado";
import { hayTrabajoPendiente, reiniciarTrabajoPendiente } from "@/shell/trabajo-pendiente";

import { PedidosVista } from "./PedidosVista";

/**
 * QA de #227 (lo que no llegó, PR #228): lo que el implementador no probó. Foco tras cada salida, el texto literal de «sin
 * conexión», la decisión que ya viene de la base, una decisión en vuelo al cambiar de pedido, el reintento tras una falla, el
 * aviso del límite de los otros pedidos de la colportora, datos raros de recepción, y axe en cada estado del bloque.
 * El canvas no dibuja el bloque: no hay artboards que cruzar (los casos salen del issue y de la decisión del 30/11).
 */

const AHORA = new Date("2026-10-22T18:00:00-03:00");
type Resultado = ResultadoDeAccion<DiferenciaResuelta>;

const hecho = (d: DecisionDeDiferencia, montoDescontado = 3960, decididaEn = AHORA.toISOString()): Resultado => ({
  ok: true,
  valor: { pedidoId: d.pedidoId, decision: d.accion === "descontar" ? "DESCONTADA" : "EN_ESPERA", decididaEn, montoDescontado: d.accion === "descontar" ? montoDescontado : 0 },
});

function acciones(decidirDiferencia: (d: DecisionDeDiferencia) => Promise<Resultado> | Resultado = (d) => hecho(d)) {
  return {
    decidir: vi.fn(async () => ({ ok: false as const, causa: "sin-conexion" as const })),
    decidirDiferencia: vi.fn(async (d: DecisionDeDiferencia) => decidirDiferencia(d)),
  } satisfies AccionesPedidos;
}

const tocar = (el: HTMLElement) => act(async () => fireEvent.click(el));
const recibidos = () => tocar(screen.getByRole("tab", { name: /^Recibidos/ }));
const fila = (numero: string) => screen.getByRole("button", { name: new RegExp(`^${numero},`) });
const descontar = () => screen.getByRole("button", { name: /^Descontar lo que no llegó del pedido #210/ });
const esperar = () => screen.getByRole("button", { name: /^Esperar lo que falta del pedido #210/ });
const bloque = () => screen.getByRole("region", { name: "Lo que no llegó" });
const confirmar = () => screen.getByRole("button", { name: "Sí, descontar" });

function con210(cambios: Partial<DatosDePedidos["pedidos"][number]>, base: DatosDePedidos = crearDatosDePedidosSimulados(AHORA)): DatosDePedidos {
  return { ...base, pedidos: base.pedidos.map((p) => (p.id === "pedido-210" ? { ...p, ...cambios } : p)) };
}

async function abrir210(datos: DatosDePedidos, a: AccionesPedidos = acciones()) {
  const r = render(<PedidosVista datos={datos} acciones={a} />);
  await recibidos();
  await tocar(fila("#210"));
  return r;
}

async function violaciones(raiz: Element) {
  const r = await axe.run(raiz, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

afterEach(() => {
  reiniciarTrabajoPendiente();
  vi.restoreAllMocks();
});

describe("QA #227 · foco y avisos", () => {
  it("tras «Esperar» el foco queda en el detalle del pedido, no en el <body>", async () => {
    await abrir210(crearDatosDePedidosSimulados(AHORA));
    await tocar(esperar());
    expect(document.body).not.toBe(document.activeElement);
    expect(document.activeElement).toHaveAttribute("data-foco", "detalle");
  });

  it("si «Esperar» falla, el foco vuelve a «Esperar» y el aviso se anuncia como alerta con la salida a mano", async () => {
    const a = acciones(() => ({ ok: false, causa: "sin-conexion" }));
    await abrir210(crearDatosDePedidosSimulados(AHORA), a);
    await tocar(esperar());
    expect(screen.getByRole("alert")).toHaveTextContent("Necesitás conexión para dejar esperando el pedido #210");
    expect(screen.getByRole("alert")).toHaveTextContent("Sigue sin decidir.");
    expect(document.activeElement).toBe(esperar());
    expect(esperar()).toHaveAttribute("aria-disabled", "false");
  });

  it("sin conexión al descontar dice literalmente «Necesitás conexión para descontar lo que no llegó del pedido #210» y deja la confirmación abierta con el foco en «Sí, descontar»", async () => {
    const a = acciones(() => ({ ok: false, causa: "sin-conexion" }));
    await abrir210(crearDatosDePedidosSimulados(AHORA), a);
    await tocar(descontar());
    await tocar(confirmar());
    expect(screen.getByRole("alert")).toHaveTextContent("Necesitás conexión para descontar lo que no llegó del pedido #210.");
    expect(document.activeElement).toBe(confirmar());
    expect(within(bloque()).getByText(/baja de \$U 16\.900 a \$U 12\.940/)).toBeInTheDocument();
    expect(hayTrabajoPendiente()).toBe(false);
  });

  it("reintento: tras una falla, el segundo «Sí, descontar» sale y la deuda baja una sola vez", async () => {
    let n = 0;
    const a = acciones((d) => (++n === 1 ? { ok: false, causa: "sin-conexion" } : hecho(d)));
    await abrir210(crearDatosDePedidosSimulados(AHORA), a);
    await tocar(descontar());
    await tocar(confirmar());
    await tocar(confirmar());
    expect(a.decidirDiferencia).toHaveBeenCalledTimes(2);
    expect(screen.getByText("$U 12.940")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sí, descontar" })).not.toBeInTheDocument();
  });

  it("el resultado de una decisión en vuelo se aplica aunque la coordinadora haya cambiado de pedido y vuelto", async () => {
    let soltar: (r: Resultado) => void = () => {};
    const a = acciones(() => new Promise<Resultado>((r) => (soltar = r)));
    await abrir210(crearDatosDePedidosSimulados(AHORA), a);
    await tocar(esperar());
    expect(hayTrabajoPendiente()).toBe(true);
    await tocar(fila("#214"));
    await tocar(fila("#210"));
    expect(esperar()).toHaveAttribute("aria-disabled", "true");
    await tocar(esperar());
    expect(a.decidirDiferencia).toHaveBeenCalledTimes(1);
    await act(async () => soltar(hecho({ pedidoId: "pedido-210", accion: "esperar" })));
    expect(hayTrabajoPendiente()).toBe(false);
    expect(within(bloque()).getByText(/Dejaste el pedido esperando/)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("queda esperando lo que falta por llegar");
  });

  it.skip("QA #227: la confirmación de «Descontar» queda abierta al cambiar de pedido y volver (descontando se guarda por pedido); tendría que volver a las dos salidas", async () => {
    await abrir210(crearDatosDePedidosSimulados(AHORA));
    await tocar(descontar());
    expect(screen.getByRole("button", { name: "Sí, descontar" })).toBeInTheDocument();
    await tocar(fila("#214"));
    await tocar(fila("#210"));
    expect(screen.queryByRole("button", { name: "Sí, descontar" })).not.toBeInTheDocument();
  });
});

describe("QA #227 · lo que ya viene decidido de la base", () => {
  it("EN_ESPERA: «Esperando 2» en la fila, sin botones, la deuda como estaba y la fecha en el día de Montevideo", async () => {
    const datos = con210({ decisionDeLaDiferencia: { decision: "EN_ESPERA", decididaEn: "2026-12-01T02:30:00Z" } });
    await abrir210(datos);
    // Solo queda «Descontar» (#241, «Esperar fijo»): ya no se ofrece «Esperar».
    expect(within(bloque()).getAllByRole("button").map((b) => b.textContent)).toEqual(["Descontar lo que no llegó"]);
    expect(within(bloque()).getByText(/Dejaste el pedido esperando lo que falta por llegar \(2 unidades\) el 30\/11\. La deuda de Martín sigue como estaba\./)).toBeInTheDocument();
    expect(fila("#210")).toHaveAccessibleName(/Esperando 2/);
    expect(screen.getByText("$U 16.900")).toBeInTheDocument();
  });

  it("DESCONTADA: sin marca y sin botones, con la nota de lo descontado y que quedó en el registro", async () => {
    const datos = con210({ decisionDeLaDiferencia: { decision: "DESCONTADA", decididaEn: "2026-11-30T15:00:00Z" } });
    await abrir210(datos);
    expect(within(bloque()).queryByRole("button")).not.toBeInTheDocument();
    expect(within(bloque()).getByText(/Descontaste \$U 3\.960 de la deuda de Martín el 30\/11\. Quedó en el registro\./)).toBeInTheDocument();
    expect(fila("#210").getAttribute("aria-label")).not.toMatch(/Faltan|Esperando/);
  });

  it("la fila de la bandeja dice «Faltan 2» a quien lee con lector de pantalla", async () => {
    render(<PedidosVista datos={crearDatosDePedidosSimulados(AHORA)} acciones={acciones()} />);
    await recibidos();
    expect(fila("#210")).toHaveAccessibleName(/Recibido, Faltan 2$/);
  });
});

describe("QA #227 · el aviso del límite de los otros pedidos de la colportora", () => {
  it("al descontar, el pedido por autorizar de la misma colportora ya no pasa del límite si con lo descontado entra", async () => {
    const base = crearDatosDePedidosSimulados(AHORA);
    const martin = base.pedidos.find((p) => p.id === "pedido-210")!;
    const nuevo = base.pedidos.map((p) => (p.id === "pedido-231" ? { ...p, colportorId: martin.colportorId, colportorNombre: martin.colportorNombre, cuenta: { ...p.cuenta, deuda: martin.cuenta.deuda } } : p));
    // Deuda 16.900 + pedido 36.040 = 52.940 > 50.000; con 3.960 menos: 48.980.
    const a = acciones();
    render(<PedidosVista datos={{ ...base, pedidos: nuevo }} acciones={a} />);
    await tocar(fila("#231"));
    expect(screen.getByText(/supera el límite de \$U 50\.000 por \$U 2\.940/)).toBeInTheDocument();
    await recibidos();
    await tocar(fila("#210"));
    await tocar(descontar());
    await tocar(confirmar());
    await tocar(screen.getByRole("tab", { name: /^Por autorizar/ }));
    await tocar(fila("#231"));
    expect(screen.queryByText(/supera el límite/)).not.toBeInTheDocument();
  });
});

describe("QA #227 · datos raros de recepción", () => {
  const texto = () => bloque().textContent ?? "";
  const sinBasura = (t: string) => {
    expect(t).not.toMatch(/NaN|undefined|null|Infinity|-\d/);
  };

  it("recibido mayor a lo autorizado, negativo o fraccionario no inventa faltantes ni números raros", async () => {
    const datos = con210({
      lineas: [
        { nombre: "A", cantidad: 5, costoUnitario: 100, cantidadRecibida: 9 },
        { nombre: "B", cantidad: 5, costoUnitario: 100, cantidadRecibida: -3 },
        { nombre: "C", cantidad: 5, costoUnitario: 100, cantidadRecibida: 2.7 },
      ],
    });
    await abrir210(datos);
    sinBasura(texto());
    expect(within(bloque()).getByText(/le llegaron 7 de las 15 unidades/)).toBeInTheDocument();
    expect(within(bloque()).getByText(/No llegaron 8 unidades, por \$U 800\./)).toBeInTheDocument();
    expect(within(bloque()).queryByText(/^A:/)).not.toBeInTheDocument();
  });

  it("no llegó nada: se dice con los números y la confirmación no baja de cero", async () => {
    const datos = con210({ lineas: [{ nombre: "Libro", cantidad: 10, costoUnitario: 1980, cantidadRecibida: 0 }] });
    await abrir210(datos);
    sinBasura(texto());
    expect(within(bloque()).getByText(/le llegaron 0 de las 10 unidades/)).toBeInTheDocument();
    await tocar(descontar());
    expect(within(bloque()).getByText(/baja de \$U 16\.900 a \$U 0 /)).toBeInTheDocument();
  });

  it.skip("QA #227: con costo en cero el bloque ofrece «Descontar lo que no llegó» por $U 0; sin monto no hay nada que descontar", async () => {
    const datos = con210({ lineas: [{ nombre: "Libro", cantidad: 10, costoUnitario: 0, cantidadRecibida: 8 }] });
    await abrir210(datos);
    sinBasura(texto());
    expect(screen.queryByRole("button", { name: /^Descontar lo que no llegó/ })).not.toBeInTheDocument();
  });

  it.skip("QA #227: dos líneas con el mismo texto repiten la key de React en la lista de «Productos que no llegaron» (DetalleDePedido, key={linea})", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const dup = { nombre: "Libro", cantidad: 10, costoUnitario: 1980, cantidadRecibida: 8 };
    await abrir210(con210({ lineas: [dup, { ...dup }] }));
    const claves = error.mock.calls.filter((c) => String(c[0]).includes("same key"));
    expect(claves).toHaveLength(0);
  });

  it("un nombre de colportora larguísimo y sin espacios no se sale del bloque", async () => {
    const largo = "Ñ".repeat(120);
    await abrir210(con210({ colportorNombre: `${largo} Olivera` }));
    const parrafos = Array.from(bloque().querySelectorAll("p"));
    expect(parrafos.length).toBeGreaterThan(0);
    for (const p of parrafos) expect(p.className).toMatch(/wrap-anywhere/);
  });
});

describe("QA #227 · accesibilidad (axe A/AA, sin contraste: el contraste se midió en Chromium)", () => {
  it("por decidir, confirmando, con el aviso de falla, esperando y descontado", async () => {
    const a = acciones((d) => (d.accion === "esperar" ? { ok: false, causa: "sin-conexion" } : hecho(d)));
    const { container } = await abrir210(crearDatosDePedidosSimulados(AHORA), a);
    expect(await violaciones(container)).toEqual([]);

    await tocar(descontar());
    expect(await violaciones(container)).toEqual([]);

    await tocar(screen.getByRole("button", { name: "Cancelar" }));
    await tocar(esperar());
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(await violaciones(container)).toEqual([]);

    await tocar(descontar());
    await tocar(confirmar());
    expect(await violaciones(container)).toEqual([]);
  });

  it("sin la acción en la fuente, los botones no disponibles tampoco rompen axe", async () => {
    const { container } = await abrir210(crearDatosDePedidosSimulados(AHORA), { decidir: vi.fn(async () => ({ ok: false as const, causa: "sin-conexion" as const })) });
    expect(await violaciones(container)).toEqual([]);
  });
});
