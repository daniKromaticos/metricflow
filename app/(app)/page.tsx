import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Users } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TarjetaCliente, TarjetaClienteCargando } from "@/components/cartera/tarjeta-cliente";
import { formatearRango } from "@/components/tablero/formato";
import { requireUser } from "@/lib/dal";
import { calcularPeriodo } from "@/lib/rules/periodos";
import { listarClientes, obtenerTableroCliente } from "@/lib/tablero";
import { BarraCarga } from "@/components/marca/barra-carga";

export const metadata = { title: "Clientes · MetricFlow" };

// Inicio = cartera de clientes: de un vistazo, cómo va cada uno y qué fuentes tiene.
// Un solo Suspense: la página pasa del esqueleto al contenido completo de una vez (sin
// cabecera suelta ni esqueletos que reaparecen tarjeta a tarjeta).
export default function Inicio() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
      <Suspense fallback={<InicioCargando />}>
        <Contenido />
      </Suspense>
    </main>
  );
}

async function Contenido() {
  const usuario = await requireUser();
  const clientes = await listarClientes();

  // Un usuario cliente no tiene cartera: va directo a su workspace, antes de pintar nada.
  if (usuario.rol === "cliente") {
    const suyo = clientes[0];
    if (suyo) redirect(`/clientes/${suyo.slug}`);
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
          <Users className="size-8 text-muted-foreground" aria-hidden="true" />
          <p className="font-medium">Tu workspace no está disponible. Contacta con tu agencia.</p>
        </CardContent>
      </Card>
    );
  }

  // Todos los tableros en paralelo; archivado entre el listado y la carga → null, no se muestra.
  const tableros = (await Promise.all(clientes.map((c) => obtenerTableroCliente(c.slug)))).filter(
    (t) => t !== null,
  );
  const periodo = calcularPeriodo(new Date());

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Clientes</h1>
        <p className="text-sm text-muted-foreground">
          Periodo: {formatearRango(periodo.desde, periodo.hasta)} · comparado con{" "}
          {formatearRango(periodo.anteriorDesde, periodo.anteriorHasta)}
        </p>
      </div>
      {tableros.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <Users className="size-8 text-muted-foreground" aria-hidden="true" />
            <p className="font-medium">Todavía no hay clientes</p>
            <p className="max-w-md text-sm text-muted-foreground">
              Cuando se registre el primer cliente aparecerá aquí con sus indicadores. Para ver un
              ejemplo, ejecuta <code className="font-mono text-xs">npm run db:seed-demo</code>.
            </p>
          </CardContent>
        </Card>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {tableros.map((tablero) => (
            <li key={tablero.cliente.slug}>
              <TarjetaCliente tablero={tablero} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function InicioCargando() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="Cargando clientes">
      <BarraCarga />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {Array.from({ length: 2 }, (_, i) => (
          <TarjetaClienteCargando key={i} />
        ))}
      </div>
    </div>
  );
}
