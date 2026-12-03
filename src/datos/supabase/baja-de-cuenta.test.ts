import { describe, expect, it } from "vitest";

import { bajaDeCuentaDe } from "@/datos/supabase/baja-de-cuenta";
import { RespuestaInesperada } from "@/datos/supabase/respuesta";

describe("bajaDeCuentaDe (0219, #343)", () => {
  it("una cuenta viva (fecha y origen en null) no tiene baja", () => {
    expect(bajaDeCuentaDe("zonas_por_colportor", { cuenta_dada_de_baja_en: null, cuenta_dada_de_baja_origen: null })).toBeNull();
  });

  it("una base sin las columnas nuevas (antes de la 0219) tampoco: no se inventa nada", () => {
    expect(bajaDeCuentaDe("zonas_por_colportor", { colportor_id: "u-1" })).toBeNull();
  });

  it("PROPIA: la pidió la persona, con el día de Montevideo de la baja", () => {
    const baja = bajaDeCuentaDe("zonas_por_colportor", {
      cuenta_dada_de_baja_en: "2026-12-02T15:00:00+00:00",
      cuenta_dada_de_baja_origen: "PROPIA",
    });
    expect(baja).toEqual({ origen: "PROPIA", en: "2026-12-02" });
  });

  it("ADMIN: la dio la administración", () => {
    const baja = bajaDeCuentaDe("colportores_de_campania", {
      cuenta_dada_de_baja_en: "2026-12-02T15:00:00+00:00",
      cuenta_dada_de_baja_origen: "ADMIN",
    });
    expect(baja).toEqual({ origen: "ADMIN", en: "2026-12-02" });
  });

  it("el día es el de Montevideo, no el de UTC: a las 22:30 de allá todavía es el mismo día", () => {
    const baja = bajaDeCuentaDe("zonas_por_colportor", {
      cuenta_dada_de_baja_en: "2026-12-03T01:30:00+00:00",
      cuenta_dada_de_baja_origen: "PROPIA",
    });
    expect(baja?.en).toBe("2026-12-02");
  });

  it("con fecha y un origen que no es ninguno de los dos, el panel no lo entiende (no adivina quién la dio)", () => {
    for (const origen of [null, "", "OTRO", "propia"]) {
      expect(() =>
        bajaDeCuentaDe("zonas_por_colportor", { cuenta_dada_de_baja_en: "2026-12-02T15:00:00+00:00", cuenta_dada_de_baja_origen: origen }),
      ).toThrow(RespuestaInesperada);
    }
  });

  it("una fecha que no es una fecha, o un tipo que no es texto, tampoco se entiende", () => {
    expect(() => bajaDeCuentaDe("zonas_por_colportor", { cuenta_dada_de_baja_en: "ayer", cuenta_dada_de_baja_origen: "PROPIA" })).toThrow(
      RespuestaInesperada,
    );
    expect(() => bajaDeCuentaDe("zonas_por_colportor", { cuenta_dada_de_baja_en: 5, cuenta_dada_de_baja_origen: "PROPIA" })).toThrow(
      RespuestaInesperada,
    );
  });
});
