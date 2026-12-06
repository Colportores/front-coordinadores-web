import { fuenteFicha } from "@/datos/equipo/ficha";
import type {
  ColportorDeFicha,
  ResultadoFicha,
} from "@/datos/equipo/ficha/contrato";
import { pedirFicha } from "@/datos/equipo/ficha/pedir-ficha";

const LARGO_MAXIMO = 120;

/**
 * Lo que hacen las server actions de Equipo y de Inicio al pedir la ficha: le hablan a la fuente de la sesión (`fuenteFicha`). Del
 * navegador solo llegan el id y el nombre (lo que ya mostraba la fila); lo que no es un texto razonable se rechaza antes de tocar
 * la base. La campaña es la que eligió la coordinadora en el topbar, como en todas las vistas.
 */
export async function pedirFichaDeLaSesion(
  colportor: ColportorDeFicha,
): Promise<ResultadoFicha> {
  const id = typeof colportor?.id === "string" ? colportor.id.trim() : "";
  const nombre =
    typeof colportor?.nombre === "string" ? colportor.nombre.trim() : "";
  if (id === "" || id.length > LARGO_MAXIMO || nombre.length > LARGO_MAXIMO) {
    return {
      ok: false,
      causa: "rechazo",
      mensaje:
        "No se pudo abrir esa ficha. Volvé y elegí de nuevo a la persona.",
    };
  }
  return pedirFicha(fuenteFicha, { id, nombre });
}
