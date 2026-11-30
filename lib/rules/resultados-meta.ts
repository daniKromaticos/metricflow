import type { ResultadoCampana } from "@/lib/contracts";

/**
 * Etiquetas legibles de los indicadores de resultado de Meta. Lista CERRADA: el indicador es un
 * dato externo y nunca se muestra crudo; lo que no esté aquí cae en «Resultados».
 */
type Etiquetas = Pick<ResultadoCampana, "etiqueta" | "etiquetaCoste">;

const VISITAS_DESTINO: Etiquetas = {
  etiqueta: "Visitas a la página de destino",
  etiquetaCoste: "Por visita a la página de destino",
};
const COMPRAS: Etiquetas = { etiqueta: "Compras en el sitio web", etiquetaCoste: "Por compra" };
const CLIENTES: Etiquetas = {
  etiqueta: "Clientes potenciales",
  etiquetaCoste: "Por cliente potencial",
};

const ETIQUETAS: ReadonlyMap<string, Etiquetas> = new Map<string, Etiquetas>([
  [
    "actions:link_click",
    { etiqueta: "Clics en el enlace", etiquetaCoste: "Por clic en el enlace" },
  ],
  ["actions:omni_landing_page_view", VISITAS_DESTINO],
  ["actions:landing_page_view", VISITAS_DESTINO],
  ["actions:offsite_conversion.fb_pixel_purchase", COMPRAS],
  ["actions:omni_purchase", COMPRAS],
  ["actions:purchase", COMPRAS],
  [
    "profile_visit_view",
    { etiqueta: "Visitas al perfil de Instagram", etiquetaCoste: "Por visita al perfil" },
  ],
  ["lead", CLIENTES],
  ["actions:offsite_conversion.fb_pixel_lead", CLIENTES],
  ["actions:onsite_conversion.lead_grouped", CLIENTES],
  [
    "actions:onsite_conversion.messaging_conversation_started_7d",
    { etiqueta: "Conversaciones iniciadas", etiquetaCoste: "Por conversación" },
  ],
  ["reach", { etiqueta: "Alcance", etiquetaCoste: "Por 1000 personas alcanzadas" }],
  ["impressions", { etiqueta: "Impresiones", etiquetaCoste: "Por 1000 impresiones" }],
]);

const GENERICO: Etiquetas = { etiqueta: "Resultados", etiquetaCoste: "Por resultado" };

/** Resultado con etiquetas de la lista cerrada a partir del indicador crudo de Meta. */
export function resultadoDeIndicador(tipo: string): ResultadoCampana {
  return { tipo, ...(ETIQUETAS.get(tipo) ?? GENERICO) };
}
