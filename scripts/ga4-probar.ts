// Prueba de solo lectura contra GA4 real: no escribe en la base de datos.
// Uso: npm run ga4:probar [-- --propiedad <id>]
import { crearFuenteGa4 } from "@/lib/sources/ga4";

const MS_DIA = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);

async function main() {
  const argumentos = process.argv.slice(2);
  const i = argumentos.indexOf("--propiedad");
  const propiedadId = i >= 0 ? argumentos[i + 1] : undefined;
  if (i >= 0 && (!propiedadId || propiedadId.startsWith("--"))) {
    throw new Error("Falta el valor de --propiedad. Uso: npm run ga4:probar -- --propiedad <id>");
  }

  const fuente = crearFuenteGa4();

  console.log("Propiedades accesibles:");
  const propiedades = await fuente.listarPropiedades();
  if (propiedades.length === 0) {
    console.log("  (ninguna: añade la cuenta de servicio como Lector en la propiedad)");
  }
  for (const p of propiedades) console.log(`  ${p.id}  ${p.nombre}  [${p.cuenta}]`);

  if (!propiedadId) return;

  const hoy = new Date();
  const snapshot = await fuente.obtenerDiario({
    propiedadId,
    desde: iso(new Date(hoy.getTime() - 7 * MS_DIA)),
    hasta: iso(hoy),
  });
  const sesiones = snapshot.filas.reduce((suma, f) => suma + f.sesiones, 0);
  const ingresos = snapshot.filas.reduce((suma, f) => suma + f.ingresos, 0);
  console.log(`\nPropiedad ${propiedadId} (${snapshot.desde} a ${snapshot.hasta})`);
  console.log(`  Filas: ${snapshot.filas.length}`);
  console.log(`  Sesiones: ${sesiones}`);
  console.log(`  Usuarios activos (rango): ${snapshot.usuariosActivosTotales}`);
  console.log(`  Ingresos: ${ingresos.toFixed(2)} ${snapshot.moneda}`);
  const suma = (
    campo:
      | "vistasProducto"
      | "agregadosCarrito"
      | "agregadosFavoritos"
      | "iniciosCheckout"
      | "transacciones",
  ) => snapshot.filas.reduce((s, f) => s + f[campo], 0);
  console.log("  Embudo (eventos):");
  console.log(`    Vistas de producto (view_item): ${suma("vistasProducto")}`);
  console.log(`    Agregados al carrito (add_to_cart): ${suma("agregadosCarrito")}`);
  console.log(`    Agregados a favoritos (add_to_wishlist): ${suma("agregadosFavoritos")}`);
  console.log(`    Inicios de checkout (begin_checkout): ${suma("iniciosCheckout")}`);
  console.log(`    Compras (transacciones): ${suma("transacciones")}`);
  console.log(`  Zona horaria: ${snapshot.zonaHoraria}`);
}

main().catch((error) => {
  console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
