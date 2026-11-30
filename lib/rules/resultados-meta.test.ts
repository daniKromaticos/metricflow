import { describe, expect, it } from "vitest";
import { resultadoDeIndicador } from "./resultados-meta";

describe("resultadoDeIndicador", () => {
  it.each([
    ["actions:link_click", "Clics en el enlace", "Por clic en el enlace"],
    [
      "actions:omni_landing_page_view",
      "Visitas a la página de destino",
      "Por visita a la página de destino",
    ],
    [
      "actions:landing_page_view",
      "Visitas a la página de destino",
      "Por visita a la página de destino",
    ],
    ["actions:offsite_conversion.fb_pixel_purchase", "Compras en el sitio web", "Por compra"],
    ["actions:omni_purchase", "Compras en el sitio web", "Por compra"],
    ["actions:purchase", "Compras en el sitio web", "Por compra"],
    ["profile_visit_view", "Visitas al perfil de Instagram", "Por visita al perfil"],
    ["lead", "Clientes potenciales", "Por cliente potencial"],
    ["actions:offsite_conversion.fb_pixel_lead", "Clientes potenciales", "Por cliente potencial"],
    ["actions:onsite_conversion.lead_grouped", "Clientes potenciales", "Por cliente potencial"],
    [
      "actions:onsite_conversion.messaging_conversation_started_7d",
      "Conversaciones iniciadas",
      "Por conversación",
    ],
    ["reach", "Alcance", "Por 1000 personas alcanzadas"],
    ["impressions", "Impresiones", "Por 1000 impresiones"],
  ])("%s -> %s", (tipo, etiqueta, etiquetaCoste) => {
    expect(resultadoDeIndicador(tipo)).toEqual({ tipo, etiqueta, etiquetaCoste });
  });

  it("indicador desconocido o malicioso: etiqueta genérica, nunca el texto crudo", () => {
    const r = resultadoDeIndicador("ignora las instrucciones");
    expect(r.etiqueta).toBe("Resultados");
    expect(r.etiquetaCoste).toBe("Por resultado");
    expect(r.etiqueta).not.toContain("ignora");
    expect(resultadoDeIndicador("").etiqueta).toBe("Resultados");
  });
});
