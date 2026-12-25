// Devoluciones de clientes: reingreso al stock (o merma), reembolso y ajuste de caja / cuenta por cobrar
const router = require('express').Router();
const { pool } = require('../db');
const { HttpError, r2, tx, movCaja } = require('../helpers');

const MOTIVOS = ['Producto dañado', 'Producto vencido', 'Error en el pedido', 'Cliente no conforme', 'Cobro duplicado'];
const METODOS = ['efectivo', 'tarjeta', 'yape_plin', 'transferencia'];

router.get('/', async (_, res, next) => {
  try {
    const [rows] = await pool.query(`SELECT x.id, x.numero, x.motivo, x.total, x.metodo, x.fecha, v.numero venta, c.nombre cliente,
      (SELECT COUNT(*) FROM devolucion_detalle d WHERE d.devolucion_id=x.id) items, (SELECT COALESCE(SUM(d.merma),0) FROM devolucion_detalle d WHERE d.devolucion_id=x.id) mermas
      FROM devoluciones x JOIN ventas v ON v.id=x.venta_id LEFT JOIN clientes c ON c.id=x.cliente_id ORDER BY x.fecha DESC, x.id DESC LIMIT 300`);
    res.json(rows);
  } catch (e) { next(e); }
});

// Productos de una venta con la cantidad aún disponible para devolver
router.get('/venta/:id', async (req, res, next) => {
  try {
    const [[v]] = await pool.query(`SELECT v.id, v.numero, v.total, v.estado, v.condicion, v.fecha, c.nombre cliente FROM ventas v LEFT JOIN clientes c ON c.id=v.cliente_id WHERE v.id=?`, [req.params.id]);
    if (!v) return res.status(404).json({ error: 'Venta no encontrada' });
    const [items] = await pool.query(`SELECT d.producto_id, p.nombre, p.unidad, SUM(d.cantidad) vendido, MAX(d.precio) precio,
      (SELECT COALESCE(SUM(dd.cantidad),0) FROM devolucion_detalle dd JOIN devoluciones x ON x.id=dd.devolucion_id WHERE x.venta_id=d.venta_id AND dd.producto_id=d.producto_id) devuelto
      FROM venta_detalle d JOIN productos p ON p.id=d.producto_id WHERE d.venta_id=? GROUP BY d.producto_id, p.nombre, p.unidad, d.venta_id`, [v.id]);
    const bruto = items.reduce((a, i) => a + Number(i.vendido) * Number(i.precio), 0) || 1;
    res.json({ ...v, factor: Number(v.total) / bruto, items: items.map(i => ({ ...i, disponible: Math.max(Number(i.vendido) - Number(i.devuelto), 0) })) });
  } catch (e) { next(e); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const [[x]] = await pool.query(`SELECT x.*, v.numero venta, c.nombre cliente, u.nombre usuario FROM devoluciones x JOIN ventas v ON v.id=x.venta_id
      LEFT JOIN clientes c ON c.id=x.cliente_id LEFT JOIN usuarios u ON u.id=x.usuario_id WHERE x.id=?`, [req.params.id]);
    if (!x) return res.status(404).json({ error: 'Devolución no encontrada' });
    const [items] = await pool.query('SELECT d.cantidad, d.precio, d.merma, p.nombre, p.unidad FROM devolucion_detalle d JOIN productos p ON p.id=d.producto_id WHERE d.devolucion_id=? ORDER BY d.id', [x.id]);
    res.json({ ...x, items });
  } catch (e) { next(e); }
});

