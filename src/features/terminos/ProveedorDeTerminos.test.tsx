import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CABECERA_TERMINOS_PENDIENTES, CLAVE_DE_ACEPTADA, marcaDeTerminosPendientes, RUTA_SALIR_DE_TERMINOS } from "@/auth/terminos";
import { FranjaDeTerminos, ProveedorDeTerminos, useTerminos } from "@/features/terminos/ProveedorDeTerminos";
import { TEXTOS_DE_TERMINOS_EN_EL_PANEL as T } from "@/features/terminos/textos";

const AVISO = "Salió la versión v2 de los Términos. Lo que ya hiciste quedó guardado. Para seguir usando el panel tenés que aceptarla.";
const FRANJA =
  "Salió la versión v2 de los Términos. Lo que estabas haciendo ya quedó guardado. Para seguir usando el panel, aceptala con «Aceptar los Términos», arriba a la derecha.";

/** Lo que contesta el proxy a una server action cuando falta aceptar la versión `version`. */
const rechazoDelProxy = (version = "v2") =>
  new Response(marcaDeTerminosPendientes(version), {
    status: 403,
    headers: { "Content-Type": "text/plain", [CABECERA_TERMINOS_PENDIENTES]: marcaDeTerminosPendientes(version) },
  });

/** Una pantalla del panel que dispara una acción como lo hace Next: un POST con la cabecera `Next-Action`. */
function Boton({ texto = "Validar ticket", cabeceras = { "Next-Action": "abc123" } }: { texto?: string; cabeceras?: Record<string, string> }) {
  const terminos = useTerminos();
  return (
    <>
      <button type="button" onClick={() => void fetch("/cuentas", { method: "POST", headers: cabeceras }).catch(() => {})}>
        {texto}
      </button>
      <span data-testid="pendiente">{terminos.pendiente ?? "ninguna"}</span>
    </>
  );
}

let fetchOriginal: typeof window.fetch;
let respuesta: () => Response | Promise<Response>;

beforeEach(() => {
  fetchOriginal = window.fetch;
  respuesta = () => new Response("ok");
  window.fetch = vi.fn(async () => respuesta()) as unknown as typeof window.fetch;
  window.sessionStorage.clear();
  window.history.pushState(null, "", "/cuentas?ciudad=riv");
});

afterEach(() => {
  window.fetch = fetchOriginal;
  vi.useRealTimers();
});

function montar() {
  const irA = vi.fn();
  const resultado = render(
    <ProveedorDeTerminos irA={irA}>
      <FranjaDeTerminos />
      <Boton />
    </ProveedorDeTerminos>,
  );
  return { ...resultado, irA };
}

