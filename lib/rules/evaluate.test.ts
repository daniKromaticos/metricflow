import { describe, expect, it } from "vitest";
import { RuleResult, type AjusteRegla } from "@/lib/contracts";
import { CATALOGO, umbralesPorDefecto } from "./catalog";
import { evaluate } from "./evaluate";
import { crearMetricas } from "./__fixtures__/metricas";

const m = crearMetricas({
  "ga4.sesiones": [2863, 4210],
  "gsc.clics": [900, 1000],
});

const porId = (rs: RuleResult[], id: string) => rs.find((r) => r.ruleId === id)!;

describe("evaluate", () => {
  it("devuelve un resultado válido por regla, en el orden del catálogo", () => {
    const rs = evaluate(m);
    expect(rs.map((r) => r.ruleId)).toEqual(CATALOGO.map((r) => r.id));
    for (const r of rs) expect(RuleResult.safeParse(r).success).toBe(true);
    expect(porId(rs, "ga4.caida-sesiones").estado).toBe("disparada");
    expect(porId(rs, "gsc.caida-clics").estado).toBe("ok");
    expect(porId(rs, "geo.caida-visibilidad").estado).toBe("sin-datos");
  });

  it("sin ajustes usa los umbrales por defecto", () => {
    const rs = evaluate(m);
    for (const regla of CATALOGO) {
      expect(porId(rs, regla.id).umbrales).toEqual(umbralesPorDefecto(regla));
    }
  });

  it("regla desactivada", () => {
    const rs = evaluate(m, [{ ruleId: "ga4.caida-sesiones", activa: false, umbrales: {} }]);
    expect(porId(rs, "ga4.caida-sesiones")).toMatchObject({
      estado: "desactivada",
      severidad: null,
      mensaje: "",
      evidencia: [],
    });
  });

  it("sobrescritura válida: cambia el resultado y los umbrales del resultado", () => {
    const rs = evaluate(m, [
      { ruleId: "gsc.caida-clics", activa: true, umbrales: { caidaAviso: 0.1, minAnterior: 1000 } },
    ]);
    const r = porId(rs, "gsc.caida-clics");
    expect(r.estado).toBe("disparada");
    expect(r.umbrales).toEqual({ caidaAviso: 0.1, caidaCritico: 0.4, minAnterior: 1000 });
  });

  it("sobrescritura inválida o clave desconocida se ignora", () => {
    const rs = evaluate(m, [
      { ruleId: "gsc.caida-clics", activa: true, umbrales: { caidaAviso: -3, rara: 1 } },
    ]);
    const r = porId(rs, "gsc.caida-clics");
    expect(r.estado).toBe("ok");
    expect(r.umbrales).toEqual({ caidaAviso: 0.2, caidaCritico: 0.4, minAnterior: 100 });
  });

  it("ruleId desconocido se ignora", () => {
    const ajuste: AjusteRegla = { ruleId: "ga4.no-existe", activa: false, umbrales: {} };
    expect(evaluate(m, [ajuste])).toEqual(evaluate(m));
  });

  it("varios ajustes de la misma regla: gana el último", () => {
    const rs = evaluate(m, [
      { ruleId: "ga4.caida-sesiones", activa: false, umbrales: {} },
      { ruleId: "ga4.caida-sesiones", activa: true, umbrales: {} },
    ]);
    expect(porId(rs, "ga4.caida-sesiones").estado).toBe("disparada");
  });

  it("determinismo: mismo input, mismo output y orden", () => {
    const ajustes: AjusteRegla[] = [
      { ruleId: "gsc.caida-clics", activa: true, umbrales: { caidaAviso: 0.05 } },
    ];
    expect(JSON.stringify(evaluate(m, ajustes))).toBe(JSON.stringify(evaluate(m, ajustes)));
  });

  it("sin ninguna fuente todo es sin-datos", () => {
    expect(evaluate(crearMetricas({})).every((r) => r.estado === "sin-datos")).toBe(true);
  });
});
