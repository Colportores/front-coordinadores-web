import { diasEntre, lunesDe, sumarDias } from "@/lib/dias";

/** Cuántas jornadas lista «Últimas jornadas». */
export const JORNADAS_VISIBLES = 7;

/** Los últimos `JORNADAS_VISIBLES` días de trabajo (lunes a sábado) hasta `hasta`, el más nuevo primero, sin pasar de `desde`. */
export function diasDeTrabajo(hasta: string, desde: string): string[] {
  const dias: string[] = [];
  for (let d = hasta; d >= desde && dias.length < JORNADAS_VISIBLES; d = sumarDias(d, -1)) {
    const esDomingo = diasEntre(lunesDe(d), d) === 6;
    if (!esDomingo) dias.push(d);
  }
  return dias;
}
