import { RuleResult, type AjusteRegla, type Metrics } from "@/lib/contracts";
import { CATALOGO, buscarRegla, resolverUmbrales } from "./catalog";

/**
 * Evalúa el catálogo contra las métricas de un cliente. Determinístico: mismo input, mismo
 * output y mismo orden (el del catálogo).
 *
 * - `activa: false` → estado "desactivada" (con sus umbrales efectivos).
 * - Umbrales efectivos = por defecto + sobrescrituras válidas (ver resolverUmbrales).
 * - Ajustes con un ruleId fuera del catálogo se ignoran; si hay varios para la misma regla,
 *   gana el último.
 */
export function evaluate(metrics: Metrics, ajustes: readonly AjusteRegla[] = []): RuleResult[] {
  const porRegla = new Map<string, AjusteRegla>();
  for (const a of ajustes) {
    if (buscarRegla(a.ruleId)) porRegla.set(a.ruleId, a);
  }

  return CATALOGO.map((regla) => {
    const ajuste = porRegla.get(regla.id);
    const umbrales = resolverUmbrales(regla, ajuste?.umbrales ?? {});
    const base = {
      ruleId: regla.id,
      fuente: regla.fuente,
      categoria: regla.categoria,
      titulo: regla.titulo,
      umbrales,
    };
    if (ajuste && !ajuste.activa) {
      return RuleResult.parse({
        ...base,
        estado: "desactivada",
        severidad: null,
        mensaje: "",
        evidencia: [],
      });
    }
    return RuleResult.parse({ ...base, ...regla.evaluar(metrics, umbrales) });
  });
}
