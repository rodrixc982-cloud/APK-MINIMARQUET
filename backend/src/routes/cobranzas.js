// Cuentas por cobrar y abonos
const router = require('express').Router();
const { pool } = require('../db');

router.get('/', async (_, res, next) => {
  try {
    const [rows] = await pool.query(`SELECT q.id, q.venta_id, q.cliente_id, c.nombre cliente, c.telefono, v.numero, q.monto, q.saldo, q.emision, q.vencimiento, q.estado,
      DATEDIFF(CURDATE(), q.vencimiento) dias_vencido FROM cuentas_cobrar q JOIN clientes c ON c.id=q.cliente_id LEFT JOIN ventas v ON v.id=q.venta_id
      WHERE q.saldo>0 ORDER BY q.vencimiento ASC, q.id`);
    res.json(rows);
  } catch (e) { next(e); }
});

router.get('/:id/cobros', async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT c.id, c.monto, c.metodo, c.fecha, u.nombre usuario FROM cobros c LEFT JOIN usuarios u ON u.id=c.usuario_id WHERE c.cuenta_id=? ORDER BY c.id DESC', [req.params.id]);
    res.json(rows);
  } catch (e) { next(e); }
});

router.post('/:id/abono', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const monto = Math.round(Number(req.body?.monto) * 100) / 100;
    const metodo = ['efectivo', 'tarjeta', 'yape_plin', 'transferencia'].includes(req.body?.metodo) ? req.body.metodo : 'efectivo';
    if (!(monto > 0)) return res.status(400).json({ error: 'Ingrese un monto válido' });
    await conn.beginTransaction();
    const [[q]] = await conn.query('SELECT * FROM cuentas_cobrar WHERE id=? FOR UPDATE', [req.params.id]);
    if (!q || Number(q.saldo) <= 0) { await conn.rollback(); return res.status(400).json({ error: 'La cuenta no tiene saldo pendiente' }); }
    if (monto > Number(q.saldo) + 0.005) { await conn.rollback(); return res.status(400).json({ error: `El abono excede el saldo (${Number(q.saldo).toFixed(2)})` }); }
    const saldo = Math.max(Math.round((Number(q.saldo) - monto) * 100) / 100, 0);
    await conn.query('INSERT INTO cobros (cuenta_id,monto,metodo,usuario_id) VALUES (?,?,?,?)', [q.id, monto, metodo, req.user.id]);
    await conn.query('UPDATE cuentas_cobrar SET saldo=?, estado=? WHERE id=?', [saldo, saldo <= 0 ? 'pagada' : 'parcial', q.id]);
    if (saldo <= 0 && q.venta_id) await conn.query("UPDATE ventas SET estado='pagada' WHERE id=?", [q.venta_id]);
    await conn.commit();
    res.json({ ok: true, saldo });
  } catch (e) { await conn.rollback().catch(() => {}); next(e); } finally { conn.release(); }
});
module.exports = router;
