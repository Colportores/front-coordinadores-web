import { describe, expect, it } from "vitest";

import type { PedidoDeColportor } from "./contrato";
import { diferenciaDeRecepcion } from "./diferencia";
import { crearAccionesSimuladas, crearDatosDePedidosSimulados } from "./simulado";

const AHORA = new Date("2026-10-22T18:00:00-03:00");
const pedidos = () => crearDatosDePedidosSimulados(AHORA).pedidos;
const p210 = (): PedidoDeColportor => pedidos().find((p) => p.numero === "#210") as PedidoDeColportor;

describe("diferenciaDeRecepcion (#227)", () => {
  it("lo autorizado menos lo recibido, línea por línea, con lo que vale a costo de la casa editora", () => {
    expect(diferenciaDeRecepcion(p210())).toEqual({
      lineas: [{ nombre: "El Deseado de Todas las Gentes", autorizada: 10, recibida: 8, faltan: 2, monto: 3960, llegaronTarde: 0, siguenFaltando: 2 }],
      unidadesAutorizadas: 10,
      unidadesRecibidas: 8,
      unidadesFaltan: 2,
      monto: 3960,
      unidadesLlegaronTarde: 0,
      montoLlegoTarde: 0,
      unidadesSiguenFaltando: 2,
      montoSigueFaltando: 3960,
    });
  });

  it("cuenta al centavo, como la base: un costo de $U 140,50 no se redondea a 141", () => {
    const base = p210();
    const d = diferenciaDeRecepcion({ ...base, lineas: [{ ...base.lineas[0], cantidad: 4, cantidadAutorizada: null, costoUnitario: 140.5, cantidadRecibida: 1 }] });
    expect(d?.lineas[0].monto).toBe(421.5);
    expect(d?.monto).toBe(421.5);
  });

  it("sin diferencia: llegó todo, no está recibido o la fuente no trae lo recibido", () => {
    const base = p210();
    const lineas = (cantidadRecibida: number | null | undefined) => base.lineas.map((l) => ({ ...l, cantidadRecibida }));
    expect(diferenciaDeRecepcion({ ...base, lineas: lineas(10) })).toBeNull();
    expect(diferenciaDeRecepcion({ ...base, lineas: lineas(null) })).toBeNull();
    expect(diferenciaDeRecepcion({ ...base, lineas: lineas(undefined) })).toBeNull();
    expect(diferenciaDeRecepcion({ ...base, estado: "DESPACHADO" })).toBeNull();
  });

  it("lo recibido no pasa de lo autorizado, y una línea sin dato no cuenta", () => {
    const base = p210();
    expect(diferenciaDeRecepcion({ ...base, lineas: base.lineas.map((l) => ({ ...l, cantidadRecibida: 99 })) })).toBeNull();
    const dos: PedidoDeColportor = {
      ...base,
      lineas: [
        { ...base.lineas[0], cantidadRecibida: 0 },
        { nombre: "Otro", cantidad: 3, costoUnitario: 100 },
      ],
    };
    const d = diferenciaDeRecepcion(dos);
    expect(d?.lineas.map((l) => l.nombre)).toEqual(["El Deseado de Todas las Gentes"]);
    expect(d?.unidadesAutorizadas).toBe(10);
    expect(d?.unidadesFaltan).toBe(10);
  });

  it("con un pedido reducido cuenta contra lo autorizado, nunca contra lo pedido", () => {
    const base = p210();
    const d = diferenciaDeRecepcion({ ...base, lineas: base.lineas.map((l) => ({ ...l, cantidadAutorizada: 6, cantidadRecibida: 4 })) });
    expect(d?.unidadesAutorizadas).toBe(6);
    expect(d?.unidadesFaltan).toBe(2);
    expect(d?.monto).toBe(3960);
  });
});

