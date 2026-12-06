import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { ColportorDeFicha } from "@/datos/equipo/ficha/contrato";

import { TEXTO_FICHA_NO_DISPONIBLE, useFichaEnLaUrl } from "./ficha-en-la-url";

/** La dirección que ve Next (`useSearchParams`) es la del navegador: así se prueba también «recargar con la ficha abierta». */
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }));

const GENTE: Record<string, ColportorDeFicha> = { a: { id: "a", nombre: "Ana" }, b: { id: "b", nombre: "Beto" } };
const conocida = (id: string) => GENTE[id] ?? null;

function Prueba({ habilitada = true }: { habilitada?: boolean }) {
  const { ficha, abrir, cerrar, noDisponible } = useFichaEnLaUrl(conocida, habilitada);
  return (
    <div>
      <p data-testid="abierta">{ficha ? ficha.nombre : "ninguna"}</p>
      {noDisponible && <p role="status">{TEXTO_FICHA_NO_DISPONIBLE}</p>}
      <button type="button" onClick={() => abrir(GENTE.a)}>
        abrir Ana
      </button>
      <button type="button" onClick={() => abrir(GENTE.b)}>
        abrir Beto
      </button>
      <button type="button" onClick={cerrar}>
        cerrar
      </button>
    </div>
  );
}

const abierta = () => screen.getByTestId("abierta").textContent;
const direccion = () => window.location.pathname + window.location.search;

describe("la ficha abierta vive en la dirección (#254)", () => {
  it("abrirla suma `?ficha=<id>` y «‹ Volver» la cierra y deja la dirección como estaba, sin una entrada de más", async () => {
    window.history.replaceState(null, "", "/equipo");
    const usuario = userEvent.setup();
    render(<Prueba />);

    await usuario.click(screen.getByRole("button", { name: "abrir Ana" }));
    expect(abierta()).toBe("Ana");
    expect(direccion()).toBe("/equipo?ficha=a");

    await usuario.click(screen.getByRole("button", { name: "cerrar" }));
    expect(abierta()).toBe("ninguna");
    await waitFor(() => expect(direccion()).toBe("/equipo"));
  });

  it("«Atrás» del navegador la cierra y «Adelante» la vuelve a abrir", async () => {
    window.history.replaceState(null, "", "/equipo");
    const usuario = userEvent.setup();
    render(<Prueba />);
    await usuario.click(screen.getByRole("button", { name: "abrir Ana" }));

    act(() => window.history.back());
    await waitFor(() => expect(abierta()).toBe("ninguna"));
    expect(direccion()).toBe("/equipo");

    act(() => window.history.forward());
    await waitFor(() => expect(abierta()).toBe("Ana"));
    expect(direccion()).toBe("/equipo?ficha=a");
  });

  it("recargar la deja abierta; «‹ Volver» solo saca el parámetro (no hay una entrada propia a la que volver)", async () => {
    window.history.replaceState(null, "", "/equipo?ficha=b");
    const atras = vi.spyOn(window.history, "back");
    const usuario = userEvent.setup();
    render(<Prueba />);

    expect(abierta()).toBe("Beto");
    await usuario.click(screen.getByRole("button", { name: "cerrar" }));

    expect(abierta()).toBe("ninguna");
    expect(direccion()).toBe("/equipo");
    expect(atras).not.toHaveBeenCalled();
    atras.mockRestore();
  });

  it("una persona que la pantalla no conoce (el vínculo es viejo) no abre nada: lo dice y saca el parámetro de la dirección", () => {
    window.history.replaceState(null, "", "/equipo?ficha=desconocida&ciudad=riv");

    render(<Prueba />);

    expect(abierta()).toBe("ninguna");
    expect(screen.getByRole("status")).toHaveTextContent("Esa ficha ya no está disponible.");
    expect(direccion()).toBe("/equipo?ciudad=riv");
  });

  it("el aviso se va al abrir otra ficha", async () => {
    window.history.replaceState(null, "", "/equipo?ficha=desconocida");
    const usuario = userEvent.setup();
    render(<Prueba />);

    await usuario.click(screen.getByRole("button", { name: "abrir Ana" }));

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(abierta()).toBe("Ana");
  });

  it("«Adelante» hacia un vínculo que no existe también lo dice, sin dejarlo en la dirección", async () => {
    window.history.replaceState(null, "", "/equipo");
    const usuario = userEvent.setup();
    render(<Prueba />);
    await usuario.click(screen.getByRole("button", { name: "abrir Ana" }));
    act(() => window.history.back());
    await waitFor(() => expect(abierta()).toBe("ninguna"));
    act(() => window.history.pushState(null, "", "/equipo?ficha=desconocida"));
    act(() => window.dispatchEvent(new PopStateEvent("popstate")));

    expect(await screen.findByRole("status")).toHaveTextContent("Esa ficha ya no está disponible.");
    expect(direccion()).toBe("/equipo");
  });

  it("si la pantalla no sabe abrir fichas, un vínculo no avisa ni toca la dirección", () => {
    window.history.replaceState(null, "", "/equipo?ficha=a");

    render(<Prueba habilitada={false} />);

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("con la ficha abierta, tocar el menú (misma ruta, sin `?ficha`) y después «‹ Volver» la cierra a la primera: no vuelve a la entrada con la ficha", async () => {
    window.history.replaceState(null, "", "/equipo");
    const usuario = userEvent.setup();
    render(<Prueba />);
    await usuario.click(screen.getByRole("button", { name: "abrir Ana" }));
    act(() => window.history.pushState(null, "", "/equipo"));
    const atras = vi.spyOn(window.history, "back");

    await usuario.click(screen.getByRole("button", { name: "cerrar" }));

    expect(abierta()).toBe("ninguna");
    expect(atras).not.toHaveBeenCalled();
    atras.mockRestore();
  });

  it("dos toques seguidos en «‹ Volver» no sacan al usuario de la pantalla: solo se vuelve una vez", async () => {
    window.history.replaceState(null, "", "/equipo");
    const usuario = userEvent.setup();
    render(<Prueba />);
    await usuario.click(screen.getByRole("button", { name: "abrir Ana" }));
    const atras = vi.spyOn(window.history, "back");

    await usuario.dblClick(screen.getByRole("button", { name: "cerrar" }));

    expect(atras).toHaveBeenCalledTimes(1);
    atras.mockRestore();
  });

  it("abrir la misma ficha dos veces no suma dos entradas", async () => {
    window.history.replaceState(null, "", "/equipo");
    const empujar = vi.spyOn(window.history, "pushState");
    const usuario = userEvent.setup();
    render(<Prueba />);

    await usuario.dblClick(screen.getByRole("button", { name: "abrir Ana" }));

    expect(empujar).toHaveBeenCalledTimes(1);
    empujar.mockRestore();
  });

  it("pasar de una ficha a otra deja la dirección de la última", async () => {
    window.history.replaceState(null, "", "/inicio");
    const usuario = userEvent.setup();
    render(<Prueba />);

    await usuario.click(screen.getByRole("button", { name: "abrir Ana" }));
    await usuario.click(screen.getByRole("button", { name: "abrir Beto" }));

    expect(abierta()).toBe("Beto");
    expect(direccion()).toBe("/inicio?ficha=b");
  });

  it("respeta los otros parámetros de la dirección", async () => {
    window.history.replaceState(null, "", "/equipo?ciudad=riv");
    const usuario = userEvent.setup();
    render(<Prueba />);

    await usuario.click(screen.getByRole("button", { name: "abrir Ana" }));

    expect(direccion()).toBe("/equipo?ciudad=riv&ficha=a");
  });
});
