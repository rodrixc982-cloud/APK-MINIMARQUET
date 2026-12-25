// Compras a proveedores: ingreso de mercadería al stock
const router = require('express').Router();
const { pool, NOMBRE } = require('../db');
class HttpError extends Error { constructor(s, m) { super(m); this.status = s; } }
const fail = (res, e, next) => (e instanceof HttpError ? res.status(e.status).json({ error: e.message }) : next(e));

router.get('/', async (_, res, next) => {
  try {
    const [rows] = await pool.query(`SELECT c.id, c.documento, c.total, c.estado, c.fecha, p.nombre proveedor,
      (SELECT COUNT(*) FROM compra_detalle d WHERE d.compra_id=c.id) items FROM compras c LEFT JOIN proveedores p ON p.id=c.proveedor_id ORDER BY c.fecha DESC, c.id DESC LIMIT 300`);
    res.json(rows);
  } catch (e) { next(e); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const [[c]] = await pool.query('SELECT c.*, p.nombre proveedor FROM compras c LEFT JOIN proveedores p ON p.id=c.proveedor_id WHERE c.id=?', [req.params.id]);
    if (!c) return res.status(404).json({ error: 'Compra no encontrada' });
    const [items] = await pool.query(`SELECT d.cantidad, d.costo, d.lote, d.fecha_vencimiento, ${NOMBRE()} nombre, p.unidad FROM compra_detalle d JOIN productos p ON p.id=d.producto_id WHERE d.compra_id=? ORDER BY d.id`, [c.id]);
    res.json({ ...c, items });
  } catch (e) { next(e); }
});

router.post('/', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const b = req.body || {}, items = Array.isArray(b.items) ? b.items : [];
    if (!items.length) throw new HttpError(400, 'Agregue al menos un producto');
    let total = 0;
    for (const i of items) {
      if (!(Number(i.cantidad) > 0) || !(Number(i.costo) >= 0)) throw new HttpError(400, 'Revise cantidades y costos');
      total += Number(i.cantidad) * Number(i.costo);
    }
    await conn.beginTransaction();
    const [c] = await conn.query('INSERT INTO compras (proveedor_id,documento,total,estado) VALUES (?,?,?,?)', [b.proveedor_id || null, b.documento || null, Math.round(total * 100) / 100, 'recibida']);
    for (const i of items) {
      const venc = /^\d{4}-\d{2}-\d{2}$/.test(i.fecha_vencimiento || '') ? i.fecha_vencimiento : null;
      const lote = i.lote ? String(i.lote).slice(0, 30) : null;
      await conn.query('INSERT INTO compra_detalle (compra_id,producto_id,cantidad,costo,lote,fecha_vencimiento) VALUES (?,?,?,?,?,?)', [c.insertId, i.producto_id, i.cantidad, i.costo, lote, venc]);
      // Se conserva el vencimiento más próximo con stock (el que se debe vender primero); si no había stock, rige el del lote nuevo
      const [[pr]] = await conn.query('SELECT stock, fecha_vencimiento FROM productos WHERE id=? FOR UPDATE', [i.producto_id]);
      const usaNuevo = venc && (Number(pr.stock) <= 0 || !pr.fecha_vencimiento || venc < String(pr.fecha_vencimiento).slice(0, 10));
      await conn.query(`UPDATE productos SET stock=stock+?, precio_compra=?${usaNuevo ? ', fecha_vencimiento=?, lote=?' : ''} WHERE id=?`,
        usaNuevo ? [i.cantidad, i.costo, venc, lote, i.producto_id] : [i.cantidad, i.costo, i.producto_id]);
      await conn.query('INSERT INTO movimientos_stock (producto_id,tipo,cantidad,motivo,usuario_id) VALUES (?,?,?,?,?)', [i.producto_id, 'entrada', i.cantidad, `Compra #${c.insertId}${b.documento ? ' · ' + b.documento : ''}`, req.user.id]);
    }
    await conn.commit();
    res.json({ id: c.insertId, total });
  } catch (e) { await conn.rollback().catch(() => {}); fail(res, e, next); } finally { conn.release(); }
});

router.post('/:id/anular', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[c]] = await conn.query('SELECT * FROM compras WHERE id=? FOR UPDATE', [req.params.id]);
    if (!c) throw new HttpError(404, 'Compra no encontrada');
    if (c.estado === 'anulada') throw new HttpError(400, 'La compra ya está anulada');
    const [items] = await conn.query('SELECT d.producto_id, d.cantidad, p.stock, p.nombre FROM compra_detalle d JOIN productos p ON p.id=d.producto_id WHERE d.compra_id=?', [c.id]);
    for (const i of items) if (Number(i.stock) < Number(i.cantidad)) throw new HttpError(400, `No se puede anular: ya se vendió parte de ${i.nombre}`);
    for (const i of items) {
      await conn.query('UPDATE productos SET stock=stock-? WHERE id=?', [i.cantidad, i.producto_id]);
      await conn.query('INSERT INTO movimientos_stock (producto_id,tipo,cantidad,motivo,usuario_id) VALUES (?,?,?,?,?)', [i.producto_id, 'salida', i.cantidad, `Anulación compra #${c.id}`, req.user.id]);
    }
    await conn.query("UPDATE compras SET estado='anulada' WHERE id=?", [c.id]);
    await conn.commit();
    res.json({ ok: true });
  } catch (e) { await conn.rollback().catch(() => {}); fail(res, e, next); } finally { conn.release(); }
});
module.exports = router;