describe("diferenciaDeRecepcion: lo que llegó tarde (#233)", () => {
  const decidido = (decision: "EN_ESPERA" | "DESCONTADA", tarde: number | null): PedidoDeColportor => {
    const base = p210();
    return { ...base, decisionDeLaDiferencia: { decision, decididaEn: null }, lineas: base.lineas.map((l) => ({ ...l, cantidadLlegadaTarde: tarde })) };
  };

  it("resta lo que llegó después de lo que faltó, con su monto, y deja intacto lo que se decidió", () => {
    const d = diferenciaDeRecepcion(decidido("EN_ESPERA", 1));
    expect(d).toMatchObject({ unidadesFaltan: 2, monto: 3960, unidadesLlegaronTarde: 1, montoLlegoTarde: 1980, unidadesSiguenFaltando: 1, montoSigueFaltando: 1980 });
    expect(d?.lineas[0]).toMatchObject({ faltan: 2, llegaronTarde: 1, siguenFaltando: 1 });
  });

  it("si llegó todo, no sigue faltando nada", () => {
    expect(diferenciaDeRecepcion(decidido("DESCONTADA", 2))).toMatchObject({ unidadesSiguenFaltando: 0, montoSigueFaltando: 0, unidadesLlegaronTarde: 2 });
  });

  it("no pasa de lo que faltó y ignora lo que no es un entero positivo", () => {
    expect(diferenciaDeRecepcion(decidido("EN_ESPERA", 50))?.unidadesLlegaronTarde).toBe(2);
    expect(diferenciaDeRecepcion(decidido("EN_ESPERA", -1))?.unidadesLlegaronTarde).toBe(0);
    expect(diferenciaDeRecepcion(decidido("EN_ESPERA", null))?.unidadesLlegaronTarde).toBe(0);
    expect(diferenciaDeRecepcion(decidido("EN_ESPERA", Number.NaN))?.unidadesLlegaronTarde).toBe(0);
  });

  it("cuenta también lo que llegó antes de que la coordinadora decidiera («Llegó antes», #241): lo que se decide es lo que sigue faltando", () => {
    const sinDecision = (tarde: number | null): PedidoDeColportor => ({ ...decidido("EN_ESPERA", tarde), decisionDeLaDiferencia: null });
    expect(diferenciaDeRecepcion(sinDecision(1))).toMatchObject({ unidadesFaltan: 2, unidadesLlegaronTarde: 1, unidadesSiguenFaltando: 1, montoLlegoTarde: 1980, montoSigueFaltando: 1980 });
    expect(diferenciaDeRecepcion(sinDecision(2))).toMatchObject({ unidadesLlegaronTarde: 2, unidadesSiguenFaltando: 0, montoSigueFaltando: 0 });
    expect(diferenciaDeRecepcion(sinDecision(null))).toMatchObject({ unidadesLlegaronTarde: 0, unidadesSiguenFaltando: 2, montoSigueFaltando: 3960 });
  });
});

describe("decidirDiferencia simulada (#227)", () => {
  it("descontar devuelve lo que baja la deuda y esperar, cero; esperar no es definitivo pero descontar sí (#241)", async () => {
    const datos = crearDatosDePedidosSimulados(AHORA);
    const a = crearAccionesSimuladas(datos);
    const esperar = await a.decidirDiferencia?.({ pedidoId: "pedido-210", accion: "esperar" });
    expect(esperar).toMatchObject({ ok: true, valor: { decision: "EN_ESPERA", montoDescontado: 0 } });
    // Esperar otra vez no cambia nada; descontar sí se puede (esperaba y no llegó).
    expect(await a.decidirDiferencia?.({ pedidoId: "pedido-210", accion: "esperar" })).toMatchObject({ ok: false, causa: "rechazado" });
    expect(await a.decidirDiferencia?.({ pedidoId: "pedido-210", accion: "descontar" })).toMatchObject({ ok: true, valor: { decision: "DESCONTADA", montoDescontado: 3960 } });
    // Lo descontado no se cambia.
    expect(await a.decidirDiferencia?.({ pedidoId: "pedido-210", accion: "descontar" })).toMatchObject({ ok: false, causa: "rechazado" });
    expect(await a.decidirDiferencia?.({ pedidoId: "pedido-210", accion: "esperar" })).toMatchObject({ ok: false, causa: "rechazado" });
    expect(await crearAccionesSimuladas(datos).decidirDiferencia?.({ pedidoId: "pedido-210", accion: "descontar" })).toMatchObject({
      ok: true,
      valor: { decision: "DESCONTADA", montoDescontado: 3960 },
    });
  });

  it("descuenta solo lo que sigue faltando, y si ya llegó todo no hay nada que descontar (#241)", async () => {
    const datos = crearDatosDePedidosSimulados(AHORA);
    const conTarde = (tarde: number) => ({
      ...datos,
      pedidos: datos.pedidos.map((p) =>
        p.id === "pedido-210" ? { ...p, decisionDeLaDiferencia: { decision: "EN_ESPERA" as const, decididaEn: null }, lineas: p.lineas.map((l) => ({ ...l, cantidadLlegadaTarde: tarde })) } : p,
      ),
    });
    expect(await crearAccionesSimuladas(conTarde(1)).decidirDiferencia?.({ pedidoId: "pedido-210", accion: "descontar" })).toMatchObject({
      ok: true,
      valor: { decision: "DESCONTADA", montoDescontado: 1980 },
    });
    expect(await crearAccionesSimuladas(conTarde(2)).decidirDiferencia?.({ pedidoId: "pedido-210", accion: "descontar" })).toMatchObject({ ok: false, causa: "rechazado" });
  });

  it("rechaza un pedido que no existe, uno sin diferencia y una acción que no es ninguna de las dos", async () => {
    const a = crearAccionesSimuladas(crearDatosDePedidosSimulados(AHORA));
    expect(await a.decidirDiferencia?.({ pedidoId: "nada", accion: "esperar" })).toMatchObject({ ok: false, causa: "rechazado" });
    expect(await a.decidirDiferencia?.({ pedidoId: "pedido-214", accion: "esperar" })).toMatchObject({ ok: false, causa: "rechazado" });
    expect(await a.decidirDiferencia?.({ pedidoId: "pedido-210", accion: "otra" as "esperar" })).toMatchObject({ ok: false, causa: "rechazado" });
  });
});
