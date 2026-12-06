import { describe, expect, it } from "vitest";

import { crearAccionesSimuladas, crearDatosDePedidosSimulados } from "@/datos/stock/pedidos/simulado";
import { MAXIMO_DE_LA_NOTA_DEL_PEDIDO, type DatosDePedidos } from "@/datos/stock/pedidos";

import {
  FORMULARIO_VACIO,
  acotarUnidades,
  ambitoParaVer,
  borradorCompleto,
  conPedidoCargado,
  conPedidoConfirmado,
  construirMundo,
  cuentaDelFormulario,
  faltaDelFormulario,
  formularioDeBorrador,
  formularioEstaVacio,
  lineasDelFormulario,
  numeroProvisional,
  pedidoDelFormulario,
  pedidoNuevoDe,
  sinBorrador,
  sinPedidoCargado,
  textoDeNotaMuyLarga,
  type Formulario,
} from "./modelo";

const AHORA = new Date("2026-10-22T18:00:00-03:00");
const datos = (): DatosDePedidos => crearDatosDePedidosSimulados(AHORA);
const para = () => datos().paraCargarPedido!;
const JOAQUIN: Formulario = {
  ...FORMULARIO_VACIO,
  colportorId: "joaquin-duarte",
  nota: "  Me lo pidió por teléfono ",
  cantidades: { "producto-la-gran-esperanza": 25, "producto-revista-vida-feliz": 25, "producto-vida-sana": 0 },
};

describe("el formulario de «Cargar pedido»", () => {
  it("las unidades quedan enteras, de cero al tope", () => {
    expect([acotarUnidades(-3), acotarUnidades(2.9), acotarUnidades(Number.NaN), acotarUnidades(12_345)]).toEqual([0, 2, 0, 9999]);
  });

  it("está vacío solo si no tiene colportor, nota ni productos", () => {
    expect(formularioEstaVacio(FORMULARIO_VACIO)).toBe(true);
    expect(formularioEstaVacio({ ...FORMULARIO_VACIO, nota: "   " })).toBe(true);
    expect(formularioEstaVacio({ ...FORMULARIO_VACIO, cantidades: { a: 0 } })).toBe(true);
    expect(formularioEstaVacio({ ...FORMULARIO_VACIO, nota: "x" })).toBe(false);
    expect(formularioEstaVacio({ ...FORMULARIO_VACIO, colportorId: "x" })).toBe(false);
    expect(formularioEstaVacio({ ...FORMULARIO_VACIO, cantidades: { a: 1 } })).toBe(false);
  });

  it("las líneas son los productos con cantidad, en el orden del catálogo", () => {
    expect(lineasDelFormulario(JOAQUIN, para()).map((l) => [l.producto.nombre, l.cantidad])).toEqual([
      ["La Gran Esperanza", 25],
      ["Revista Vida Feliz", 25],
    ]);
  });

  it("la cuenta: total con el costo de la casa editora, deuda con el pedido y aviso del límite (que solo avisa)", () => {
    const c = cuentaDelFormulario(JOAQUIN, para(), 50_000);
    expect(c).toMatchObject({ unidades: 50, total: 41_000, deuda: 12_400, deudaConElPedido: 53_400 });
    expect(c.aviso).toBe("Con este pedido la deuda de Joaquín queda en $U 53.400 y supera el límite de $U 50.000 por $U 3.400. Podés autorizarlo igual.");
    expect(cuentaDelFormulario(JOAQUIN, para(), 60_000).aviso).toBeNull();
    expect(cuentaDelFormulario(JOAQUIN, para(), null).aviso).toBeNull();
    expect(cuentaDelFormulario(JOAQUIN, para(), 53_400).aviso).toBeNull();
    expect(cuentaDelFormulario(FORMULARIO_VACIO, para(), 50_000)).toMatchObject({ colportor: null, deuda: null, deudaConElPedido: null, aviso: null });
  });

  it("dice qué falta, y un colportor que ya no está cuenta como sin elegir", () => {
    expect(faltaDelFormulario(FORMULARIO_VACIO, para()).texto).toBe("Falta elegir el colportor y agregar al menos un producto.");
    expect(faltaDelFormulario({ ...FORMULARIO_VACIO, colportorId: "joaquin-duarte" }, para()).texto).toBe("Falta agregar al menos un producto.");
    expect(faltaDelFormulario({ ...JOAQUIN, colportorId: "" }, para()).texto).toBe("Falta elegir el colportor.");
    expect(faltaDelFormulario({ ...JOAQUIN, colportorId: "se-fue" }, para()).colportor).toBe(true);
    expect(faltaDelFormulario(JOAQUIN, para()).texto).toBeNull();
  });

  it("la nota larga se avisa", () => {
    expect(textoDeNotaMuyLarga("x".repeat(MAXIMO_DE_LA_NOTA_DEL_PEDIDO))).toBeNull();
    expect(textoDeNotaMuyLarga("x".repeat(MAXIMO_DE_LA_NOTA_DEL_PEDIDO + 1))).toMatch(/muy larga/);
  });

  it("lo que viaja son solo ids, cantidades y la nota (nunca montos ni la deuda)", () => {
    expect(pedidoNuevoDe(JOAQUIN, para(), true)).toEqual({
      colportorId: "joaquin-duarte",
      nota: "Me lo pidió por teléfono",
      lineas: [
        { productoId: "producto-la-gran-esperanza", nombre: "La Gran Esperanza", cantidad: 25 },
        { productoId: "producto-revista-vida-feliz", nombre: "Revista Vida Feliz", cantidad: 25 },
      ],
      autorizar: true,
    });
    expect(pedidoNuevoDe({ ...JOAQUIN, nota: " ", borradorId: "b1" }, para(), false)).toMatchObject({ id: "b1", nota: null, autorizar: false });
  });
});

