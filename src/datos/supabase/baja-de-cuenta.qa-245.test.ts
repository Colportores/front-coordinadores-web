import { describe, expect, it } from "vitest";

import { bajaDeCuentaDe } from "@/datos/supabase/baja-de-cuenta";
import { RespuestaInesperada } from "@/datos/supabase/respuesta";

/**
 * QA de #242 (HU-AUTH-013): la baja de la cuenta tal como la devuelve PostgREST para un `timestamptz` (microsegundos, con y sin
 * `T`, con desfase) y los bordes del día de Montevideo (UTC-3, sin horario de verano).
 */
const baja = (en: unknown, origen: unknown = "PROPIA") => bajaDeCuentaDe("zonas_por_colportor", { cuenta_dada_de_baja_en: en, cuenta_dada_de_baja_origen: origen });

describe("QA #242 · bajaDeCuentaDe con el formato real de un timestamptz", () => {
  it.each([
    ["2026-12-02T15:00:00.123456+00:00", "2026-12-02"],
    ["2026-12-02T15:00:00+00:00", "2026-12-02"],
    ["2026-12-02T15:00:00Z", "2026-12-02"],
    ["2026-12-02T12:00:00-03:00", "2026-12-02"],
    ["2026-12-02T18:00:00+00:00", "2026-12-02"],
    // 02:59 UTC es el día anterior en Montevideo; 03:00 UTC ya es el día siguiente.
    ["2026-12-02T02:59:59.999999+00:00", "2026-12-01"],
    ["2026-12-02T03:00:00+00:00", "2026-12-02"],
    // cambio de año
    ["2027-01-01T02:00:00+00:00", "2026-12-31"],
  ])("%s es el %s en Montevideo", (instante, dia) => {
    expect(baja(instante)).toEqual({ origen: "PROPIA", en: dia });
  });

  it("el origen se lee tal cual: ni «propia» ni «Admin» ni un espacio valen como origen conocido", () => {
    for (const origen of ["propia", "Admin", "ADMIN ", "", null, 1]) {
      expect(() => baja("2026-12-02T15:00:00+00:00", origen), String(origen)).toThrow();
    }
  });

  it("una fecha ilegible nunca llega al aviso como «NaN»", () => {
    expect(() => baja("no es una fecha")).toThrow(RespuestaInesperada);
    expect(() => baja("")).toThrow();
  });

  it("sin fecha no hay baja aunque el origen venga lleno", () => {
    expect(baja(null, "PROPIA")).toBeNull();
    expect(baja(undefined, "ADMIN")).toBeNull();
  });
});
