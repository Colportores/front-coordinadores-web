import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RespuestaDelCambio } from "@/auth/acciones-contrasena-temporal";
import { PantallaDeContrasenaTemporal, type PropiedadesDeContrasenaTemporal } from "@/features/contrasena-temporal/PantallaDeContrasenaTemporal";
import { TEXTOS_DE_CONTRASENA_TEMPORAL as T } from "@/features/contrasena-temporal/textos";

/**
 * QA del PR #261 (issue #259, vista 43 web). Los tests con `skip` documentan un hallazgo del QA: el implementador saca el `skip`
 * cuando lo arregla. El resto queda como regresión. Verificado además con Chromium real y un Supabase falso (axe con contraste,
 * 375/1280, Tab, atrás, recargar, doble envío, red cortada).
 */

const CLAVE = "Nueva-clave-1";

function montar(propiedades: Partial<PropiedadesDeContrasenaTemporal> = {}) {
  const cambiar = vi.fn<PropiedadesDeContrasenaTemporal["cambiar"]>(async () => ({ tipo: "ok" }));
  const irA = vi.fn<(ruta: string) => void>();
  const resultado = render(<PantallaDeContrasenaTemporal cambiar={cambiar} irA={irA} {...propiedades} />);
  return { ...resultado, cambiar, irA };
}

const nueva = () => screen.getByLabelText(T.nueva);
const repetida = () => screen.getByLabelText(T.repetida);
const guardarBoton = () => screen.getByRole("button", { name: new RegExp(`^(${T.guardar}|${T.guardando})$`) });

async function escribir(usuario: ReturnType<typeof userEvent.setup>, a = CLAVE, b = a) {
  await usuario.type(nueva(), a);
  await usuario.type(repetida(), b);
}

