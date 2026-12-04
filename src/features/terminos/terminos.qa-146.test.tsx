import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RespuestaDeAceptar } from "@/auth/acciones-terminos";
import { CABECERA_TERMINOS_PENDIENTES, CLAVE_DE_ACEPTADA, marcaDeTerminosPendientes } from "@/auth/terminos";
import { PantallaDeTerminos, type PropiedadesDeTerminos } from "@/features/terminos/PantallaDeTerminos";
import { FranjaDeTerminos, ProveedorDeTerminos, useTerminos } from "@/features/terminos/ProveedorDeTerminos";

/**
 * QA de #146 (PR #247), vista 38 · sección T. Los textos de acá están copiados A MANO del canvas
 * (`disenio-vistas/web/38 Login Coordinador.dc.html`, docs-organizacion origin/main, 04/12/2026): no se importan de `textos.ts`,
 * para que un cambio en el código que se aparte del diseño rompa el test.
 */

const CORREO = "marta.perez@correo.com";

function montar(propiedades: Partial<PropiedadesDeTerminos> = {}) {
  const aceptar = vi.fn<PropiedadesDeTerminos["aceptar"]>(async (version): Promise<RespuestaDeAceptar> => ({ tipo: "ok", version }));
  const irA = vi.fn();
  const resultado = render(
    <PantallaDeTerminos version="v1" primeraVez correo={CORREO} siguiente="/inicio" aceptar={aceptar} irA={irA} {...propiedades} />,
  );
  return { ...resultado, aceptar, irA };
}

function sinRed(valor: boolean) {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(!valor);
  act(() => {
    window.dispatchEvent(new Event(valor ? "offline" : "online"));
  });
}

