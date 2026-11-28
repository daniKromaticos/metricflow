// Prueba de conexión con Supabase: solo lectura, nunca imprime secretos.
// Uso: npm run db:probar
import nextEnv from "@next/env";
import postgres from "postgres";

nextEnv.loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });

const ok = (msg) => console.log(`  ✔ ${msg}`);
const mal = (msg) => console.log(`  ✘ ${msg}`);
const info = (msg) => console.log(`    ${msg}`);
let fallos = 0;

/** host:puerto sin usuario ni contraseña. */
function destino(url) {
  if (!url) return "(sin URL)";
  try {
    const u = new URL(url);
    return `${u.hostname}:${u.port || "5432"}`;
  } catch {
    return "(URL inválida)";
  }
}

/** Mensaje de error sin la URL (que lleva la contraseña). */
function limpiar(error, ...urls) {
  let texto = String(error?.message ?? error);
  for (const url of urls) if (url) texto = texto.replaceAll(url, "<url>");
  return texto.replace(/postgres(ql)?:\/\/[^\s]+/g, "<url>");
}

console.log("\n1. Variables");
const requeridas = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "DATABASE_URL",
  "DIRECT_URL",
  "ALLOWED_EMAILS",
];
for (const nombre of requeridas) {
  if (process.env[nombre]?.trim()) ok(nombre);
  else {
    mal(`${nombre} falta o está vacía`);
    fallos++;
  }
}

async function probarBase(nombre, url, extra) {
  console.log(`\n${nombre} → ${destino(url)}`);
  if (!url) return mal("sin URL, se omite");
  const sql = postgres(url, {
    prepare: false,
    max: 1,
    max_pipeline: 1,
    connect_timeout: 10,
    idle_timeout: 1,
  });
  try {
    const [r] = await sql`SELECT current_user AS usuario, split_part(version(), ' ', 2) AS version`;
    ok(`conecta como "${r.usuario}" (Postgres ${r.version})`);
    await extra?.(sql);
  } catch (error) {
    mal(limpiar(error, url));
    fallos++;
  } finally {
    await sql.end({ timeout: 2 });
  }
}

await probarBase(
  "2. DATABASE_URL (app, pooler transacción)",
  process.env.DATABASE_URL,
  async (sql) => {
    const [m] = await sql`SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS existe`;
    if (!m.existe) return info("migraciones: ninguna aplicada todavía (T-08: npm run db:migrate)");
    const [c] = await sql`SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations`;
    ok(`migraciones aplicadas: ${c.n}`);
  },
);

await probarBase(
  "3. DIRECT_URL (migraciones, session pooler)",
  process.env.DIRECT_URL,
  async (sql) => {
    const [v] = await sql`SELECT to_regclass('vault.secrets') IS NOT NULL AS existe`;
    if (!v.existe) {
      mal("vault.secrets no existe: activa Vault en Database → Extensions (supabase_vault)");
      fallos++;
      return;
    }
    const [p] = await sql`SELECT has_table_privilege('vault.secrets', 'DELETE') AS puede`;
    if (p.puede) ok("el rol puede borrar en vault.secrets (el trigger de 0001 funcionará)");
    else {
      mal("el rol NO puede borrar en vault.secrets: el trigger de 0001 fallaría");
      fallos++;
    }
  },
);

console.log("\n4. API de Supabase (publishable key)");
const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (base && key) {
  try {
    const res = await fetch(`${base}/auth/v1/settings`, {
      headers: { apikey: key },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      mal(`Auth respondió HTTP ${res.status}: revisa la URL y la publishable key`);
      fallos++;
    } else {
      const ajustes = await res.json();
      ok("URL y publishable key válidas");
      // Login con email y contraseña, cuentas solo por invitación (ver DECISIONES).
      const revisar = (correcto, bien, malTexto) => {
        if (correcto) ok(bien);
        else {
          mal(malTexto);
          fallos++;
        }
      };
      revisar(
        ajustes.external?.email,
        "proveedor Email activo (login con contraseña)",
        "el proveedor Email está desactivado: actívalo (Authentication → Sign In / Providers → Email)",
      );
      revisar(
        ajustes.disable_signup,
        "registro público desactivado (solo por invitación)",
        'el registro público está abierto: desactiva "Allow new users to sign up" (Authentication → Sign In / Providers)',
      );
      const oauth = Object.entries(ajustes.external ?? {})
        .filter(([proveedor, activo]) => activo && !["email", "phone"].includes(proveedor))
        .map(([proveedor]) => proveedor);
      revisar(
        oauth.length === 0,
        "sin proveedores OAuth activos",
        `hay proveedores OAuth activos (${oauth.join(", ")}): el DAL los rechaza, desactívalos`,
      );
      revisar(
        !ajustes.mailer_autoconfirm,
        "confirmación de email activa",
        'la confirmación de email está desactivada: activa "Confirm email" (Authentication → Sign In / Providers → Email)',
      );
    }
  } catch (error) {
    mal(`no se pudo contactar ${new URL(base).hostname}: ${error.message}`);
    fallos++;
  }
} else {
  mal("faltan NEXT_PUBLIC_SUPABASE_URL o la publishable key");
}

console.log(fallos === 0 ? "\n✔ Todo en orden.\n" : `\n✘ ${fallos} problema(s).\n`);
process.exit(fallos === 0 ? 0 : 1);