describe("el pedido cargado en la bandeja", () => {
  it("un borrador no suma deuda y se ve «Borrador» con su número provisional", () => {
    const d = datos();
    const pedido = pedidoDelFormulario(d, JOAQUIN, "BORRADOR", AHORA.toISOString())!;
    expect(pedido).toMatchObject({ numero: "#232", estado: "BORRADOR", colportorNombre: "Joaquín Duarte", ciudadId: "rivera", cargadoPorElCoordinador: true, nota: "Me lo pidió por teléfono" });
    expect(pedido.stock).toEqual([{ nombre: "La Gran Esperanza", cantidad: 1 }, { nombre: "Revista Vida Feliz", cantidad: 2 }]);
    const { datos: despues, efecto } = conPedidoCargado(d, pedido);
    expect(efecto).toBe(0);
    expect(despues.paraCargarPedido!.colportores.find((c) => c.id === "joaquin-duarte")!.cuenta.deuda).toBe(12_400);
    const m = construirMundo(despues);
    expect(m.todas.find((s) => s.numero === "#232")).toMatchObject({ estado: "BOR", total: 41_000 });
  });

  it("autorizado suma lo que cuesta a la deuda en todas las cuentas y se devuelve exacto", () => {
    const d = datos();
    const pedido = pedidoDelFormulario(d, { ...JOAQUIN, colportorId: "valentina-silva" }, "AUTORIZADO", AHORA.toISOString())!;
    const { datos: despues, efecto } = conPedidoCargado(d, pedido);
    expect(efecto).toBe(41_000);
    expect(despues.pedidos.filter((p) => p.colportorId === "valentina-silva").map((p) => p.cuenta.deuda)).toEqual([72_000, 72_000]);
    expect(despues.paraCargarPedido!.colportores.find((c) => c.id === "valentina-silva")!.cuenta.deuda).toBe(72_000);
    expect(despues.pedidos.find((p) => p.colportorId === "emiliano-sosa")!.cuenta.deuda).toBe(22_100);

    const vuelto = sinPedidoCargado(despues, pedido.id, efecto);
    expect(vuelto.pedidos).toEqual(d.pedidos);
    expect(vuelto.paraCargarPedido).toEqual(d.paraCargarPedido);
  });

  it("al autorizar un borrador la deuda sube una vez y deshacer lo devuelve a borrador con la deuda de antes", () => {
    const d = datos();
    const borrador = pedidoDelFormulario(d, JOAQUIN, "BORRADOR", AHORA.toISOString())!;
    const conBorrador = conPedidoCargado(d, borrador).datos;
    const f = formularioDeBorrador(borrador, conBorrador.paraCargarPedido!);
    expect(f).toMatchObject({ borradorId: borrador.id, colportorId: "joaquin-duarte", nota: "Me lo pidió por teléfono" });
    const autorizado = pedidoDelFormulario(conBorrador, f, "AUTORIZADO", AHORA.toISOString())!;
    expect(autorizado).toMatchObject({ id: borrador.id, numero: "#232", enviadoEn: borrador.enviadoEn });
    const { datos: despues, efecto } = conPedidoCargado(conBorrador, autorizado);
    expect(despues.pedidos.filter((p) => p.id === borrador.id)).toHaveLength(1);
    expect(despues.pedidos.find((p) => p.id === borrador.id)!.cuenta.deuda).toBe(53_400);

    const atras = sinPedidoCargado(despues, borrador.id, efecto, borrador);
    expect(atras.pedidos.find((p) => p.id === borrador.id)).toEqual(borrador);
    expect(atras.paraCargarPedido!.colportores.find((c) => c.id === "joaquin-duarte")!.cuenta.deuda).toBe(12_400);
  });

  it("el número y el id de la base reemplazan a los provisionales, y solo los de ese pedido", () => {
    const d = datos();
    const a = pedidoDelFormulario(d, JOAQUIN, "AUTORIZADO", AHORA.toISOString(), undefined, "pedido-nuevo-1")!;
    const conA = conPedidoCargado(d, a).datos;
    const b = pedidoDelFormulario(conA, { ...JOAQUIN, colportorId: "micaela-rodriguez" }, "AUTORIZADO", AHORA.toISOString(), undefined, "pedido-nuevo-2")!;
    expect([a.numero, b.numero]).toEqual(["#232", "#233"]);
    const conAB = conPedidoCargado(conA, b).datos;
    const confirmado = conPedidoConfirmado(conAB, "pedido-nuevo-1", { id: "pedido-9", numero: "#240", estado: "AUTORIZADO", cargadoEn: AHORA.toISOString() });
    expect(confirmado.pedidos.map((p) => p.id)).toContain("pedido-9");
    expect(confirmado.pedidos.map((p) => p.id)).toContain("pedido-nuevo-2");
    expect(confirmado.pedidos.find((p) => p.id === "pedido-9")!.numero).toBe("#240");
    expect(numeroProvisional(confirmado)).toBe("#241");
  });

  it("un colportor que ya no está en la lista no arma pedido", () => {
    expect(pedidoDelFormulario(datos(), { ...JOAQUIN, colportorId: "se-fue" }, "BORRADOR", AHORA.toISOString())).toBeNull();
    const sinLista = datos();
    delete sinLista.paraCargarPedido;
    expect(pedidoDelFormulario(sinLista, JOAQUIN, "BORRADOR", AHORA.toISOString())).toBeNull();
  });

  it("eliminar solo saca un borrador, nunca un pedido que ya está autorizado", () => {
    const d = datos();
    const borrador = pedidoDelFormulario(d, JOAQUIN, "BORRADOR", AHORA.toISOString())!;
    const conBorrador = conPedidoCargado(d, borrador).datos;
    expect(sinBorrador(conBorrador, borrador.id).pedidos).toEqual(d.pedidos);
    expect(sinBorrador(d, "pedido-224").pedidos).toEqual(d.pedidos);
    const autorizado = d.pedidos.find((p) => p.numero === "#224")!;
    expect(sinBorrador(d, autorizado.id).pedidos).toHaveLength(d.pedidos.length);
  });

  it("un borrador con un producto que ya no está en el catálogo no está completo", () => {
    const d = datos();
    const borrador = pedidoDelFormulario(d, JOAQUIN, "BORRADOR", AHORA.toISOString())!;
    expect(borradorCompleto(borrador, para())).toBe(true);
    expect(borradorCompleto({ ...borrador, lineas: [...borrador.lineas, { productoId: "x", nombre: "Ya no se pide", cantidad: 1, costoUnitario: 1 }] }, para())).toBe(false);
    expect(borradorCompleto({ ...borrador, lineas: [] }, para())).toBe(false);
    expect(formularioDeBorrador({ ...borrador, lineas: [...borrador.lineas, { productoId: "x", nombre: "Ya no se pide", cantidad: 1, costoUnitario: 1 }] }, para()).cantidades).not.toHaveProperty("x");
  });
});

