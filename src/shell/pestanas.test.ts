import { describe, expect, it, vi } from "vitest";

import { CONFIG_PRUEBA } from "@/test/cookies-supabase";
import { fijarFlags } from "@/test/flags";

import { pestanasVisibles } from "./pestanas";

const etiquetas = () => pestanasVisibles().map((p) => `${p.etiqueta}:${p.ruta}`);

describe("pestanasVisibles", () => {
  it("con la fuente real y Stock oculta (producción), ofrece «Pedidos» en el lugar de Stock y deja Cuentas oculta (#270)", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", CONFIG_PRUEBA.url);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", CONFIG_PRUEBA.anonKey);
    fijarFlags({ modoDev: false });
    expect(etiquetas()).toEqual(["Inicio:/inicio", "Equipo:/equipo", "Ciudades:/ciudades", "Pedidos:/stock/pedidos", "Reportes:/reportes"]);
  });

  it("con NEXT_PUBLIC_PEDIDOS_STOCK=0 no ofrece «Pedidos»", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", CONFIG_PRUEBA.url);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", CONFIG_PRUEBA.anonKey);
    vi.stubEnv("NEXT_PUBLIC_PEDIDOS_STOCK", "0");
    fijarFlags({ modoDev: false });
    expect(etiquetas()).toEqual(["Inicio:/inicio", "Equipo:/equipo", "Ciudades:/ciudades", "Reportes:/reportes"]);
  });

  it("sin conexión (datos simulados) Stock sigue oculta y no hay «Pedidos»", () => {
    fijarFlags({ modoDev: false });
    expect(etiquetas()).toEqual(["Inicio:/inicio", "Equipo:/equipo", "Ciudades:/ciudades", "Reportes:/reportes"]);
  });

  it("con la pestaña Stock a la vista (modo dev) sigue «Stock»", () => {
    fijarFlags({ modoDev: true });
    expect(etiquetas()).toContain("Stock:/stock");
    expect(etiquetas().some((e) => e.startsWith("Pedidos:"))).toBe(false);
  });
});
