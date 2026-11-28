import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Users } from "lucide-react";
import { FormularioInvitar } from "@/components/admin/formulario-invitar";
import { TablaUsuarios } from "@/components/admin/tabla-usuarios";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { db } from "@/db";
import { listarClientesAsignables, listarUsuarios } from "@/lib/admin/usuarios";
import { requireAdmin, SinPermiso, type Usuario } from "@/lib/dal";
import { env } from "@/lib/env";

export const metadata = { title: "Usuarios · MetricFlow" };

export default function PaginaUsuarios() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Usuarios</h1>
        <p className="text-sm text-muted-foreground">
          Quién puede entrar a MetricFlow y qué ve. Las cuentas se crean solo por invitación.
        </p>
      </div>
      <Suspense fallback={<Cargando />}>
        <Contenido />
      </Suspense>
    </main>
  );
}

async function Contenido() {
  let admin: Usuario;
  try {
    admin = await requireAdmin();
  } catch (error) {
    // notFound() fuera del try: no se confunde con el error.
    if (error instanceof SinPermiso) notFound();
    throw error;
  }
  const [usuarios, clientes] = await Promise.all([
    listarUsuarios(db(), env().ALLOWED_EMAILS),
    listarClientesAsignables(db()),
  ]);

  return (
    <>
      {env().SUPABASE_SECRET_KEY ? null : (
        <p
          role="alert"
          className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive"
        >
          Falta configurar SUPABASE_SECRET_KEY: no se podrán invitar ni desactivar usuarios hasta
          añadirla.
        </p>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Invitar usuario</CardTitle>
          <CardDescription>
            Recibirá un correo para fijar su contraseña. Podrás cambiar sus permisos después.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FormularioInvitar clientes={clientes} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Usuarios con acceso</CardTitle>
        </CardHeader>
        <CardContent>
          {usuarios.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <Users className="size-8 text-muted-foreground" aria-hidden="true" />
              <p className="font-medium">Todavía no hay usuarios</p>
              <p className="text-sm text-muted-foreground">
                Invita al primero con el formulario de arriba.
              </p>
            </div>
          ) : (
            <TablaUsuarios usuarios={usuarios} clientes={clientes} usuarioActualId={admin.id} />
          )}
        </CardContent>
      </Card>
    </>
  );
}

function Cargando() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <Skeleton className="h-72 w-full rounded-xl" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}