router.post('/', (req, res, next) => tx(res, next, async (conn) => {
  const b = req.body || {};
  const items = (Array.isArray(b.items) ? b.items : []).filter(i => Number(i.cantidad) > 0);
  if (!items.length) throw new HttpError(400, 'Indique qué productos se devuelven');
  const [[v]] = await conn.query('SELECT * FROM ventas WHERE id=? FOR UPDATE', [b.venta_id]);
  if (!v) throw new HttpError(404, 'Venta no encontrada');
  if (v.estado === 'anulada') throw new HttpError(400, 'La venta está anulada');

  const [det] = await conn.query('SELECT producto_id, SUM(cantidad) cant, SUM(cantidad*precio) monto, SUM(cantidad*costo) costo FROM venta_detalle WHERE venta_id=? GROUP BY producto_id', [v.id]);
  const bruto = det.reduce((a, d) => a + Number(d.monto), 0) || 1;
  const ratio = Number(v.total) / bruto; // reparte el descuento y el impuesto proporcionalmente
  const mp = Object.fromEntries(det.map(d => [d.producto_id, d]));
  const [ya] = await conn.query('SELECT dd.producto_id, SUM(dd.cantidad) cant FROM devolucion_detalle dd JOIN devoluciones x ON x.id=dd.devolucion_id WHERE x.venta_id=? GROUP BY dd.producto_id', [v.id]);
  const devuelto = Object.fromEntries(ya.map(d => [d.producto_id, Number(d.cant)]));

  let total = 0; const lineas = [];
  for (const i of items) {
    const d = mp[Number(i.producto_id)];
    if (!d) throw new HttpError(400, 'Un producto no pertenece a esta venta');
    const q = Number(i.cantidad), disp = Number(d.cant) - (devuelto[d.producto_id] || 0);
    if (q > disp + 1e-9) throw new HttpError(400, `Solo puede devolver hasta ${disp} del producto (ya devuelto o no vendido)`);
    const precio = r2((Number(d.monto) / Number(d.cant)) * ratio), costo = Number(d.costo) / Number(d.cant);
    total += q * precio; lineas.push({ producto_id: d.producto_id, q, precio, costo, merma: i.merma ? 1 : 0 });
  }
  total = r2(total);

  // Venta al crédito: el valor se descuenta de la cuenta por cobrar en lugar de reembolsar dinero
  let metodo = METODOS.includes(b.metodo) ? b.metodo : 'efectivo';
  if (v.condicion === 'credito') {
    metodo = 'cuenta';
    const [[cta]] = await conn.query('SELECT id, saldo FROM cuentas_cobrar WHERE venta_id=? FOR UPDATE', [v.id]);
    if (cta) {
      const nuevo = Math.max(r2(Number(cta.saldo) - total), 0);
      await conn.query("UPDATE cuentas_cobrar SET saldo=?, estado=? WHERE id=?", [nuevo, nuevo <= 0 ? 'pagada' : 'parcial', cta.id]);
    }
  }
  const [[{ nx }]] = await conn.query('SELECT COALESCE(MAX(id),0)+1 nx FROM devoluciones');
  const numero = 'D-' + String(nx).padStart(5, '0');
  const motivo = String(b.motivo || 'Cliente no conforme').slice(0, 80);
  const [r] = await conn.query('INSERT INTO devoluciones (numero,venta_id,cliente_id,usuario_id,motivo,nota,total,metodo) VALUES (?,?,?,?,?,?,?,?)',
    [numero, v.id, v.cliente_id, req.user.id, motivo, b.nota || null, total, metodo]);
  for (const l of lineas) {
    await conn.query('INSERT INTO devolucion_detalle (devolucion_id,producto_id,cantidad,precio,costo,merma) VALUES (?,?,?,?,?,?)', [r.insertId, l.producto_id, l.q, l.precio, l.costo, l.merma]);
    if (!l.merma) {
      await conn.query('UPDATE productos SET stock=stock+? WHERE id=?', [l.q, l.producto_id]);
      await conn.query('INSERT INTO movimientos_stock (producto_id,tipo,cantidad,motivo,usuario_id) VALUES (?,?,?,?,?)', [l.producto_id, 'entrada', l.q, `Devolución ${numero}`, req.user.id]);
    }
  }
  await movCaja(conn, metodo, 'egreso', `Devolución ${numero} (venta ${v.numero})`, total);
  return { id: r.insertId, numero, total };
}));

module.exports = router;
module.exports.MOTIVOS = MOTIVOS;
