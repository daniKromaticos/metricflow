import { Suspense } from "react";
import { Users } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TarjetaCliente, TarjetaClienteCargando } from "@/components/cartera/tarjeta-cliente";
import { formatearRango } from "@/components/tablero/formato";
import { requireUser } from "@/lib/dal";
import { calcularPeriodo } from "@/lib/rules/periodos";
import { listarClientes, obtenerTableroCliente } from "@/lib/tablero";

export const metadata = { title: "Clientes · MetricFlow" };

// Inicio = cartera de clientes: de un vistazo, cómo va cada uno y qué fuentes tiene.
export default function Inicio() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
      <Suspense fallback={<CabeceraCargando />}>
        <Cabecera />
      </Suspense>
      <Suspense fallback={<RejillaCargando />}>
        <Cartera />
      </Suspense>
    </main>
  );
}

async function Cabecera() {
  await requireUser();
  const periodo = calcularPeriodo(new Date());
  return (
    <div className="flex flex-col gap-1">
      <h1 className="text-2xl font-semibold tracking-tight">Clientes</h1>
      <p className="text-sm text-muted-foreground">
        Periodo: {formatearRango(periodo.desde, periodo.hasta)} · comparado con{" "}
        {formatearRango(periodo.anteriorDesde, periodo.anteriorHasta)}
      </p>
    </div>
  );
}

async function Cartera() {
  await requireUser();
  const clientes = await listarClientes();

  if (clientes.length === 0) {
    return (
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
    );
  }

  // Cada tarjeta carga su tablero en paralelo y se pinta en cuanto está lista.
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {clientes.map((cliente) => (
        <li key={cliente.slug}>
          <Suspense fallback={<TarjetaClienteCargando />}>
            <Tarjeta slug={cliente.slug} />
          </Suspense>
        </li>
      ))}
    </ul>
  );
}

async function Tarjeta({ slug }: { slug: string }) {
  const tablero = await obtenerTableroCliente(slug);
  // Archivado entre el listado y la carga: no se muestra.
  return tablero ? <TarjetaCliente tablero={tablero} /> : null;
}

function CabeceraCargando() {
  return (
    <div className="flex flex-col gap-2" role="status" aria-label="Cargando">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-4 w-80 max-w-full" />
    </div>
  );
}

function RejillaCargando() {
  return (
    <div className="grid gap-4 md:grid-cols-2" role="status" aria-label="Cargando clientes">
      {Array.from({ length: 2 }, (_, i) => (
        <TarjetaClienteCargando key={i} />
      ))}
    </div>
  );
}
