import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

// Placeholder de la Fase 1. La vista general real llega en T-12.
export default function Inicio() {
  return (
    <main className="flex flex-1 items-center justify-center p-8">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>MetricFlow</CardTitle>
          <CardDescription>Dashboard interno de la agencia. En construcción.</CardDescription>
        </CardHeader>
      </Card>
    </main>
  );
}
