import type { BajaDeCuenta } from "@/datos/supabase/baja-de-cuenta";
import { diaYMes } from "@/lib/dias";

/**
 * El aviso de una cuenta dada de baja (decisión de Cristian del 03/12, «Baja e insc.», y del orquestador por el mapa): dice quién la
 * dio, con el día. «Mariana eliminó su cuenta el 03/12» si la pidió ella; «La administración dio de baja la cuenta de Mariana el
 * 03/12» si la dio la administración.
 */
export function textoDeBaja(nombre: string, baja: BajaDeCuenta): string {
  const cuando = `el ${diaYMes(baja.en)}`;
  return baja.origen === "PROPIA"
    ? `${nombre} eliminó su cuenta ${cuando}`
    : `La administración dio de baja la cuenta de ${nombre} ${cuando}`;
}
