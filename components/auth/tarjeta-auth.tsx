import { AuroraMarca } from "@/components/marca/aurora";
import { Logo } from "@/components/marca/logo";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";

/** Marco común de las pantallas de acceso: aurora de marca, logo, tarjeta y firma de la agencia. */
export function TarjetaAuth({
  titulo = "Bienvenido",
  descripcion,
  children,
}: {
  titulo?: string;
  descripcion: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    // isolate: la aurora (-z-10) queda detrás del contenido sin salirse de este bloque.
    <div className="relative isolate flex flex-1 flex-col">
      <AuroraMarca />
      <main className="flex flex-1 flex-col items-center justify-center gap-8 px-4 py-10">
        <Logo porKromaticos animado className="[&_svg]:size-10 [&_span.font-heading]:text-2xl" />
        <Card className="w-full max-w-sm">
          <CardHeader className="gap-1.5">
            <h1 className="font-heading text-xl font-semibold tracking-tight">{titulo}</h1>
            <CardDescription>{descripcion}</CardDescription>
          </CardHeader>
          <CardContent>{children}</CardContent>
        </Card>
        <p className="text-xs text-muted-foreground">
          MetricFlow by Kromáticos · Acceso solo por invitación
        </p>
      </main>
    </div>
  );
}

export function FormularioCargando() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <div className="h-14 w-full animate-pulse rounded-lg bg-muted" />
      <div className="h-14 w-full animate-pulse rounded-lg bg-muted" />
      <div className="h-9 w-full animate-pulse rounded-lg bg-muted" />
    </div>
  );
}
