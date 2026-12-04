import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ClienteAsignable, EstadoUsuario, UsuarioListado } from "@/lib/admin/tipos";
import { AccionesUsuario } from "./acciones-usuario";
import { ETIQUETA_ROL } from "./etiquetas";
import { UltimaConexion } from "./ultima-conexion";

const ESTADO: Record<EstadoUsuario, { texto: string; punto: string }> = {
  activo: { texto: "Activo", punto: "bg-emerald-500" },
  desactivado: { texto: "Desactivado", punto: "bg-destructive" },
  pendiente: { texto: "Pendiente de aceptar", punto: "bg-amber-500" },
};

/** Tabla de usuarios. Los admins de arranque van marcados y sin acciones. */
export function TablaUsuarios({
  usuarios,
  clientes,
  usuarioActualId,
}: {
  usuarios: UsuarioListado[];
  clientes: ClienteAsignable[];
  usuarioActualId: string;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Email</TableHead>
          <TableHead>Rol</TableHead>
          <TableHead>Cliente</TableHead>
          <TableHead>Estado</TableHead>
          <TableHead>Última conexión</TableHead>
          <TableHead className="hidden md:table-cell">Invitado por</TableHead>
          <TableHead className="text-right">
            <span className="sr-only">Acciones</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {usuarios.map((u) => (
          <TableRow key={u.email}>
            <TableCell className="max-w-56 font-medium">
              <span className="block truncate" title={u.email}>
                {u.email}
                {u.id === usuarioActualId ? (
                  <span className="ml-2 text-xs font-normal text-muted-foreground">(tú)</span>
                ) : null}
              </span>
            </TableCell>
            <TableCell>
              <Badge variant="outline">{ETIQUETA_ROL[u.rol]}</Badge>
            </TableCell>
            <TableCell className="max-w-48">
              <span className="block truncate" title={u.clienteNombre ?? undefined}>
                {u.clienteNombre ?? "—"}
              </span>
              {u.clientesAdicionales.length > 0 ? (
                <span
                  className="block truncate text-xs text-muted-foreground"
                  title={u.clientesAdicionales.map((c) => c.nombre).join(", ")}
                >
                  <span className="font-medium tabular-nums">+{u.clientesAdicionales.length}</span>
                  <span className="sr-only">: </span>
                  <span className="ml-1.5">
                    {u.clientesAdicionales.map((c) => c.nombre).join(", ")}
                  </span>
                </span>
              ) : null}
            </TableCell>
            <TableCell>
              <span className="inline-flex items-center gap-1.5 text-sm">
                <span
                  className={`size-2 shrink-0 rounded-full ${ESTADO[u.estado].punto}`}
                  aria-hidden="true"
                />
                {ESTADO[u.estado].texto}
              </span>
            </TableCell>
            <TableCell>
              <UltimaConexion fecha={u.ultimaConexion} />
            </TableCell>
            <TableCell className="hidden text-xs text-muted-foreground md:table-cell">
              {u.esArranque ? "Admin de arranque" : (u.invitadoPor ?? "—")}
            </TableCell>
            <TableCell className="text-right">
              {u.esArranque || u.id === null ? (
                <span className="text-xs text-muted-foreground">Solo lectura</span>
              ) : (
                <AccionesUsuario
                  usuario={{ ...u, id: u.id }}
                  clientes={clientes}
                  esYo={u.id === usuarioActualId}
                />
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
