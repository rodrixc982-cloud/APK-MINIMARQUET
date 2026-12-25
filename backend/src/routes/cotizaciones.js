// Cotizaciones (presupuestos) con detalle; la conversión a venta se hace desde el punto de venta
const router = require('express').Router();
const { pool, NOMBRE } = require('../db');

router.get('/:id', async (req, res, next) => {
  try {
    const [[q]] = await pool.query('SELECT q.*, c.nombre cliente, c.telefono FROM cotizaciones q LEFT JOIN clientes c ON c.id=q.cliente_id WHERE q.id=?', [req.params.id]);
    if (!q) return res.status(404).json({ error: 'Cotización no encontrada' });
    const [items] = await pool.query(`SELECT d.producto_id, d.cantidad, d.precio, ${NOMBRE()} nombre, p.unidad, p.stock FROM cotizacion_detalle d JOIN productos p ON p.id=d.producto_id WHERE d.cotizacion_id=? ORDER BY d.id`, [q.id]);
    res.json({ ...q, items });
  } catch (e) { next(e); }
});

router.post('/', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const b = req.body || {}, items = Array.isArray(b.items) ? b.items : [];
    if (!items.length) return res.status(400).json({ error: 'Agregue al menos un producto' });
    const total = Math.round(items.reduce((a, i) => a + Number(i.cantidad) * Number(i.precio), 0) * 100) / 100;
    await conn.beginTransaction();
    const [[{ nx }]] = await conn.query('SELECT COALESCE(MAX(id),0)+1 nx FROM cotizaciones');
    const numero = 'COT-' + String(nx).padStart(4, '0');
    const dias = Math.min(Math.max(parseInt(b.dias_validez) || 7, 1), 180);
    const [r] = await conn.query('INSERT INTO cotizaciones (numero,cliente_id,total,validez,estado,nota) VALUES (?,?,?,DATE_ADD(CURDATE(),INTERVAL ? DAY),?,?)', [numero, b.cliente_id || null, total, dias, 'pendiente', b.nota || null]);
    for (const i of items) await conn.query('INSERT INTO cotizacion_detalle (cotizacion_id,producto_id,cantidad,precio) VALUES (?,?,?,?)', [r.insertId, i.producto_id, i.cantidad, i.precio]);
    await conn.commit();
    res.json({ id: r.insertId, numero, total });
  } catch (e) { await conn.rollback().catch(() => {}); next(e); } finally { conn.release(); }
});

router.put('/:id/estado', async (req, res, next) => {
  try {
    if (!['pendiente', 'aprobada', 'rechazada', 'vencida'].includes(req.body?.estado)) return res.status(400).json({ error: 'Estado inválido' });
    await pool.query('UPDATE cotizaciones SET estado=? WHERE id=?', [req.body.estado, req.params.id]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});
module.exports = router;
