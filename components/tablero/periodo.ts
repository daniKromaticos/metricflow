import { PRESET_POR_DEFECTO, PresetPeriodo } from "@/lib/contracts";

/** Etiquetas del filtro de periodo, en el orden en que se ofrecen. */
export const OPCIONES_PERIODO: readonly { preset: PresetPeriodo; etiqueta: string }[] = [
  { preset: "7d", etiqueta: "Últimos 7 días" },
  { preset: "28d", etiqueta: "Últimos 28 días" },
  { preset: "90d", etiqueta: "Últimos 90 días" },
  { preset: "este_mes", etiqueta: "Este mes" },
  { preset: "mes_pasado", etiqueta: "Mes pasado" },
];

export const PARAMETRO_PERIODO = "periodo";

/** Valida el valor crudo de `?periodo=`; cualquier cosa inválida cae en el preset por defecto. */
export function leerPreset(valor: string | string[] | undefined | null): PresetPeriodo {
  const crudo = Array.isArray(valor) ? valor[0] : valor;
  const r = PresetPeriodo.safeParse(crudo);
  return r.success ? r.data : PRESET_POR_DEFECTO;
}

/**
 * Añade (o quita, si es el preset por defecto) `?periodo=` a una URL, conservando el resto de
 * parámetros y el hash. Sirve para enlaces entre secciones y para el selector.
 */
export function conPeriodo(href: string, preset: PresetPeriodo): string {
  const hashAt = href.indexOf("#");
  const hash = hashAt === -1 ? "" : href.slice(hashAt);
  const sinHash = hashAt === -1 ? href : href.slice(0, hashAt);
  const [ruta = "", consulta = ""] = sinHash.split("?");
  const params = new URLSearchParams(consulta);
  if (preset === PRESET_POR_DEFECTO) params.delete(PARAMETRO_PERIODO);
  else params.set(PARAMETRO_PERIODO, preset);
  const texto = params.toString();
  return `${ruta}${texto ? `?${texto}` : ""}${hash}`;
}
