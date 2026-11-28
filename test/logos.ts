/** Cabeceras mínimas con firma y dimensiones correctas (no son imágenes decodificables). */
const u32be = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u16be = (n: number) => [(n >>> 8) & 255, n & 255];
const u16le = (n: number) => [n & 255, (n >>> 8) & 255];
const u24le = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255];
const ascii = (t: string) => [...t].map((c) => c.charCodeAt(0));
const RIFF = (cuerpo: number[]) => [
  ...ascii("RIFF"),
  ...[cuerpo.length + 4, 0, 0, 0],
  ...ascii("WEBP"),
  ...cuerpo,
];

export const pngDe = (ancho: number, alto: number) =>
  Uint8Array.from([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...u32be(13),
    ...ascii("IHDR"),
    ...u32be(ancho),
    ...u32be(alto),
    8,
    6,
    0,
    0,
    0,
  ]);

/** JPEG con un segmento APP0 antes del SOF para comprobar que se recorren los segmentos. */
export const jpegDe = (ancho: number, alto: number, sof = 0xc0) =>
  Uint8Array.from([
    0xff,
    0xd8,
    0xff,
    0xe0,
    0,
    16,
    ...ascii("JFIF"),
    0,
    1,
    1,
    0,
    0,
    1,
    0,
    1,
    0,
    0,
    0xff,
    sof,
    0,
    17,
    8,
    ...u16be(alto),
    ...u16be(ancho),
    3,
    1,
    0x22,
    0,
    2,
    0x11,
    1,
    3,
    0x11,
    1,
  ]);

export const webpVp8 = (ancho: number, alto: number) =>
  Uint8Array.from(
    RIFF([
      ...ascii("VP8 "),
      10,
      0,
      0,
      0,
      0,
      0,
      0,
      0x9d,
      0x01,
      0x2a,
      ...u16le(ancho),
      ...u16le(alto),
    ]),
  );

export const webpVp8l = (ancho: number, alto: number) => {
  const bits = ((ancho - 1) & 0x3fff) | (((alto - 1) & 0x3fff) << 14);
  return Uint8Array.from(
    RIFF([
      ...ascii("VP8L"),
      5,
      0,
      0,
      0,
      0x2f,
      bits & 255,
      (bits >>> 8) & 255,
      (bits >>> 16) & 255,
      (bits >>> 24) & 255,
    ]),
  );
};

export const webpVp8x = (ancho: number, alto: number) =>
  Uint8Array.from(
    RIFF([...ascii("VP8X"), 10, 0, 0, 0, 0, 0, 0, 0, ...u24le(ancho - 1), ...u24le(alto - 1)]),
  );

export const PNG = pngDe(64, 64);
export const JPEG = jpegDe(64, 64);
export const WEBP = webpVp8x(64, 64);
export const SVG = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>',
);
export const GIF = new TextEncoder().encode("GIF89a\u0001\u0000\u0001\u0000");
