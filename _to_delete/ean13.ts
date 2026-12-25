// Código de barras EAN-13: validación y dibujo (barras) para pantalla e impresión
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
const PARIDAD = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

export const digitoControl = (d12: string) => {
  let s = 0;
  for (let i = 0; i < 12; i++) s += Number(d12[i]) * (i % 2 ? 3 : 1);
  return (10 - (s % 10)) % 10;
};
export const esEan13 = (c?: string | null) => /^\d{13}$/.test(c || '') && digitoControl((c as string).slice(0, 12)) === Number((c as string)[12]);

/** 95 módulos (0/1) de un EAN-13 válido, o null si el código no es válido */
export function ean13Bits(code?: string | null): string | null {
  if (!esEan13(code)) return null;
  const c = code as string, par = PARIDAD[Number(c[0])];
  let bits = '101';
  for (let i = 0; i < 6; i++) bits += (par[i] === 'L' ? L : G)[Number(c[i + 1])];
  bits += '01010';
  for (let i = 0; i < 6; i++) bits += R[Number(c[i + 7])];
  return bits + '101';
}

/** Barras agrupadas: [posición, ancho] de cada tramo negro, en módulos */
export function ean13Barras(code?: string | null): [number, number][] | null {
  const bits = ean13Bits(code);
  if (!bits) return null;
  const out: [number, number][] = [];
  for (let i = 0; i < bits.length; ) {
    if (bits[i] === '1') { let j = i; while (j < bits.length && bits[j] === '1') j++; out.push([i, j - i]); i = j; } else i++;
  }
  return out;
}

/** SVG del código (con cifras) para incrustar en HTML de impresión */
export function ean13Svg(code: string, alto = 40): string {
  const barras = ean13Barras(code);
  if (!barras) return '';
  const margen = 9, ancho = 95 + margen * 2, h = alto + 10;
  const rects = barras.map(([x, w]) => `<rect x="${x + margen}" y="0" width="${w}" height="${alto}"/>`).join('');
  const digitos = `<text x="${margen - 2}" y="${h - 1}" font-size="9" text-anchor="end">${code[0]}</text>` +
    `<text x="${margen + 3 + 21}" y="${h - 1}" font-size="9" text-anchor="middle" textLength="39" lengthAdjust="spacingAndGlyphs">${code.slice(1, 7)}</text>` +
    `<text x="${margen + 50 + 21}" y="${h - 1}" font-size="9" text-anchor="middle" textLength="39" lengthAdjust="spacingAndGlyphs">${code.slice(7)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ancho} ${h}" preserveAspectRatio="none" style="width:100%;height:100%" fill="#000" font-family="Arial,sans-serif">${rects}${digitos}</svg>`;
}
