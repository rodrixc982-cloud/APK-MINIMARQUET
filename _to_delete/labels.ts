import { Platform } from 'react-native';
import { ean13Svg } from './ean13';

export interface EtiquetaItem { nombre: string; detalle: string; precio: string; codigo: string; copias: number }
export interface EtiquetaOpts { tamano: 'rollo' | 'a4'; precio: boolean; tienda: string }
export const TAMANOS: Record<EtiquetaOpts['tamano'], { label: string; sub: string }> = {
  rollo: { label: 'Rollo 50 × 30 mm', sub: 'Impresora térmica de etiquetas' },
  a4: { label: 'Hoja A4 · 3 × 8', sub: 'Etiquetas autoadhesivas 63,5 × 33,9 mm' },
};
const esc = (t: string) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

/** Documento HTML listo para imprimir con una etiqueta por copia */
export function etiquetasHtml(items: EtiquetaItem[], o: EtiquetaOpts): string {
  const rollo = o.tamano === 'rollo';
  const una = (i: EtiquetaItem) => `<div class="et"><div class="t">${esc(o.tienda)}</div><div class="n">${esc(i.nombre)}</div>${i.detalle ? `<div class="d">${esc(i.detalle)}</div>` : ''}` +
    `<div class="b">${ean13Svg(i.codigo, 40)}</div>${o.precio ? `<div class="p">${esc(i.precio)}</div>` : ''}</div>`;
  const todas = items.flatMap(i => Array.from({ length: Math.max(1, Math.floor(i.copias)) }, () => una(i))).join('');
  const css = rollo
    ? `@page{size:50mm 30mm;margin:0}body{margin:0}.et{width:50mm;height:30mm;box-sizing:border-box;padding:1.5mm 2mm;page-break-after:always;overflow:hidden}`
    : `@page{size:A4;margin:12.9mm 7.2mm}body{margin:0;display:grid;grid-template-columns:repeat(3,63.5mm);grid-auto-rows:33.9mm;column-gap:2.5mm}.et{box-sizing:border-box;padding:2mm 3mm;overflow:hidden}`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Etiquetas</title><style>${css}
    body{font-family:Arial,Helvetica,sans-serif;color:#000}.t{font-size:6pt;letter-spacing:.5pt;text-transform:uppercase;color:#444;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .n{font-size:8pt;font-weight:700;line-height:1.1;max-height:2.2em;overflow:hidden}.d{font-size:7pt;color:#333}.b{height:${rollo ? '10mm' : '12mm'};margin-top:1mm}.p{font-size:${rollo ? '11pt' : '12pt'};font-weight:700;text-align:right;margin-top:-1mm}
  </style></head><body>${todas}</body></html>`;
}

/** Abre el diálogo de impresión: en la web usa una ventana nueva; en el celular, expo-print */
export async function imprimirHtml(html: string): Promise<void> {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const w = window.open('', '_blank');
    if (!w) throw new Error('El navegador bloqueó la ventana de impresión. Permita las ventanas emergentes.');
    w.document.write(html); w.document.close(); w.focus();
    setTimeout(() => w.print(), 500);
    return;
  }
  const Print = require('expo-print') as typeof import('expo-print');
  await Print.printAsync({ html });
}