describe("38T · 08 · versión nueva con el panel abierto", () => {
  it("con todo al día no se ve nada: ni franja ni aviso", () => {
    montar();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText(T.accionDeArriba)).toBeNull();
    expect(screen.getByTestId("pendiente")).toHaveTextContent("ninguna");
  });

  it("la próxima acción frenada por el proxy muestra «Aceptá los Términos para seguir», con la franja de arriba", async () => {
    respuesta = () => rechazoDelProxy("v2");
    montar();
    await userEvent.setup().click(screen.getByRole("button", { name: "Validar ticket" }));

    const aviso = await screen.findByRole("dialog", { name: "Aceptá los Términos para seguir" });
    expect(aviso).toHaveTextContent(AVISO);
    expect(screen.getByRole("button", { name: "Leer y aceptar" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
    expect(screen.getByTestId("pendiente")).toHaveTextContent("v2");
    // La franja nombra la acción, no solo el color.
    expect(document.body).toHaveTextContent(FRANJA);
    expect(screen.getByRole("button", { name: T.accionDeArriba, hidden: true })).toBeInTheDocument();
  });

  it("no hay «Ahora no»: ni Escape ni un clic afuera cierran el aviso", async () => {
    respuesta = () => rechazoDelProxy();
    const usuario = userEvent.setup();
    montar();
    await usuario.click(screen.getByRole("button", { name: "Validar ticket" }));
    await screen.findByRole("dialog");
    expect(screen.queryByText(/ahora no/i)).toBeNull();
    await usuario.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeVisible();
    fireEvent.pointerDown(document.body);
    fireEvent.click(document.body);
    expect(screen.getByRole("dialog")).toBeVisible();
  });

  it("«Leer y aceptar» lleva a la pantalla de aceptación y vuelve después a donde estaba", async () => {
    respuesta = () => rechazoDelProxy();
    const usuario = userEvent.setup();
    const { irA } = montar();
    await usuario.click(screen.getByRole("button", { name: "Validar ticket" }));
    await usuario.click(await screen.findByRole("button", { name: "Leer y aceptar" }));
    expect(irA).toHaveBeenCalledWith("/terminos?siguiente=%2Fcuentas%3Fciudad%3Driv");
  });

  it("el botón «Aceptar los Términos» de la franja hace lo mismo", async () => {
    respuesta = () => rechazoDelProxy();
    const usuario = userEvent.setup();
    const { irA } = montar();
    await usuario.click(screen.getByRole("button", { name: "Validar ticket" }));
    await screen.findByRole("dialog");
    // El aviso tapa el resto de la pantalla (modal): se llega al botón de la franja por su texto.
    act(() => screen.getByText(T.accionDeArriba).click());
    expect(irA).toHaveBeenCalledWith("/terminos?siguiente=%2Fcuentas%3Fciudad%3Driv");
    void usuario;
  });

  it("«Cerrar sesión» va a la pantalla que cierra la sesión, la única salida que el proxy deja abierta", async () => {
    respuesta = () => rechazoDelProxy();
    const usuario = userEvent.setup();
    const { irA } = montar();
    await usuario.click(screen.getByRole("button", { name: "Validar ticket" }));
    await usuario.click(await screen.findByRole("button", { name: "Cerrar sesión" }));
    expect(irA).toHaveBeenCalledWith(RUTA_SALIR_DE_TERMINOS);
    // Un doble clic no lo repite, y mientras tanto el botón dice «Cerrando sesión…».
    await usuario.click(screen.getByRole("button", { name: T.cerrando }));
    expect(irA).toHaveBeenCalledTimes(1);
  });

  it("no tiene violaciones de accesibilidad con el aviso abierto", async () => {
    respuesta = () => rechazoDelProxy();
    const { baseElement } = montar();
    await userEvent.setup().click(screen.getByRole("button", { name: "Validar ticket" }));
    await screen.findByRole("dialog");
    const r = await axe.run(baseElement, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });
});

describe("lo que no es el rechazo del proxy no pide nada", () => {
  it("navegar sin recargar (un GET de payload, sin `Next-Action`) frenado con la misma respuesta no abre el aviso: la página se recarga sola", async () => {
    respuesta = () => rechazoDelProxy();
    montar();
    await act(async () => {
      await window.fetch("/equipo", { headers: { rsc: "1" } });
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("pendiente")).toHaveTextContent("ninguna");
  });

  it("un 403 sin la marca (un permiso de la base), un 401 o una caída no abren el aviso de Términos", async () => {
    const usuario = userEvent.setup();
    montar();
    for (const otra of [
      () => new Response("sin permiso", { status: 403, headers: { "Content-Type": "text/plain" } }),
      () => new Response("panel-acceso:vencida", { status: 401, headers: { "Content-Type": "text/plain" } }),
      () => new Response(null, { status: 503 }),
    ]) {
      respuesta = otra;
      await usuario.click(screen.getByRole("button", { name: "Validar ticket" }));
    }
    respuesta = () => {
      throw new TypeError("Failed to fetch");
    };
    await usuario.click(screen.getByRole("button", { name: "Validar ticket" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("pendiente")).toHaveTextContent("ninguna");
  });

  it("una marca que lleva cualquier cosa en vez de una versión no se toma por buena", async () => {
    respuesta = () =>
      new Response("panel-terminos:<script>", { status: 403, headers: { [CABECERA_TERMINOS_PENDIENTES]: "panel-terminos:<script>" } });
    montar();
    await userEvent.setup().click(screen.getByRole("button", { name: "Validar ticket" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("dos acciones seguidas frenadas piden aceptar una sola vez", async () => {
    respuesta = () => rechazoDelProxy();
    const usuario = userEvent.setup();
    montar();
    await usuario.click(screen.getByRole("button", { name: "Validar ticket" }));
    await screen.findByRole("dialog");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("al desmontar el proveedor deja el fetch del navegador como estaba", () => {
    const antes = window.fetch;
    const { unmount } = montar();
    expect(window.fetch).not.toBe(antes);
    unmount();
    expect(window.fetch).toBe(antes);
  });
});

describe("38T · 09 · aceptada: sigue donde estaba", () => {
  it("avisa «Aceptaste la versión v2 de los Términos. Ya podés seguir.» una vez y la borra de la pestaña", async () => {
    window.sessionStorage.setItem(CLAVE_DE_ACEPTADA, "v2");
    const { unmount } = montar();
    expect(await screen.findByRole("status")).toHaveTextContent("Aceptaste la versión v2 de los Términos. Ya podés seguir.");
    expect(window.sessionStorage.getItem(CLAVE_DE_ACEPTADA)).toBeNull();
    unmount();
    montar();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("el aviso se va solo a los 8 segundos", () => {
    vi.useFakeTimers();
    window.sessionStorage.setItem(CLAVE_DE_ACEPTADA, "v3");
    montar();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByRole("status")).toBeVisible();
    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("lo que haya en la pestaña y no sea una versión no se muestra", async () => {
    window.sessionStorage.setItem(CLAVE_DE_ACEPTADA, "<b>hola</b>");
    montar();
    await new Promise((listo) => setTimeout(listo, 20));
    expect(screen.queryByRole("status")).toBeNull();
  });
});
