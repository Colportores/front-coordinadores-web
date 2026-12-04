import { describe, expect, it, vi } from "vitest";

import { rutaDeTerminos } from "@/auth/guarda";
import {
  decidirTerminos,
  direccionDeTerminos,
  esVersionDeTerminos,
  leerAceptaciones,
  leerVersionVigente,
  marcaDeTerminosPendientes,
  verificarTerminos,
  versionDeLaMarca,
  versionDelRechazoPorTerminos,
} from "@/auth/terminos";
import { crearSupabasePrueba, errorDePostgrest, json } from "@/test/supabase";

describe("las versiones de los Términos", () => {
  it("solo valen las que tienen la forma de las publicadas (v1, v2…)", () => {
    for (const buena of ["v1", "v2", "v10", "v999999999"]) expect(esVersionDeTerminos(buena), buena).toBe(true);
    for (const mala of ["", "v", "v0", "v01", "1", "V1", "v1 ", "v1.2", "v1000000000", null, undefined, 1, {}]) {
      expect(esVersionDeTerminos(mala), String(mala)).toBe(false);
    }
  });

  it("cada versión tiene su propia página web, la misma que lee la app", () => {
    expect(direccionDeTerminos("v1")).toBe("https://colportores.github.io/terminos/v1/");
    expect(direccionDeTerminos("v2")).toBe("https://colportores.github.io/terminos/v2/");
  });
});

describe("la marca con que el proxy frena una acción", () => {
  it("lleva la versión y se reconoce en el rechazo de una server action", () => {
    expect(marcaDeTerminosPendientes("v2")).toBe("panel-terminos:v2");
    expect(versionDeLaMarca("panel-terminos:v2")).toBe("v2");
    expect(versionDelRechazoPorTerminos(new Error("panel-terminos:v3"))).toBe("v3");
  });

  it("una caída, un texto parecido o la marca de la sesión no son esta marca", () => {
    for (const otro of ["panel-acceso:vencida", "panel-terminos:", "panel-terminos:v0", "panel-terminos:2", "sin conexión", "", null, undefined, 3]) {
      expect(versionDeLaMarca(otro), String(otro)).toBeNull();
    }
    expect(versionDelRechazoPorTerminos("panel-terminos:v2")).toBeNull();
    expect(versionDelRechazoPorTerminos(new TypeError("Failed to fetch"))).toBeNull();
  });
});

describe("rutaDeTerminos", () => {
  it("lleva adónde volver, solo si no es el inicio", () => {
    expect(rutaDeTerminos("/equipo?q=ana")).toBe("/terminos?siguiente=%2Fequipo%3Fq%3Dana");
    expect(rutaDeTerminos("/inicio")).toBe("/terminos");
    expect(rutaDeTerminos()).toBe("/terminos");
  });

  it("no vuelve a sí misma (sería un círculo) ni a un sitio ajeno", () => {
    expect(rutaDeTerminos("/terminos")).toBe("/terminos");
    expect(rutaDeTerminos("/terminos?siguiente=%2Fequipo")).toBe("/terminos");
    expect(rutaDeTerminos("//sitio.malo")).toBe("/terminos");
  });
});

describe("decidirTerminos", () => {
  it("sin ninguna aceptada es el primer ingreso (38T · 01)", () => {
    expect(decidirTerminos("v1", [])).toEqual({ tipo: "pendientes", version: "v1", primeraVez: true });
  });

  it("con otra aceptada es una versión nueva (38T · 03)", () => {
    expect(decidirTerminos("v2", ["v1"])).toEqual({ tipo: "pendientes", version: "v2", primeraVez: false });
  });

  it("con la vigente aceptada no falta nada, aunque haya aceptado otras", () => {
    expect(decidirTerminos("v2", ["v1", "v2"])).toEqual({ tipo: "aceptados" });
  });

  it("la que aceptó es la vigente aunque haya otra más nueva publicada que no rige", () => {
    expect(decidirTerminos("v1", ["v1", "v2"])).toEqual({ tipo: "aceptados" });
  });
});

describe("leerVersionVigente", () => {
  it("lee terminos_version_vigente() de la base", async () => {
    const { supabase, llamadas } = crearSupabasePrueba(() => json("v2"));
    expect(await leerVersionVigente(supabase)).toBe("v2");
    expect(llamadas.map((l) => l.ruta)).toEqual(["/rest/v1/rpc/terminos_version_vigente"]);
  });

  it("una respuesta que no es una versión, un rechazo o una caída no dicen nada: null", async () => {
    for (const responder of [() => json(null), () => json("version-uno"), () => json(7), () => errorDePostgrest(500, "XX000", "falló")]) {
      const { supabase } = crearSupabasePrueba(responder);
      expect(await leerVersionVigente(supabase)).toBeNull();
    }
    const { supabase } = crearSupabasePrueba(() => {
      throw new TypeError("Failed to fetch");
    });
    expect(await leerVersionVigente(supabase)).toBeNull();
  });
});

describe("verificarTerminos", () => {
  it("mientras el panel no pueda leer lo que aceptó la cuenta no frena nada ni le pregunta nada a la base", async () => {
    const { supabase, llamadas } = crearSupabasePrueba(() => json("v1"));
    expect(await leerAceptaciones(supabase, "u-1")).toBeNull();
    expect(await verificarTerminos(supabase, "u-1")).toEqual({ tipo: "sin-lectura" });
    expect(llamadas).toEqual([]);
  });

  it("con la lectura, compara lo aceptado con la versión vigente", async () => {
    const { supabase } = crearSupabasePrueba(() => json("v2"));
    expect(await verificarTerminos(supabase, "u-1", async () => [])).toEqual({ tipo: "pendientes", version: "v2", primeraVez: true });
    expect(await verificarTerminos(supabase, "u-1", async () => ["v1"])).toEqual({ tipo: "pendientes", version: "v2", primeraVez: false });
    expect(await verificarTerminos(supabase, "u-1", async () => ["v1", "v2"])).toEqual({ tipo: "aceptados" });
  });

  it("le pasa a la lectura la cuenta que pregunta", async () => {
    const { supabase } = crearSupabasePrueba(() => json("v1"));
    const leer = vi.fn(async () => ["v1"]);
    await verificarTerminos(supabase, "u-7", leer);
    expect(leer).toHaveBeenCalledWith(supabase, "u-7");
  });

  it("ante la duda no se entra: sin la versión vigente, o con la lectura caída, es «no disponible»", async () => {
    const caida = crearSupabasePrueba(() => errorDePostgrest(503, "PGRST000", "no disponible"));
    expect(await verificarTerminos(caida.supabase, "u-1", async () => [])).toEqual({ tipo: "no-disponible" });
    const buena = crearSupabasePrueba(() => json("v1"));
    expect(
      await verificarTerminos(buena.supabase, "u-1", async () => {
        throw new Error("sin red");
      }),
    ).toEqual({ tipo: "no-disponible" });
  });

  it("una base que no contesta en el tiempo máximo es «no disponible», sin colgar la guarda", async () => {
    const { supabase } = crearSupabasePrueba(() => new Promise<Response>(() => {}));
    expect(await verificarTerminos(supabase, "u-1", async () => [], 20)).toEqual({ tipo: "no-disponible" });
  });
});
