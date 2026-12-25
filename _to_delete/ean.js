// Códigos EAN-13: validación y generación de códigos internos (prefijo 200, reservado por GS1 para uso en tienda)
const digitoControl = (d12) => {
  let s = 0;
  for (let i = 0; i < 12; i++) s += Number(d12[i]) * (i % 2 ? 3 : 1);
  return (10 - (s % 10)) % 10;
};
const esEan13 = (c) => /^\d{13}$/.test(String(c || '')) && digitoControl(String(c).slice(0, 12)) === Number(String(c)[12]);
/** Código interno único por producto: 200 + id (9 dígitos) + dígito de control */
const eanInterno = (id) => { const b = '200' + String(id).padStart(9, '0'); return b + digitoControl(b); };
module.exports = { digitoControl, esEan13, eanInterno };
