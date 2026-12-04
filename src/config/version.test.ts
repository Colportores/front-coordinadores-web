import { afterEach, describe, expect, it, vi } from "vitest";

import { textoDeVersion, versionDelPanel } from "@/config/version";

afterEach(() => vi.unstubAllEnvs());

describe("versionDelPanel", () => {
  it("es null sin NEXT_PUBLIC_APP_VERSION", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_VERSION", "");
    expect(versionDelPanel()).toBeNull();
  });

  it("lee la versión y acorta el commit a 7 caracteres", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_VERSION", "0.1.0");
    vi.stubEnv("NEXT_PUBLIC_APP_COMMIT", "abcdef0123456789");
    expect(versionDelPanel()).toEqual({ version: "0.1.0", commit: "abcdef0" });
  });

  it("sin commit queda en null", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_VERSION", "0.1.0");
    vi.stubEnv("NEXT_PUBLIC_APP_COMMIT", "  ");
    expect(versionDelPanel()).toEqual({ version: "0.1.0", commit: null });
  });
});

describe("textoDeVersion", () => {
  it("con y sin commit", () => {
    expect(textoDeVersion({ version: "1.2.3", commit: "abc1234" })).toBe("Versión 1.2.3 (abc1234)");
    expect(textoDeVersion({ version: "1.2.3", commit: null })).toBe("Versión 1.2.3");
  });
});
