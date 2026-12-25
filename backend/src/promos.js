// Cálculo de promociones: se aplica UNA sola promoción por venta, la que más descuento da (no se acumulan).
const { r2 } = require('./helpers');

/** items: [{producto_id, cantidad, precio}]  ·  cupon: código opcional  ->  { descuento, aplicada, cuponInvalido } */
async function calcularPromo(conn, items, cupon) {
  const ids = [...new Set(items.map(i => Number(i.producto_id)))];
  if (!ids.length) return { descuento: 0, aplicada: null, cuponInvalido: null };
  const [prods] = await conn.query('SELECT id, categoria_id, marca_id FROM productos WHERE id IN (?)', [ids]);
  const mp = Object.fromEntries(prods.map(p => [p.id, p]));
  const [promos] = await conn.query(`SELECT * FROM promociones WHERE activo=1 AND (desde IS NULL OR desde<=CURDATE()) AND (hasta IS NULL OR hasta>=CURDATE())`);
  const code = String(cupon || '').trim().toUpperCase();
  const cuponInvalido = code && !promos.some(p => p.cupon && p.cupon.toUpperCase() === code) ? 'Cupón no válido o vencido' : null;

  let mejor = null;
  for (const pr of promos) {
    if (pr.cupon && pr.cupon.toUpperCase() !== code) continue; // las promociones con cupón solo aplican con su código
    const lineas = items
      .filter(i => { const p = mp[Number(i.producto_id)]; return p && (!pr.categoria_id || p.categoria_id === pr.categoria_id) && (!pr.marca_id || p.marca_id === pr.marca_id); })
      .map(i => ({ q: Number(i.cantidad), pr: Number(i.precio) })).filter(l => l.q > 0 && l.pr >= 0);
    const sub = lineas.reduce((a, l) => a + l.q * l.pr, 0);
    if (!lineas.length || sub <= 0 || sub < Number(pr.min_compra)) continue;
    let d = 0;
    if (pr.tipo === 'porcentaje') d = sub * Number(pr.valor) / 100;
    else if (pr.tipo === 'monto') d = Math.min(Number(pr.valor), sub);
    else { // 2x1 y 3x2: en cada grupo de N unidades se regala la más barata
      const n = pr.tipo === '2x1' ? 2 : 3, unidades = [];
      lineas.forEach(l => { for (let k = 0; k < Math.floor(l.q); k++) unidades.push(l.pr); });
      unidades.sort((a, b) => b - a);
      for (let g = 0; g + n <= unidades.length; g += n) d += unidades[g + n - 1];
    }
    d = r2(d);
    if (d > 0 && (!mejor || d > mejor.descuento)) mejor = { id: pr.id, nombre: pr.nombre, descuento: d };
  }
  return { descuento: mejor ? mejor.descuento : 0, aplicada: mejor, cuponInvalido };
}
module.exports = { calcularPromo };