describe("qué se mira para ver el pedido recién cargado", () => {
  const m = () => construirMundo(datos());
  it("conserva el ámbito si ya lo incluye y si no pasa a la ciudad del pedido", () => {
    expect(ambitoParaVer(m(), { tipo: "todas" }, "rivera")).toEqual({ tipo: "todas" });
    expect(ambitoParaVer(m(), { tipo: "ciudad", ciudadId: "rivera" }, "rivera")).toEqual({ tipo: "ciudad", ciudadId: "rivera" });
    expect(ambitoParaVer(m(), { tipo: "ciudad", ciudadId: "artigas" }, "rivera")).toEqual({ tipo: "ciudad", ciudadId: "rivera" });
    expect(ambitoParaVer(m(), { tipo: "departamento", clave: "artigas" }, "bella-union")).toEqual({ tipo: "departamento", clave: "artigas" });
    expect(ambitoParaVer(m(), { tipo: "departamento", clave: "artigas" }, "rivera")).toEqual({ tipo: "ciudad", ciudadId: "rivera" });
    expect(ambitoParaVer(m(), { tipo: "ciudad", ciudadId: "rivera" }, null)).toEqual({ tipo: "sin-ciudad" });
    expect(ambitoParaVer(m(), { tipo: "sin-ciudad" }, null)).toEqual({ tipo: "sin-ciudad" });
    expect(ambitoParaVer(m(), { tipo: "ciudad", ciudadId: "rivera" }, "ciudad-que-no-esta")).toEqual({ tipo: "sin-ciudad" });
  });
});

