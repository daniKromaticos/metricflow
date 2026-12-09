import { Suspense } from "react";
import { Cartera } from "@/components/cartera/cartera";
import { Skeleton } from "@/components/ui/skeleton";
import { TarjetaClienteCargando } from "@/components/cartera/tarjeta-cliente";
import { BarraCarga } from "@/components/marca/barra-carga";

export const metadata = { title: "Clientes · MetricFlow" };

// Inicio = cartera de clientes (components/cartera/cartera.tsx): de un vistazo, cómo va cada uno y qué fuentes tiene.
// Un solo Suspense: la página pasa del esqueleto al contenido completo de una vez (sin
// cabecera suelta ni esqueletos que reaparecen tarjeta a tarjeta).
export default function Inicio() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
      <Suspense fallback={<InicioCargando />}>
        <Cartera />
      </Suspense>
    </main>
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
