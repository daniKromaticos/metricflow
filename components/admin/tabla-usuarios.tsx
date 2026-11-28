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
import type { SeccionTablero } from "@/lib/contracts";
import { AccionesUsuario } from "./acciones-usuario";
import { ETIQUETA_ROL, ETIQUETA_SECCION_CORTA } from "./etiquetas";
import { UltimaConexion } from "./ultima-conexion";

const MAX_CHIPS = 3;

const ESTADO: Record<EstadoUsuario, { texto: string; punto: string }> = {
  activo: { texto: "Activo", punto: "bg-emerald-500" },
  desactivado: { texto: "Desactivado", punto: "bg-destructive" },
  pendiente: { texto: "Pendiente de aceptar", punto: "bg-amber-500" },
};

function Secciones({ usuario }: { usuario: UsuarioListado }) {
  if (usuario.rol !== "cliente") {
    return <span className="text-xs text-muted-foreground">Todas</span>;
  }
  const visibles = usuario.secciones.slice(0, MAX_CHIPS);
  const resto: SeccionTablero[] = usuario.secciones.slice(MAX_CHIPS);
  return (
    <ul className="flex max-w-56 flex-wrap gap-1" aria-label="Secciones permitidas">
      {visibles.map((s) => (
        <li key={s}>
          <Badge variant="secondary" className="h-5 px-1.5 text-[0.7rem]">
            {ETIQUETA_SECCION_CORTA[s]}
          </Badge>
        </li>
      ))}
      {resto.length > 0 ? (
        <li>
          <Badge
            variant="secondary"
            className="h-5 px-1.5 text-[0.7rem]"
            title={resto.map((s) => ETIQUETA_SECCION_CORTA[s]).join(", ")}
          >
            +{resto.length}
          </Badge>
        </li>
      ) : null}
    </ul>
  );
}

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
          <TableHead>Secciones</TableHead>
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
            <TableCell className="max-w-40">
              <span className="block truncate" title={u.clienteNombre ?? undefined}>
                {u.clienteNombre ?? "—"}
              </span>
            </TableCell>
            <TableCell>
              <Secciones usuario={u} />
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
