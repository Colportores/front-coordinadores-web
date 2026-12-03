import { describe, expect, it } from "vitest";

import { textoDeBaja } from "@/lib/baja-de-cuenta";

describe("textoDeBaja", () => {
  it("PROPIA: «<nombre> eliminó su cuenta», con el día", () => {
    expect(textoDeBaja("Mariana Pérez", { origen: "PROPIA", en: "2026-12-03" })).toBe("Mariana Pérez eliminó su cuenta el 03/12");
  });

  it("ADMIN: dice que la dio la administración, no la persona", () => {
    expect(textoDeBaja("Mariana Pérez", { origen: "ADMIN", en: "2026-12-03" })).toBe(
      "La administración dio de baja la cuenta de Mariana Pérez el 03/12",
    );
  });
});
