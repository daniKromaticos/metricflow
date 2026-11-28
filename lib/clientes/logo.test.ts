import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import {
  GIF,
  JPEG,
  jpegDe,
  PNG,
  pngDe,
  SVG,
  WEBP,
  webpVp8,
  webpVp8l,
  webpVp8x,
} from "@/test/logos";

vi.mock("@/lib/dal", () => ({ requireAgencia: vi.fn() }));
vi.mock("@/db", () => ({ db: () => ({}) }));

import {
  borrarLogo,
  buscarClienteActivoPorSlug,
  ErrorLogo,
  guardarLogo,
  leerDimensiones,
  leerLogo,
  validarLogo,
} from "./logo";
import { LOGO_MAX_BYTES } from "./logo-limites";

const pg = new PGlite();
const baseDeDatos = drizzle(pg, { schema });

beforeAll(async () => {
  await pg.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE SCHEMA vault;
    CREATE TABLE vault.secrets (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), secret text NOT NULL);
  `);
  await migrate(baseDeDatos, { migrationsFolder: join(__dirname, "../../db/migrations") });
});
afterAll(async () => {
  await pg.close();
});

let contador = 0;
async function nuevoCliente(archivado = false) {
  const slug = `logo-${++contador}`;
  const [c] = await baseDeDatos
    .insert(schema.clients)
    .values({ name: `Cliente ${contador}`, slug, archivedAt: archivado ? new Date() : null })
    .returning();
  return { id: c!.id, slug };
}

describe("límites", () => {
  it("coinciden con los de la base de datos", () => {
    expect(LOGO_MAX_BYTES).toBe(schema.LOGO_MAX_BYTES);
  });
});

describe("validarLogo", () => {
  it("acepta PNG, JPEG y WebP y devuelve el tipo real", () => {
    expect(validarLogo(PNG, "image/png")).toBe("image/png");
    expect(validarLogo(JPEG, "image/jpeg")).toBe("image/jpeg");
    expect(validarLogo(WEBP, "image/webp")).toBe("image/webp");
  });

  it("tolera un tipo declarado vacío (decide el contenido)", () => {
    expect(validarLogo(PNG, "")).toBe("image/png");
  });

  it("rechaza SVG, GIF y texto aunque declaren un tipo válido", () => {
    for (const bytes of [SVG, GIF, new TextEncoder().encode("hola")]) {
      expect(() => validarLogo(bytes, "image/png")).toThrow(ErrorLogo);
    }
    expect(() => validarLogo(SVG, "image/svg+xml")).toThrow(/PNG, JPEG o WebP/);
  });

  it("rechaza un RIFF que no es WebP (por ejemplo WAV)", () => {
    const wav = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]);
    expect(() => validarLogo(wav, "image/webp")).toThrow(ErrorLogo);
  });

  it("rechaza vacío y demasiado grande", () => {
    expect(() => validarLogo(new Uint8Array(0), "image/png")).toThrow(/vacío/);
    const grande = new Uint8Array(LOGO_MAX_BYTES + 1);
    grande.set(PNG);
    expect(() => validarLogo(grande, "image/png")).toThrow(/pesa demasiado/);
    const justo = new Uint8Array(LOGO_MAX_BYTES);
    justo.set(PNG);
    expect(validarLogo(justo, "image/png")).toBe("image/png");
  });

  it("rechaza si el tipo declarado miente", () => {
    expect(() => validarLogo(PNG, "image/jpeg")).toThrow(/no coincide/);
    expect(() => validarLogo(JPEG, "image/svg+xml")).toThrow(/no coincide/);
  });
});

describe("dimensiones", () => {
  const formatos = [
    ["PNG", "image/png", (a: number, h: number) => pngDe(a, h), 20],
    ["JPEG", "image/jpeg", (a: number, h: number) => jpegDe(a, h), 24],
    ["JPEG progresivo (SOF2)", "image/jpeg", (a: number, h: number) => jpegDe(a, h, 0xc2), 24],
    ["WebP VP8", "image/webp", (a: number, h: number) => webpVp8(a, h), 28],
    ["WebP VP8L", "image/webp", (a: number, h: number) => webpVp8l(a, h), 24],
    ["WebP VP8X", "image/webp", (a: number, h: number) => webpVp8x(a, h), 28],
  ] as const;

  for (const [nombre, mime, crear, corte] of formatos) {
    it(`${nombre}: lee las dimensiones y acepta hasta 2048`, () => {
      expect(leerDimensiones(crear(300, 120), mime)).toEqual({ ancho: 300, alto: 120 });
      expect(validarLogo(crear(2048, 2048), mime)).toBe(mime);
    });

    it(`${nombre}: rechaza más de 2048 px de ancho o de alto`, () => {
      expect(() => validarLogo(crear(2049, 10), mime)).toThrow(
        "El logo no puede superar 2048 × 2048 píxeles.",
      );
      expect(() => validarLogo(crear(10, 4000), mime)).toThrow(/2048/);
    });

    it(`${nombre}: rechaza una cabecera truncada`, () => {
      const entera = crear(100, 100);
      const truncada = entera.subarray(0, corte); // corta dentro del campo de dimensiones
      expect(() => validarLogo(truncada, mime)).toThrow(/dañado o incompleto/);
    });
  }

  it("rechaza si falta la cabecera de dimensiones", () => {
    expect(() => validarLogo(Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]), "image/jpeg")).toThrow(
      /dañado o incompleto/,
    );
    const firmaSola = pngDe(10, 10).subarray(0, 10);
    expect(() => validarLogo(firmaSola, "image/png")).toThrow(/dañado o incompleto/);
  });
});

describe("guardar, leer y borrar", () => {
  it("guarda, lee y reemplaza (upsert) actualizando updated_at", async () => {
    const { id } = await nuevoCliente();
    expect(await leerLogo({ clientId: id, baseDeDatos })).toBeNull();

    await guardarLogo({ clientId: id, bytes: PNG, mime: "image/png", baseDeDatos });
    const primero = await leerLogo({ clientId: id, baseDeDatos });
    expect(primero?.mime).toBe("image/png");
    expect(Array.from(primero!.data)).toEqual(Array.from(PNG));

    await new Promise((r) => setTimeout(r, 15));
    await guardarLogo({ clientId: id, bytes: JPEG, mime: "image/jpeg", baseDeDatos });
    const segundo = await leerLogo({ clientId: id, baseDeDatos });
    expect(segundo?.mime).toBe("image/jpeg");
    expect(Array.from(segundo!.data)).toEqual(Array.from(JPEG));
    expect(segundo!.updatedAt.getTime()).toBeGreaterThan(primero!.updatedAt.getTime());
    const filas = await baseDeDatos.select().from(schema.clientLogos);
    expect(filas.filter((f) => f.clientId === id)).toHaveLength(1);
  });

  it("guardarLogo no guarda un archivo inválido", async () => {
    const { id } = await nuevoCliente();
    await expect(
      guardarLogo({ clientId: id, bytes: SVG, mime: "image/png", baseDeDatos }),
    ).rejects.toThrow(ErrorLogo);
    expect(await leerLogo({ clientId: id, baseDeDatos })).toBeNull();
  });

  it("borra el logo y no falla si no había", async () => {
    const { id } = await nuevoCliente();
    await guardarLogo({ clientId: id, bytes: WEBP, mime: "image/webp", baseDeDatos });
    await borrarLogo({ clientId: id, baseDeDatos });
    expect(await leerLogo({ clientId: id, baseDeDatos })).toBeNull();
    await expect(borrarLogo({ clientId: id, baseDeDatos })).resolves.toBeUndefined();
  });

  it("buscarClienteActivoPorSlug ignora inexistentes y archivados", async () => {
    const activo = await nuevoCliente();
    const archivado = await nuevoCliente(true);
    expect((await buscarClienteActivoPorSlug(activo.slug, baseDeDatos))?.id).toBe(activo.id);
    expect(await buscarClienteActivoPorSlug(archivado.slug, baseDeDatos)).toBeNull();
    expect(await buscarClienteActivoPorSlug("no-existe", baseDeDatos)).toBeNull();
  });
});
