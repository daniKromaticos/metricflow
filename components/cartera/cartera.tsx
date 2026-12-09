import { redirect } from "next/navigation";
import { Users } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { esAgencia } from "@/lib/auth/autorizacion";
import { requireUser } from "@/lib/dal";
import { calcularPeriodo } from "@/lib/rules/periodos";
import { listarClientes, obtenerTableroCliente } from "@/lib/tablero";
import { formatearRango } from "@/components/tablero/formato";
import { TarjetaCliente } from "./tarjeta-cliente";

/**
 * Contenido de la cartera. Los permisos se deciden en el servidor: listarClientes() ya
 * devuelve solo los workspaces del usuario y obtenerTableroCliente() comprueba el acceso y
 * recorta lo que un cliente no ve, así que aquí no se filtra por rol.
 * - Agencia: todos los clientes.
 * - Cliente con UN workspace: va directo a él (sin cartera), antes de pintar nada.
 * - Cliente con VARIOS: ve la cartera solo con los suyos.
 */
export async function Cartera() {
  const usuario = await requireUser();
  const clientes = await listarClientes();
  const agencia = esAgencia(usuario);

  if (!agencia) {
    const unico = clientes.length === 1 ? clientes[0] : undefined;
    if (unico) redirect(`/clientes/${unico.slug}`);
    if (clientes.length === 0) {
      return (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <Users className="size-8 text-muted-foreground" aria-hidden="true" />
            <p className="font-medium">Tu workspace no está disponible. Contacta con tu agencia.</p>
          </CardContent>
        </Card>
      );
    }
  }

  // Todos los tableros en paralelo; archivado entre el listado y la carga → null, no se muestra.
  const tableros = (await Promise.all(clientes.map((c) => obtenerTableroCliente(c.slug)))).filter(
    (t) => t !== null,
  );
  const periodo = calcularPeriodo(new Date());

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {agencia ? "Clientes" : "Mis clientes"}
        </h1>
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
              <TarjetaCliente tablero={tablero} soloConectadas={!agencia} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