beforeEach(() => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("textos literales del canvas (43A)", () => {
  it("los textos fijos son los del archivo de diseño, palabra por palabra", () => {
    expect(T.titulo).toBe("Cambiá tu contraseña");
    expect(T.texto).toBe("Entraste con una contraseña temporal. Elegí una tuya para seguir: la temporal deja de servir.");
    expect(T.nueva).toBe("NUEVA CONTRASEÑA");
    expect(T.repetida).toBe("REPETILA");
    expect(T.guardar).toBe("Guardar contraseña");
    expect(T.cerrarSesion).toBe("Cerrar sesión");
    expect(T.pie).toBe("Desde ahora entrás con esta contraseña, en el panel y en la app.");
    expect(T.noCoinciden).toBe("Las contraseñas no coinciden. Escribila igual en los dos campos.");
    expect(T.igualALaTemporal).toBe("Esa es la contraseña temporal. Elegí una distinta para seguir.");
    expect(T.guardando).toBe("Guardando…");
    expect(T.sinConexion).toBe("Necesitás conexión para cambiar la contraseña. Revisá tu internet y tocá «Guardar contraseña»: no perdés lo que escribiste.");
    expect(T.errorAlGuardar).toBe("No pudimos guardar la contraseña. Probá de nuevo en unos minutos.");
    expect(T.tituloCambiada).toBe("Listo, ya tenés tu contraseña");
    expect(T.cambiada).toBe("Desde ahora entrás con ella; la temporal ya no sirve.");
    expect(T.entrando).toBe("Entrando al panel…");
    expect(T.reglaLargoFaltan(3)).toBe("Al menos 8 caracteres · faltan 3");
  });
});

describe("teclado", () => {
  it("Tab recorre campo, «Ver», campo, «Ver», «Guardar contraseña» (apagado pero alcanzable) y «Cerrar sesión», sin trampas", async () => {
    const usuario = userEvent.setup();
    montar();
    const orden: string[] = [];
    for (let i = 0; i < 6; i++) {
      await usuario.tab();
      const e = document.activeElement as HTMLElement;
      orden.push(e.getAttribute("aria-label") ?? e.getAttribute("name") ?? e.textContent ?? "");
    }
    expect(orden).toEqual(["contrasena-nueva", "Ver la contraseña nueva", "contrasena-repetida", "Ver la contraseña repetida", "Guardar contraseña", "Cerrar sesión"]);
    await usuario.tab();
    expect(document.body).toHaveFocus();
  });

  it("Enter con el botón apagado (todo vacío o a medias) no guarda ni rompe nada", async () => {
    const usuario = userEvent.setup();
    const { cambiar } = montar();
    await usuario.type(nueva(), "abc{Enter}");
    await usuario.click(guardarBoton());
    expect(cambiar).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("«Ver» no envía el formulario y conserva lo escrito", async () => {
    const usuario = userEvent.setup();
    const { cambiar } = montar();
    await escribir(usuario);
    await usuario.click(screen.getByRole("button", { name: "Ver la contraseña nueva" }));
    expect(cambiar).not.toHaveBeenCalled();
    expect(nueva()).toHaveAttribute("type", "text");
    expect(nueva()).toHaveValue(CLAVE);
    expect(screen.getByRole("button", { name: "Ocultar la contraseña nueva" })).toBeVisible();
  });
});

describe("avisos: qué pasa y qué hacer, con la acción a mano", () => {
  it("el error al guardar es un alert, deja «Guardar contraseña» a mano para reintentar y «Cerrar sesión» como salida", async () => {
    const usuario = userEvent.setup();
    const cambiar = vi.fn(async () => ({ tipo: "no-disponible" }) as RespuestaDelCambio);
    montar({ cambiar });
    await escribir(usuario);
    await usuario.click(guardarBoton());
    expect(await screen.findByRole("alert")).toHaveTextContent(T.errorAlGuardar);
    expect(guardarBoton()).not.toHaveAttribute("aria-disabled");
    expect(screen.getByRole("link", { name: "Cerrar sesión" })).toHaveAttribute("href", "/cambiar-contrasena/salir");
    await usuario.click(guardarBoton());
    expect(cambiar).toHaveBeenCalledTimes(2);
  });

  it("sin conexión es un status (no un alert) y mientras dura no hay un segundo aviso de error encima", async () => {
    const usuario = userEvent.setup();
    montar();
    await escribir(usuario);
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByRole("status")).toHaveTextContent(T.sinConexion);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("tres fallas seguidas y un éxito: lo escrito sobrevive a todos los errores y se manda siempre lo mismo", async () => {
    const usuario = userEvent.setup();
    const respuestas: RespuestaDelCambio[] = [{ tipo: "no-disponible" }, { tipo: "no-disponible" }, { tipo: "contrasena-debil" }, { tipo: "ok" }];
    const cambiar = vi.fn(async () => respuestas.shift() ?? ({ tipo: "ok" } as RespuestaDelCambio));
    const { irA } = montar({ cambiar });
    await escribir(usuario);
    for (let i = 0; i < 3; i++) {
      await usuario.click(guardarBoton());
      await waitFor(() => expect(cambiar).toHaveBeenCalledTimes(i + 1));
      await waitFor(() => expect(guardarBoton()).not.toBeDisabled());
      expect(nueva()).toHaveValue(CLAVE);
      expect(repetida()).toHaveValue(CLAVE);
    }
    await usuario.click(guardarBoton());
    await waitFor(() => expect(irA).toHaveBeenCalledWith("/inicio"));
    expect(cambiar.mock.calls.map((c) => (c as unknown[])[0])).toEqual([CLAVE, CLAVE, CLAVE, CLAVE]);
  });
});

describe("privacidad", () => {
  it("la contraseña no sale por la consola ni aparece en los avisos en ninguno de los estados de error", async () => {
    const usuario = userEvent.setup();
    const espias = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const respuestas: RespuestaDelCambio[] = [{ tipo: "misma-contrasena" }, { tipo: "no-disponible" }, { tipo: "ok" }];
    const cambiar = vi.fn(async () => respuestas.shift() ?? ({ tipo: "ok" } as RespuestaDelCambio));
    montar({ cambiar });
    await escribir(usuario);
    await usuario.click(guardarBoton());
    await screen.findByRole("alert");
    for (const aviso of screen.getAllByRole("alert")) expect(aviso.textContent).not.toContain(CLAVE);
    await usuario.type(nueva(), "x");
    await usuario.type(repetida(), "x");
    await usuario.click(guardarBoton());
    await screen.findByText(T.errorAlGuardar);
    await usuario.click(guardarBoton());
    for (const e of espias) expect(JSON.stringify(e.mock.calls)).not.toContain(CLAVE);
  });
});

describe("al guardar: una sola navegación", () => {
  it("si el navegador avisa de un cambio de red después de guardar, no vuelve a navegar a Inicio", async () => {
    const usuario = userEvent.setup();
    const asignar = vi.fn();
    const original = window.location;
    Object.defineProperty(window, "location", { configurable: true, value: { ...original, assign: asignar } });
    try {
      render(<PantallaDeContrasenaTemporal cambiar={async () => ({ tipo: "ok" })} />);
      await escribir(usuario);
      await usuario.click(guardarBoton());
      await waitFor(() => expect(asignar).toHaveBeenCalledWith("/inicio"));
      act(() => {
        window.dispatchEvent(new Event("offline"));
        window.dispatchEvent(new Event("online"));
      });
      expect(asignar).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: original });
    }
  });
});

describe("privacidad antes de que cargue el JavaScript", () => {
  // Visto en Chromium real con el login (mismo patrón): un Enter antes de la hidratación envía el formulario como GET nativo y la
  // contraseña termina en la URL y en el log del servidor (`/acceso?correo=…&contrasena=…`). Con `method="post"` ese envío no deja nada en la URL.
  it.skip("QA #259: el formulario declara method=\"post\" para que un envío antes de hidratar no ponga la contraseña nueva en la URL", () => {
    const { container } = montar();
    expect(container.querySelector("form")?.getAttribute("method")?.toLowerCase()).toBe("post");
  });
});
