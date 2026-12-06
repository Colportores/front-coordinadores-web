import { render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it } from "vitest";

import type { ColumnaDeReporte, Tendencia } from "./calculo";
import { type CeldaDeTabla, type FilaDeTabla, TablaDeReporte } from "./TablaDeReporte";

/** Issue #188: detalle del colportor con las columnas repartidas, cabecera sobre su cifra y flechas verde/rojo. */

const SUBE: Tendencia = { sentido: "sube", texto: "▲ 10%", textoAccesible: "subió 10 %" };
const BAJA: Tendencia = { sentido: "baja", texto: "▼ 8%", textoAccesible: "bajó 8 %" };
const IGUAL: Tendencia = { sentido: "igual", texto: "= 0%", textoAccesible: "sin cambios" };

const CLAVES: ColumnaDeReporte[] = ["horas", "presentaciones", "ventas", "monto", "diasTrabajados", "promedio"];
const ENCABEZADOS = ["HORAS", "PRESENTACIONES", "VENTAS", "MONTO", "DÍAS TRABAJADOS", "PROMEDIO"];

function celda(clave: ColumnaDeReporte, tendencia: Tendencia | null): CeldaDeTabla {
  return { clave, valor: "12", crudo: 12, sinDatos: false, tendencia };
}

function fila(nombre: string, tendencias: (Tendencia | null)[]): FilaDeTabla {
  return {
    tipo: "fila",
    clave: nombre,
    nombre,
    nota: null,
    enCurso: false,
    celdas: CLAVES.map((c, i) => celda(c, tendencias[i] ?? null)),
  };
}

function montar(filas: FilaDeTabla[]) {
  return render(
    <TablaDeReporte
      descripcion="Martín Techera por semana"
      primeraColumna="SEMANA"
      columnas={CLAVES.map((clave, i) => ({ clave, encabezado: ENCABEZADOS[i]! }))}
      filas={filas}
      mensajeVacio="Sin datos"
    />,
  );
}

const flecha = (texto: string) => screen.getByText(texto, { selector: "span[aria-hidden]" });

describe("TablaDeReporte · flechas verde y roja (#188)", () => {
  it("en horas, presentaciones, ventas y monto, el alza va en verde y la baja en rojo", () => {
    montar([fila("Semana 1", [SUBE, BAJA, SUBE, BAJA])]);

    const filaSemana = within(screen.getByRole("row", { name: /^Semana 1/ }));
    const flechas = filaSemana.getAllByText(/[▲▼]/);
    expect(flechas.map((f) => f.className)).toEqual(["text-exito", "text-peligro", "text-exito", "text-peligro"]);
  });

  it("sin cambios, sin tendencia y en las columnas de días, promedio y acompañadas no hay color", () => {
    montar([fila("Semana 2", [IGUAL, null, null, null, SUBE, BAJA])]);

    expect(flecha("= 0%").className).toBe("");
    expect(flecha("▲ 10%").className).toBe("");
    expect(flecha("▼ 8%").className).toBe("");
  });

  it("el color no es el único indicador: sigue la flecha con el porcentaje y la frase para el lector de pantalla", () => {
    montar([fila("Semana 1", [SUBE, BAJA])]);

    const filaSemana = within(screen.getByRole("row", { name: /^Semana 1/ }));
    expect(filaSemana.getByText("▲ 10%")).toBeInTheDocument();
    expect(filaSemana.getByText("subió 10 %")).toHaveClass("sr-only");
    expect(filaSemana.getByText("bajó 8 %")).toHaveClass("sr-only");
  });
});

describe("TablaDeReporte · ancho y cabecera (#188)", () => {
  it("las columnas de cifras se reparten el ancho por igual y la primera se queda con una parte (nunca menos de su mínimo), no con todo lo que sobra", () => {
    const { container } = montar([fila("Semana 1", [])]);

    const cols = container.querySelectorAll("colgroup col");
    expect(cols).toHaveLength(1 + CLAVES.length);
    expect((cols[0] as HTMLElement).style.width).toBe("160px");
    // Cada columna de cifras tiene al menos 80 px y el ancho de su palabra más larga: nunca se aprieta ni se corta.
    const anchos = Array.from(cols).slice(1).map((c) => parseInt((c as HTMLElement).style.width));
    expect(anchos.every((a) => a >= 80)).toBe(true);
    expect(container.querySelector("table")).toHaveClass("table-fixed", "w-full");
  });

  it("cada encabezado va alineado a su cifra y con un separador; la tendencia va debajo de la cifra, no al lado (32 · K · 01)", () => {
    montar([fila("Semana 1", [SUBE])]);

    const encabezados = screen.getAllByRole("columnheader").slice(1);
    expect(encabezados.map((e) => e.textContent)).toEqual(ENCABEZADOS);
    for (const e of encabezados) {
      expect(e).toHaveClass("text-right", "border-l");
      expect(e.querySelector("span[aria-hidden]")).toBeNull();
    }
    // Las celdas de datos comparten el separador; la cifra y, debajo, la tendencia.
    const celdas = within(screen.getByRole("row", { name: /^Semana 1/ })).getAllByRole("cell");
    expect(celdas).toHaveLength(CLAVES.length);
    for (const c of celdas) {
      expect(c).toHaveClass("border-l");
      expect(c.firstElementChild).toHaveClass("flex-col");
    }
  });

  it("la columna del colportor o del período queda fija al desplazar hacia el costado, y la tabla tiene un alto mínimo para que las tarjetas no la dejen sin filas", () => {
    const { container } = montar([fila("Semana 1", [SUBE])]);

    expect(screen.getAllByRole("columnheader")[0]).toHaveClass("sticky", "left-0");
    expect(screen.getByRole("rowheader", { name: /Semana 1/ })).toHaveClass("sticky", "left-0", "bg-superficie");
    expect(container.firstElementChild?.className).toMatch(/min-h-\[250px\]/);
  });

  it("ningún encabezado usa corte dentro de la palabra: la columna tiene ancho para la más larga y no hay tope que la apriete (#207)", () => {
    montar([fila("Semana 1", [])]);

    const encabezados = screen.getAllByRole("columnheader").slice(1);
    for (const e of encabezados) {
      const texto = e.querySelector("span") as HTMLElement;
      // Sin `wrap-anywhere`, `break-all` ni `break-words` (partían «PRESENTACIONE / S»), y sin tope de ancho que apriete la palabra.
      expect(texto.className).not.toMatch(/wrap-anywhere|break-all|break-words|overflow-wrap|\bmin-w-0\b|\btruncate\b|\bshrink/);
    }
    expect(screen.getByText("PRESENTACIONES")).toBeInTheDocument();
    expect(screen.getByText("DÍAS TRABAJADOS")).toBeInTheDocument(); // varias palabras: se parte en el espacio, no dentro de una
  });

  it("con muchas filas y un nombre larguísimo la tabla sigue entera: nombre cortado con su título, sin violaciones axe", async () => {
    const largo = "N".repeat(150);
    const filas = [fila(largo, [SUBE, BAJA]), ...Array.from({ length: 60 }, (_, i) => fila(`Semana ${i + 2}`, [SUBE]))];
    const { container } = montar(filas);

    expect(screen.getByTitle(largo)).toHaveClass("truncate");
    const resultado = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(resultado.violations).toEqual([]);
  });

  it("sin filas muestra el mensaje y el encabezado sigue", () => {
    montar([]);

    expect(screen.getByText("Sin datos")).toBeInTheDocument();
    expect(screen.getAllByRole("columnheader")).toHaveLength(1 + CLAVES.length);
  });
});
