import type { BajaDeCuenta } from "@/datos/supabase/baja-de-cuenta";
import { textoDeBaja } from "@/lib/baja-de-cuenta";
import { cn } from "@/lib/utils";

/**
 * «<nombre> eliminó su cuenta» (o «La administración dio de baja la cuenta de <nombre>»), con el día, en la persona inscripta cuya
 * cuenta se dio de baja (HU-AUTH-013). Va en Equipo y en Reportes con el mismo texto. Es texto, no solo color: se lee igual en un
 * lector de pantalla y sin colores. Su inscripción sigue viva: la coordinación decide cuándo quitarla de la campaña.
 */
export function AvisoDeBaja({ nombre, baja, className }: { nombre: string; baja: BajaDeCuenta; className?: string }) {
  return (
    <span
      data-aviso-de-baja
      className={cn("w-fit max-w-full rounded-pastilla bg-alerta-fondo px-[7px] py-0.5 text-mini font-semibold wrap-anywhere text-alerta", className)}
    >
      {textoDeBaja(nombre, baja)}
    </span>
  );
}