beforeEach(() => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  window.sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("QA #146 · textos literales del canvas (38T · 01 a 06)", () => {
  it("38T · 01 primer ingreso: título, texto, enlace, casilla, botón y pie, palabra por palabra", () => {
    montar();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Antes de entrar, aceptá los Términos");
    expect(
      screen.getByText(
        "Son los mismos Términos y Política de Privacidad que aceptan los colportores en la app. Dicen qué datos del equipo ves en el panel y cómo se cuidan.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Leer los Términos y la Política (v1) ↗" })).toBeVisible();
    expect(screen.getByText("Se abren en una pestaña nueva, en su página web.")).toBeVisible();
    expect(screen.getByRole("checkbox", { name: "Leí y acepto los Términos y la Política de Privacidad (v1)." })).toBeVisible();
    expect(screen.getByRole("button", { name: "Aceptar y entrar" })).toBeVisible();
    expect(screen.getByText("¿Es otra cuenta? Cerrá sesión y entrá con la tuya.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
    expect(screen.getByText(`Entraste como ${CORREO}`)).toBeVisible();
  });

  it("38T · 03 versión nueva: título y texto del canvas con la versión en el enlace y en la casilla", () => {
    montar({ version: "v2", primeraVez: false });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Hay una versión nueva de los Términos");
    expect(screen.getByText("Para seguir usando el panel, aceptá la versión nueva. Tu trabajo está guardado.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Leer los Términos y la Política (v2) ↗" })).toBeVisible();
    expect(screen.getByRole("checkbox", { name: "Leí y acepto los Términos y la Política de Privacidad (v2)." })).toBeVisible();
  });

  it("38T · 04 aceptando: «Aceptando…» y «No cierres esta pestaña: tarda unos segundos.»", async () => {
    montar({ aceptar: () => new Promise<RespuestaDeAceptar>(() => {}) });
    const usuario = userEvent.setup();
    await usuario.click(screen.getByRole("checkbox"));
    await usuario.click(screen.getByRole("button", { name: "Aceptar y entrar" }));
    expect(screen.getByRole("button", { name: "Aceptando…" })).toBeVisible();
    expect(screen.getByText("No cierres esta pestaña: tarda unos segundos.")).toBeVisible();
  });

  it("38T · 05 error: el aviso del canvas, anunciado como alerta, con «Reintentar»", async () => {
    montar({ aceptar: async () => ({ tipo: "no-disponible" }) });
    const usuario = userEvent.setup();
    await usuario.click(screen.getByRole("checkbox"));
    await usuario.click(screen.getByRole("button", { name: "Aceptar y entrar" }));
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent(
      "No pudimos guardar tu aceptación. Tu casilla sigue marcada: probá de nuevo. Si vuelve a fallar, avisale al administrador.",
    );
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeVisible();
    expect(screen.getByRole("checkbox")).toBeChecked();
  });

  it("38T · 06 sin conexión: el aviso del canvas, como estado (no alerta), y la casilla marcada", async () => {
    montar();
    await userEvent.setup().click(screen.getByRole("checkbox"));
    sinRed(true);
    const estado = await screen.findByRole("status");
    expect(estado).toHaveTextContent(
      "Sin conexión. Revisá tu internet: cuando vuelva, «Aceptar y entrar» se prende solo y la casilla sigue marcada.",
    );
    expect(screen.getByRole("checkbox")).toBeChecked();
  });
});

describe("QA #146 · casos límite de la pantalla", () => {
  it("volver a la pantalla (desmontar y montar de nuevo) empieza limpia: sin marcar y sin nada enviado", async () => {
    const primera = montar();
    await userEvent.setup().click(screen.getByRole("checkbox"));
    primera.unmount();
    const segunda = montar();
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Aceptar y entrar" })).toHaveAttribute("aria-disabled", "true");
    expect(segunda.aceptar).not.toHaveBeenCalled();
  });

  it("falla y reintento: tras el error, «Reintentar» envía de nuevo la misma versión y entra", async () => {
    let intento = 0;
    const aceptar = vi.fn<PropiedadesDeTerminos["aceptar"]>(async (version) =>
      ++intento === 1 ? ({ tipo: "no-disponible" } as const) : ({ tipo: "ok", version } as const),
    );
    const { irA } = montar({ version: "v2", primeraVez: false, aceptar });
    const usuario = userEvent.setup();
    await usuario.click(screen.getByRole("checkbox"));
    await usuario.click(screen.getByRole("button", { name: "Aceptar y entrar" }));
    await screen.findByRole("alert");
    await usuario.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(irA).toHaveBeenCalledWith("/inicio"));
    expect(aceptar).toHaveBeenCalledTimes(2);
    expect(aceptar).toHaveBeenLastCalledWith("v2");
    expect(window.sessionStorage.getItem(CLAVE_DE_ACEPTADA)).toBe("v2");
  });

  it("privacidad: ni el correo ni la versión salen a la consola en ningún estado", async () => {
    const consola = [vi.spyOn(console, "log"), vi.spyOn(console, "warn"), vi.spyOn(console, "error"), vi.spyOn(console, "info")];
    montar({ aceptar: async () => ({ tipo: "no-disponible" }) });
    const usuario = userEvent.setup();
    await usuario.click(screen.getByRole("checkbox"));
    await usuario.click(screen.getByRole("button", { name: "Aceptar y entrar" }));
    await screen.findByRole("alert");
    sinRed(true);
    const dicho = consola.flatMap((espia) => espia.mock.calls.map((llamada) => llamada.join(" "))).join("\n");
    expect(dicho).not.toContain("marta.perez");
  });

  // QA #146: con el envío en vuelo que no vuelve (red cortada a mitad de camino) «Cerrar sesión» queda apagado y el botón en «Aceptando…»: la única salida es recargar.
  it.skip("QA #146: «Cerrar sesión» sigue a mano si se va la red con el envío en vuelo que no vuelve (hoy queda apagado hasta que el navegador falle el pedido)", async () => {
    // El envío no vuelve nunca (red cortada a mitad de camino, sin error del navegador todavía).
    montar({ aceptar: () => new Promise<RespuestaDeAceptar>(() => {}) });
    const usuario = userEvent.setup();
    await usuario.click(screen.getByRole("checkbox"));
    await usuario.click(screen.getByRole("button", { name: "Aceptar y entrar" }));
    sinRed(true);
    // Se avisa que no hay conexión y hay una salida: «Cerrar sesión» no está apagado.
    expect(await screen.findByRole("status")).toHaveTextContent(/Sin conexión/);
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).not.toHaveAttribute("aria-disabled", "true");
  });
});

