import { diaEnMontevideo } from "@/datos/cuentas/fechas";
import { cadenaONula, RespuestaInesperada, type Objeto } from "@/datos/supabase/respuesta";

/** Quién dio de baja la cuenta: `PROPIA` la pidió la persona desde la app; `ADMIN` la dio la administración (HU-ADM-004). */
export type OrigenDeBaja = "PROPIA" | "ADMIN";

/**
 * La cuenta de una persona inscripta se dio de baja (HU-AUTH-013, backend-supabase#343): su inscripción sigue viva y ella sigue
 * en las listas de Equipo y Reportes, con este dato para avisarlo. `en` es el día de la baja, `AAAA-MM-DD` de Montevideo.
 */
export interface BajaDeCuenta {
  origen: OrigenDeBaja;
  en: string;
}

/**
 * La baja de la cuenta de una fila de `zonas_por_colportor()` o `colportores_de_campania()` (migración 0219):
 * `cuenta_dada_de_baja_en` y `cuenta_dada_de_baja_origen`. Sin la fecha (cuenta viva, o una base que todavía no tiene las
 * columnas) no hay baja. Con la fecha, el origen tiene que ser uno de los dos conocidos: nunca se adivina quién la dio.
 */
export function bajaDeCuentaDe(rpc: string, fila: Objeto): BajaDeCuenta | null {
  const instante = cadenaONula(rpc, fila, "cuenta_dada_de_baja_en");
  if (instante === null) return null;
  const en = diaEnMontevideo(instante);
  if (en === null) throw new RespuestaInesperada(rpc, `\`cuenta_dada_de_baja_en\` no es una fecha (${instante})`);
  const origen = cadenaONula(rpc, fila, "cuenta_dada_de_baja_origen");
  if (origen !== "PROPIA" && origen !== "ADMIN") {
    throw new RespuestaInesperada(rpc, `\`cuenta_dada_de_baja_origen\` no es un origen conocido (${String(origen)})`);
  }
  return { origen, en };
}