describe("las acciones simuladas de cargar", () => {
  const acciones = crearAccionesSimuladas();
  const lineas = [{ productoId: "p", nombre: "La Gran Esperanza", cantidad: 2 }];

  it("un pedido bien armado se carga como borrador o autorizado, con número y fecha", async () => {
    expect(await acciones.cargarPedido!({ colportorId: "c", nota: null, lineas, autorizar: false })).toMatchObject({ ok: true, valor: { estado: "BORRADOR", numero: "#232" } });
    expect(await acciones.cargarPedido!({ colportorId: "c", nota: "x", lineas, autorizar: true, id: "b" })).toMatchObject({ ok: true, valor: { estado: "AUTORIZADO", id: "b", numero: "#233" } });
  });

  it("rechaza lo que la base rechazaría: sin colportor, sin productos, cantidades fuera de 1 a 9.999 o nota larga", async () => {
    const malo = async (p: Parameters<NonNullable<typeof acciones.cargarPedido>>[0]) => acciones.cargarPedido!(p);
    expect(await malo({ colportorId: " ", nota: null, lineas, autorizar: true })).toMatchObject({ ok: false, causa: "rechazado" });
    expect(await malo({ colportorId: "c", nota: null, lineas: [], autorizar: true })).toMatchObject({ ok: false, causa: "rechazado" });
    expect(await malo({ colportorId: "c", nota: null, lineas: [{ ...lineas[0], cantidad: 0 }], autorizar: true })).toMatchObject({ ok: false });
    expect(await malo({ colportorId: "c", nota: null, lineas: [{ ...lineas[0], cantidad: 10_000 }], autorizar: true })).toMatchObject({ ok: false });
    expect(await malo({ colportorId: "c", nota: null, lineas: [{ ...lineas[0], cantidad: 1.5 }], autorizar: true })).toMatchObject({ ok: false });
    expect(await malo({ colportorId: "c", nota: "x".repeat(MAXIMO_DE_LA_NOTA_DEL_PEDIDO + 1), lineas, autorizar: false })).toMatchObject({ ok: false });
  });

  it("eliminar un borrador devuelve su id", async () => {
    expect(await acciones.eliminarBorrador!("b")).toEqual({ ok: true, valor: { id: "b" } });
  });
});