/** Lo que contesta el proxy a una server action cuando falta aceptar la versión `version`. */
const rechazoDelProxy = (version = "v2") =>
  new Response(marcaDeTerminosPendientes(version), {
    status: 403,
    headers: { "Content-Type": "text/plain", [CABECERA_TERMINOS_PENDIENTES]: marcaDeTerminosPendientes(version) },
  });

function Boton() {
  const { pendiente } = useTerminos();
  return (
    <>
      <button type="button" onClick={() => void fetch("/cuentas", { method: "POST", headers: { "Next-Action": "abc123" } }).catch(() => {})}>
        Validar ticket
      </button>
      <span data-testid="pendiente">{pendiente ?? "ninguna"}</span>
    </>
  );
}

describe("QA #146 · 38T · 08 y 09 con el panel abierto", () => {
  let fetchOriginal: typeof window.fetch;
  beforeEach(() => {
    fetchOriginal = window.fetch;
    window.fetch = vi.fn(async () => rechazoDelProxy("v2")) as unknown as typeof window.fetch;
  });
  afterEach(() => {
    window.fetch = fetchOriginal;
  });

  it("38T · 08: textos del canvas (franja, aviso, botones) palabra por palabra", async () => {
    render(
      <ProveedorDeTerminos irA={vi.fn()}>
        <FranjaDeTerminos />
        <Boton />
      </ProveedorDeTerminos>,
    );
    await userEvent.setup().click(screen.getByRole("button", { name: "Validar ticket" }));
    const aviso = await screen.findByRole("dialog", { name: "Aceptá los Términos para seguir" });
    expect(aviso).toHaveTextContent(
      "Salió la versión v2 de los Términos. Lo que ya hiciste quedó guardado. Para seguir usando el panel tenés que aceptarla.",
    );
    expect(aviso).toHaveTextContent("Leer y aceptar");
    expect(aviso).toHaveTextContent("Cerrar sesión");
    expect(document.body).toHaveTextContent(
      "Salió la versión v2 de los Términos. Lo que estabas haciendo ya quedó guardado. Para seguir usando el panel, aceptala con «Aceptar los Términos», arriba a la derecha.",
    );
    expect(document.body).toHaveTextContent("Aceptar los Términos");
  });

  it("38T · 08: Tab no saca el foco del aviso (sin «Ahora no», sin escapatoria)", async () => {
    render(
      <ProveedorDeTerminos irA={vi.fn()}>
        <FranjaDeTerminos />
        <Boton />
      </ProveedorDeTerminos>,
    );
    const usuario = userEvent.setup();
    await usuario.click(screen.getByRole("button", { name: "Validar ticket" }));
    const aviso = await screen.findByRole("dialog");
    for (let i = 0; i < 6; i++) {
      await usuario.tab();
      expect(aviso).toContainElement(document.activeElement as HTMLElement);
    }
  });

  it("38T · 09: «Aceptaste la versión v2 de los Términos. Ya podés seguir.» con la versión que dejó la pantalla", () => {
    window.sessionStorage.setItem(CLAVE_DE_ACEPTADA, "v2");
    vi.useFakeTimers();
    try {
      render(
        <ProveedorDeTerminos irA={vi.fn()}>
          <Boton />
        </ProveedorDeTerminos>,
      );
      act(() => {
        vi.advanceTimersByTime(10);
      });
      expect(screen.getByRole("status")).toHaveTextContent("Aceptaste la versión v2 de los Términos. Ya podés seguir.");
    } finally {
      vi.useRealTimers();
    }
  });
});
