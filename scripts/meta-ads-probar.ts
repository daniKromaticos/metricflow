// Prueba de solo lectura contra Meta Ads real: no escribe en la base de datos.
// Requiere META_SYSTEM_USER_TOKEN en el entorno. Uso: npm run meta-ads:probar [-- --cuenta <id>]
import { crearFuenteMetaAds } from "@/lib/sources/meta-ads";

const MS_DIA = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);

async function main() {
  const argumentos = process.argv.slice(2);
  const i = argumentos.indexOf("--cuenta");
  const cuentaId = i >= 0 ? argumentos[i + 1] : undefined;
  if (i >= 0 && (!cuentaId || cuentaId.startsWith("--"))) {
    throw new Error("Falta el valor de --cuenta. Uso: npm run meta-ads:probar -- --cuenta <id>");
  }

  // Se lee directo del entorno: env() exigiría también las variables de la base de datos.
  const token = process.env.META_SYSTEM_USER_TOKEN;
  if (!token) throw new Error("Falta META_SYSTEM_USER_TOKEN en el entorno (.env.local).");
  const fuente = crearFuenteMetaAds(token);

  console.log("Cuentas publicitarias accesibles:");
  const cuentas = await fuente.listarCuentas();
  if (cuentas.length === 0) {
    console.log("  (ninguna: asigna cuentas al usuario del sistema en el Business Manager)");
  }
  for (const c of cuentas) {
    console.log(`  ${c.id}  ${c.nombre}  ${c.moneda}  [${c.negocio ?? "sin negocio"}]`);
  }

  if (!cuentaId) return;

  const hoy = new Date();
  const desde = iso(new Date(hoy.getTime() - 7 * MS_DIA));
  const hasta = iso(hoy);
  const snapshot = await fuente.obtenerDiario({
    cuentaId,
    desde,
    hasta,
    rangosAlcance: [],
    rangosAlcanceCampanas: [{ desde, hasta }],
  });
  const suma = (
    campo: "gasto" | "impresiones" | "clicsEnlace" | "compras" | "valorCompras" | "leads",
  ) => snapshot.filas.reduce((total, f) => total + f[campo], 0);
  console.log(`\nCuenta ${cuentaId} (${snapshot.desde} a ${snapshot.hasta})`);
  console.log(`  Filas: ${snapshot.filas.length}`);
  console.log(`  Gasto: ${suma("gasto").toFixed(2)} ${snapshot.moneda}`);
  console.log(`  Impresiones: ${suma("impresiones")}`);
  console.log(`  Alcance (rango): ${snapshot.alcancePorRango[0]?.alcance ?? 0}`);
  console.log(`  Clics en enlace: ${suma("clicsEnlace")}`);
  console.log(`  Compras: ${suma("compras")} (valor ${suma("valorCompras").toFixed(2)})`);
  console.log(`  Leads: ${suma("leads")}`);
  console.log(`  Zona horaria: ${snapshot.zonaHoraria}`);

  console.log(`\nCampañas (${snapshot.campanas.length}):`);
  for (const c of snapshot.campanas) {
    const p = c.presupuesto;
    const presupuesto =
      p.tipo === "conjuntos"
        ? "presupuesto en los conjuntos"
        : `${p.tipo} ${p.importe.toFixed(2)} ${snapshot.moneda}`;
    const propias = snapshot.filas.filter((f) => f.campanaId === c.campanaId);
    const resultados = propias.reduce((t, f) => t + f.resultados, 0);
    const indicador = propias.find((f) => f.tipoResultado)?.tipoResultado ?? "(sin indicador)";
    const alcance = snapshot.alcancePorCampana.find((a) => a.campanaId === c.campanaId)?.alcance;
    console.log(
      `  ${c.campanaId}  ${c.nombre}  [${c.estado}]  ${presupuesto}  resultados: ${resultados} ${indicador}` +
        (alcance === undefined ? "" : `  alcance: ${alcance}`),
    );
  }
}

main().catch((error) => {
  console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
