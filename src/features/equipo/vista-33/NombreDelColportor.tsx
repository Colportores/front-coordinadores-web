/** Abrir la ficha de un colportor (vista 33 · F, front-coordinadores-web#82): quien la abre sabe a quién le pertenece el id. */
export type AlAbrirFicha = (colportor: { id: string; nombre: string }) => void;

/**
 * El nombre del colportor en una fila de Equipo. Con `alAbrirFicha` es un botón que abre su ficha (cualquiera de las tres tablas); sin
 * él (una vista que no sabe pedir la ficha) es solo texto. `data-foco` deja que, al volver de la ficha, el foco regrese a este nombre.
 */
export function NombreDelColportor({
  id,
  nombre,
  alAbrirFicha,
}: {
  id: string;
  nombre: string;
  alAbrirFicha?: AlAbrirFicha;
}) {
  if (!alAbrirFicha)
    return <span className="block wrap-anywhere">{nombre}</span>;
  return (
    <button
      type="button"
      data-foco={`ficha:${id}`}
      onClick={() => alAbrirFicha({ id, nombre })}
      className="block min-h-6 cursor-pointer text-left font-semibold wrap-anywhere text-marca-media underline-offset-2 hover:underline focus-visible:ring-[3px] focus-visible:ring-acento/50 focus-visible:outline-none"
    >
      {nombre}
    </button>
  );
}
