// Reposición sugerida: qué pedir y a quién, según stock, mínimos y ritmo de ventas
const router = require('express').Router();
const { pool } = require('../db');

router.get('/', async (req, res, next) => {
  try {
    const dias = Math.min(Math.max(parseInt(req.query.dias) || 30, 7), 90);        // período para medir las ventas
    const cobertura = Math.min(Math.max(parseInt(req.query.cobertura) || 15, 3), 60); // días de venta que se quiere cubrir
    const [rows] = await pool.query(`SELECT p.id, p.nombre, p.unidad, p.pesable, p.stock, p.stock_minimo, p.precio_compra costo, p.proveedor_id,
        COALESCE(pr.nombre,'Sin proveedor') proveedor, pr.telefono, COALESCE(v.vendido,0) vendido
      FROM productos p LEFT JOIN proveedores pr ON pr.id=p.proveedor_id
      LEFT JOIN (SELECT d.producto_id, SUM(d.cantidad) vendido FROM venta_detalle d JOIN ventas x ON x.id=d.venta_id
        WHERE x.estado<>'anulada' AND x.fecha>=DATE_SUB(CURDATE(),INTERVAL ? DAY) GROUP BY d.producto_id) v ON v.producto_id=p.id
      WHERE p.activo=1`, [dias]);
    const out = [];
    for (const r of rows) {
      const stock = Number(r.stock), min = Number(r.stock_minimo), prom = Number(r.vendido) / dias;
      const diasStock = prom > 0 ? stock / prom : null;
      const urgente = stock <= 0 || stock <= min;
      if (!urgente && !(diasStock !== null && diasStock < 7)) continue;
      let sug = prom * cobertura + min - stock;
      sug = r.pesable ? Math.ceil(Math.max(sug, 0) * 10) / 10 : Math.ceil(Math.max(sug, 0));
      if (sug <= 0) sug = r.pesable ? 1 : Math.max(Math.ceil(min), 1);
      out.push({ id: r.id, nombre: r.nombre, unidad: r.unidad, pesable: r.pesable, stock, stock_minimo: min, costo: Number(r.costo), proveedor_id: r.proveedor_id,
        proveedor: r.proveedor, telefono: r.telefono, promedio_diario: Math.round(prom * 100) / 100, dias_stock: diasStock === null ? null : Math.round(diasStock * 10) / 10,
        estado: stock <= 0 ? 'agotado' : urgente ? 'bajo' : 'proximo', sugerido: sug, subtotal: Math.round(sug * Number(r.costo) * 100) / 100 });
    }
    const orden = { agotado: 0, bajo: 1, proximo: 2 };
    out.sort((a, b) => a.proveedor.localeCompare(b.proveedor) || orden[a.estado] - orden[b.estado] || a.nombre.localeCompare(b.nombre));
    res.json({ dias, cobertura, items: out });
  } catch (e) { next(e); }
});
module.exports = router;
