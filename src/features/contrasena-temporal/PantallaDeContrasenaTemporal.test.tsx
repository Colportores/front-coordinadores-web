import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RespuestaDelCambio } from "@/auth/acciones-contrasena-temporal";
import { PantallaDeContrasenaTemporal, type PropiedadesDeContrasenaTemporal } from "@/features/contrasena-temporal/PantallaDeContrasenaTemporal";
import { TEXTOS_DE_CONTRASENA_TEMPORAL as T } from "@/features/contrasena-temporal/textos";

/** axe en jsdom no mide contraste (no hay layout). */
async function violaciones(raiz: Element) {
  const r = await axe.run(raiz, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

function diferida<X>() {
  let resolver!: (valor: X) => void;
  let rechazar!: (error: unknown) => void;
  const promesa = new Promise<X>((res, rej) => {
    resolver = res;
    rechazar = rej;
  });
  return { promesa, resolver, rechazar };
}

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
const reglas = () => screen.getByRole("list", { name: T.reglasTitulo });

async function escribir(usuario: ReturnType<typeof userEvent.setup>, a = CLAVE, b = a) {
  await usuario.type(nueva(), a);
  await usuario.type(repetida(), b);
}

function sinRed(valor: boolean) {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(!valor);
  act(() => {
    window.dispatchEvent(new Event(valor ? "offline" : "online"));
  });
}

beforeEach(() => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("43A · 01 al entrar", () => {
  it("título, explicación, campos vacíos, reglas sin marcar y «Guardar contraseña» apagado", async () => {
    const { container } = montar();
    expect(screen.getByRole("heading", { level: 1, name: "Cambiá tu contraseña" })).toBeVisible();
    expect(screen.getByText("Entraste con una contraseña temporal. Elegí una tuya para seguir: la temporal deja de servir.")).toBeVisible();
    expect(nueva()).toHaveValue("");
    expect(repetida()).toHaveValue("");
    expect(guardarBoton()).toHaveAttribute("aria-disabled", "true");
    const textos = [...reglas().querySelectorAll("li")].map((li) => li.textContent);
    expect(textos).toEqual(["○Al menos 8 caracteres", "○Una mayúscula", "○Un número", "○Distinta de la temporal"]);
    expect(screen.queryByText(T.pie)).not.toBeInTheDocument();
    expect(await violaciones(container)).toEqual([]);
  });

  it("no pide la contraseña temporal y no se saltea: la única salida es «Cerrar sesión»", () => {
    montar();
    expect(screen.queryByLabelText(/temporal|actual/i)).not.toBeInTheDocument();
    expect(screen.getAllByLabelText(/CONTRASEÑA|REPETILA/)).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /ahora no|omitir|volver|atrás/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cerrar sesión" })).toHaveAttribute("href", "/cambiar-contrasena/salir");
  });

  it("«Ver» y «Ocultar» muestran cada campo por separado", async () => {
    const usuario = userEvent.setup();
    montar();
    expect(nueva()).toHaveAttribute("type", "password");
    await usuario.click(screen.getByRole("button", { name: "Ver la contraseña nueva" }));
    expect(nueva()).toHaveAttribute("type", "text");
    expect(repetida()).toHaveAttribute("type", "password");
    await usuario.click(screen.getByRole("button", { name: "Ocultar la contraseña nueva" }));
    expect(nueva()).toHaveAttribute("type", "password");
  });
});

describe("43A · 02 lista para guardar", () => {
  it("con las reglas cumplidas y los dos campos iguales el botón se prende y sale el pie", async () => {
    const usuario = userEvent.setup();
    montar();
    await escribir(usuario);
    expect(guardarBoton()).not.toHaveAttribute("aria-disabled");
    const textos = [...reglas().querySelectorAll("li")].map((li) => li.textContent);
    expect(textos).toEqual([
      "✓Al menos 8 caracteres (cumple)",
      "✓Una mayúscula (cumple)",
      "✓Un número (cumple)",
      "✓Distinta de la temporal (cumple)",
    ]);
    expect(screen.getByText("Desde ahora entrás con esta contraseña, en el panel y en la app.")).toBeVisible();
  });

  it("Enter en un campo guarda con la contraseña escrita", async () => {
    const usuario = userEvent.setup();
    const { cambiar } = montar();
    await usuario.type(nueva(), CLAVE);
    await usuario.type(repetida(), `${CLAVE}{Enter}`);
    expect(cambiar).toHaveBeenCalledExactlyOnceWith(CLAVE);
  });
});

describe("43A · 03 no cumple las reglas", () => {
  it("dice cuántos caracteres faltan y qué regla falla; el botón no guarda", async () => {
    const usuario = userEvent.setup();
    const { cambiar } = montar();
    await usuario.type(nueva(), "abc12");
    await usuario.type(repetida(), "abc12");
    const textos = [...reglas().querySelectorAll("li")].map((li) => li.textContent);
    expect(textos).toEqual([
      "✕Al menos 8 caracteres · faltan 3 (no cumple)",
      "✕Una mayúscula (no cumple)",
      "✓Un número (cumple)",
      "✓Distinta de la temporal (cumple)",
    ]);
    expect(guardarBoton()).toHaveAttribute("aria-disabled", "true");
    await usuario.click(guardarBoton());
    expect(cambiar).not.toHaveBeenCalled();
  });
});

describe("43A · 04 no coinciden", () => {
  it("avisa bajo los campos, marca «Repetila» y no guarda", async () => {
    const usuario = userEvent.setup();
    const { cambiar } = montar();
    await escribir(usuario, CLAVE, "Nueva-clave-2");
    expect(screen.getByRole("alert")).toHaveTextContent("Las contraseñas no coinciden. Escribila igual en los dos campos.");
    expect(repetida()).toHaveAttribute("aria-invalid", "true");
    expect(nueva()).not.toHaveAttribute("aria-invalid");
    expect(guardarBoton()).toHaveAttribute("aria-disabled", "true");
    await usuario.click(guardarBoton());
    expect(cambiar).not.toHaveBeenCalled();
  });

  it("no avisa con cada letra: espera a salir del campo o a que la repetición ya sea tan larga", async () => {
    const usuario = userEvent.setup();
    montar();
    await usuario.type(nueva(), CLAVE);
    await usuario.type(repetida(), "Nu");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await usuario.tab();
    expect(screen.getByRole("alert")).toHaveTextContent("no coinciden");
  });

  it("al corregirla el aviso se va y el botón se prende", async () => {
    const usuario = userEvent.setup();
    montar();
    await escribir(usuario, CLAVE, `${CLAVE}x`);
    expect(screen.getByRole("alert")).toBeVisible();
    await usuario.type(repetida(), "{Backspace}");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(guardarBoton()).not.toHaveAttribute("aria-disabled");
  });
});

describe("43A · 05 igual a la temporal", () => {
  it("el servidor la rechaza: aviso rojo, regla en ✕, foco al primer campo y no se reenvía la misma", async () => {
    const usuario = userEvent.setup();
    const cambiar = vi.fn<PropiedadesDeContrasenaTemporal["cambiar"]>(async () => ({ tipo: "misma-contrasena" }));
    montar({ cambiar });
    await escribir(usuario);
    await usuario.click(guardarBoton());
    expect(await screen.findByText("Esa es la contraseña temporal. Elegí una distinta para seguir.")).toBeVisible();
    expect(screen.getAllByRole("alert")[0]).toHaveTextContent("Esa es la contraseña temporal");
    await waitFor(() => expect(nueva()).toHaveFocus());
    expect(nueva()).toHaveAttribute("aria-invalid", "true");
    expect(reglas().querySelectorAll("li")[3]).toHaveTextContent("✕Distinta de la temporal (no cumple)");
    expect(guardarBoton()).toHaveAttribute("aria-disabled", "true");
    await usuario.click(guardarBoton());
    expect(cambiar).toHaveBeenCalledTimes(1);
    // Los datos escritos quedan para corregir.
    expect(nueva()).toHaveValue(CLAVE);
  });

  it("al escribir otra el aviso se va y se puede guardar de nuevo", async () => {
    const usuario = userEvent.setup();
    const cambiar = vi.fn<PropiedadesDeContrasenaTemporal["cambiar"]>(async (c) => (c === CLAVE ? { tipo: "misma-contrasena" } : { tipo: "ok" }));
    const { irA } = montar({ cambiar });
    await escribir(usuario);
    await usuario.click(guardarBoton());
    await screen.findByText(T.igualALaTemporal);
    await usuario.clear(nueva());
    await usuario.clear(repetida());
    await escribir(usuario, "Otra-clave-2");
    expect(screen.queryByText(T.igualALaTemporal)).not.toBeInTheDocument();
    expect(reglas().querySelectorAll("li")[3]).toHaveTextContent("✓Distinta de la temporal");
    await usuario.click(guardarBoton());
    await waitFor(() => expect(irA).toHaveBeenCalledWith("/inicio"));
  });
});

describe("43A · 06 guardando", () => {
  it("apaga campos y botón, esconde «Cerrar sesión» y no deja guardar dos veces (doble clic, Enter)", async () => {
    const usuario = userEvent.setup();
    const espera = diferida<RespuestaDelCambio>();
    const cambiar = vi.fn<PropiedadesDeContrasenaTemporal["cambiar"]>(() => espera.promesa);
    montar({ cambiar });
    await escribir(usuario);
    await usuario.click(guardarBoton());
    await usuario.dblClick(guardarBoton());
    await usuario.keyboard("{Enter}");
    expect(cambiar).toHaveBeenCalledTimes(1);
    expect(guardarBoton()).toHaveTextContent("Guardando…");
    expect(nueva()).toBeDisabled();
    expect(repetida()).toBeDisabled();
    expect(screen.queryByRole("link", { name: "Cerrar sesión" })).not.toBeInTheDocument();
    await act(async () => espera.resolver({ tipo: "ok" }));
  });
});

describe("43A · 07 sin conexión", () => {
  it("lo dice con el texto del canvas, deja lo escrito y no intenta guardar", async () => {
    const usuario = userEvent.setup();
    const { cambiar } = montar();
    await escribir(usuario);
    sinRed(true);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Necesitás conexión para cambiar la contraseña. Revisá tu internet y tocá «Guardar contraseña»: no perdés lo que escribiste.",
    );
    expect(guardarBoton()).toHaveAttribute("aria-disabled", "true");
    expect(nueva()).toHaveValue(CLAVE);
    await usuario.click(guardarBoton());
    expect(cambiar).not.toHaveBeenCalled();
  });

  it("al volver la red el botón se prende solo y guarda lo que estaba escrito", async () => {
    const usuario = userEvent.setup();
    const { cambiar } = montar();
    await escribir(usuario);
    sinRed(true);
    sinRed(false);
    expect(screen.queryByText(T.sinConexion)).not.toBeInTheDocument();
    await usuario.click(guardarBoton());
    expect(cambiar).toHaveBeenCalledExactlyOnceWith(CLAVE);
  });
});

describe("43A · 08 error al guardar", () => {
  it("«no-disponible»: aviso rojo, lo escrito queda, el botón vuelve a prenderse y el foco al primer campo", async () => {
    const usuario = userEvent.setup();
    const cambiar = vi.fn<PropiedadesDeContrasenaTemporal["cambiar"]>(async () => ({ tipo: "no-disponible" }));
    montar({ cambiar });
    await escribir(usuario);
    await usuario.click(guardarBoton());
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos guardar la contraseña. Probá de nuevo en unos minutos.");
    expect(nueva()).toHaveValue(CLAVE);
    expect(repetida()).toHaveValue(CLAVE);
    expect(guardarBoton()).not.toHaveAttribute("aria-disabled");
    expect(guardarBoton()).toHaveTextContent("Guardar contraseña");
    await waitFor(() => expect(nueva()).toHaveFocus());
    expect(screen.getByRole("link", { name: "Cerrar sesión" })).toBeVisible();
    // Reintenta y entra.
    cambiar.mockResolvedValueOnce({ tipo: "ok" });
    await usuario.click(guardarBoton());
    expect(cambiar).toHaveBeenCalledTimes(2);
  });

  it("si la acción se corta a mitad de camino (rechaza) no queda trabada en «Guardando…»", async () => {
    const usuario = userEvent.setup();
    const cambiar = vi.fn<PropiedadesDeContrasenaTemporal["cambiar"]>(async () => {
      throw new Error("se cortó");
    });
    montar({ cambiar });
    await escribir(usuario);
    await usuario.click(guardarBoton());
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos guardar la contraseña");
    expect(guardarBoton()).toHaveTextContent("Guardar contraseña");
    expect(guardarBoton()).not.toHaveAttribute("aria-disabled");
    expect(nueva()).toBeEnabled();
  });

  it("dos guardados seguidos tras un error no se pisan: el segundo espera al primero", async () => {
    const usuario = userEvent.setup();
    const primera = diferida<RespuestaDelCambio>();
    const cambiar = vi.fn<PropiedadesDeContrasenaTemporal["cambiar"]>(() => primera.promesa);
    montar({ cambiar });
    await escribir(usuario);
    await usuario.click(guardarBoton());
    await usuario.click(guardarBoton());
    expect(cambiar).toHaveBeenCalledTimes(1);
    await act(async () => primera.resolver({ tipo: "no-disponible" }));
    await usuario.click(guardarBoton());
    expect(cambiar).toHaveBeenCalledTimes(2);
  });

  it("el servidor rechaza por política: avisa bajo el campo, sin tirar lo escrito", async () => {
    const usuario = userEvent.setup();
    montar({ cambiar: vi.fn(async () => ({ tipo: "contrasena-debil" }) as RespuestaDelCambio) });
    await escribir(usuario);
    await usuario.click(guardarBoton());
    expect(await screen.findByText(T.contrasenaDebil)).toBeVisible();
    expect(nueva()).toHaveAttribute("aria-invalid", "true");
    expect(nueva()).toHaveValue(CLAVE);
  });

  it("el servidor dice que es demasiado larga: «Es demasiado larga. Acortala.»", async () => {
    const usuario = userEvent.setup();
    montar({ cambiar: vi.fn(async () => ({ tipo: "contrasena-larga" }) as RespuestaDelCambio) });
    await escribir(usuario);
    await usuario.click(guardarBoton());
    expect(await screen.findByText("Es demasiado larga. Acortala.")).toBeVisible();
  });

  it("una contraseña de más de 72 bytes se avisa antes de mandar y no se manda", async () => {
    const usuario = userEvent.setup();
    const { cambiar } = montar();
    const larga = `A1${"x".repeat(80)}`;
    await usuario.type(nueva(), larga);
    await usuario.type(repetida(), larga);
    expect(screen.getAllByRole("alert").some((a) => a.textContent === "Es demasiado larga. Acortala.")).toBe(true);
    await usuario.click(guardarBoton());
    expect(cambiar).not.toHaveBeenCalled();
  });

  it("sesión vencida: no hay nada que guardar, va al login con el aviso de sesión vencida", async () => {
    const usuario = userEvent.setup();
    const { irA } = montar({ cambiar: vi.fn(async () => ({ tipo: "sesion-vencida" }) as RespuestaDelCambio) });
    await escribir(usuario);
    await usuario.click(guardarBoton());
    await waitFor(() => expect(irA).toHaveBeenCalledWith("/acceso?motivo=vencida"));
    expect(guardarBoton()).not.toHaveAttribute("aria-disabled");
  });
});

describe("43A · 09 cambiada: entra directo", () => {
  it("«Listo, ya tenés tu contraseña», «Entrando al panel…» y navega a Inicio sin pasar por el login", async () => {
    const usuario = userEvent.setup();
    const { irA, cambiar, container } = montar();
    await escribir(usuario);
    await usuario.click(guardarBoton());
    expect(await screen.findByRole("heading", { level: 1, name: "Listo, ya tenés tu contraseña" })).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("Desde ahora entrás con ella; la temporal ya no sirve.");
    expect(screen.getByText("Entrando al panel…")).toBeVisible();
    expect(screen.queryByRole("link", { name: "Cerrar sesión" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(T.nueva)).not.toBeInTheDocument();
    expect(cambiar).toHaveBeenCalledExactlyOnceWith(CLAVE);
    expect(irA).toHaveBeenCalledExactlyOnceWith("/inicio");
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveFocus());
    expect(await violaciones(container)).toEqual([]);
  });

  it("si otra pestaña ya la cambió («ya-cambiada») también sigue a Inicio", async () => {
    const usuario = userEvent.setup();
    const { irA } = montar({ cambiar: vi.fn(async () => ({ tipo: "ya-cambiada" }) as RespuestaDelCambio) });
    await escribir(usuario);
    await usuario.click(guardarBoton());
    await waitFor(() => expect(irA).toHaveBeenCalledWith("/inicio"));
  });

  it("no deja lo escrito en la pantalla ni en el DOM al entrar", async () => {
    const usuario = userEvent.setup();
    const { container } = montar();
    await escribir(usuario);
    await usuario.click(guardarBoton());
    await screen.findByText(T.entrando);
    expect(container.innerHTML).not.toContain(CLAVE);
  });
});

describe("datos límite", () => {
  it("una contraseña muy larga y un texto largo no rompen el diseño (los campos y el aviso parten líneas)", async () => {
    const usuario = userEvent.setup();
    montar();
    await usuario.type(nueva(), `A1${"x".repeat(60)}`);
    expect(nueva().className).toContain("min-w-0");
    expect(screen.getByRole("heading", { level: 1 }).className).toContain("text-balance");
  });

  it("vuelve a montarse con todo vacío (volver atrás y reentrar): sin restos de la vez anterior", async () => {
    const usuario = userEvent.setup();
    const primera = montar();
    await usuario.type(nueva(), CLAVE);
    primera.unmount();
    montar();
    expect(nueva()).toHaveValue("");
    expect(guardarBoton()).toHaveAttribute("aria-disabled", "true");
  });

  it("la contraseña con espacios y emojis cuenta por caracteres visibles y se manda tal cual", async () => {
    const usuario = userEvent.setup();
    const { cambiar } = montar();
    const clave = "Mi clave 1 😀";
    await escribir(usuario, clave);
    await usuario.click(guardarBoton());
    expect(cambiar).toHaveBeenCalledExactlyOnceWith(clave);
  });
});
