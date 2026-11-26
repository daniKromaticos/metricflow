import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Marco común de las pantallas de acceso. */
export function TarjetaAuth({
  descripcion,
  children,
}: {
  descripcion: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">MetricFlow</CardTitle>
          <CardDescription>{descripcion}</CardDescription>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </main>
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
