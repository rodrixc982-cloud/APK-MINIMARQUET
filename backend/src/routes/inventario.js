// Kardex y ajustes de inventario
const router = require('express').Router();
const { pool } = require('../db');

router.get('/kardex/:id', async (req, res, next) => {
  try {
    const [rows] = await pool.query(`SELECT m.id, m.tipo, m.cantidad, m.motivo, m.fecha, u.nombre usuario FROM movimientos_stock m
      LEFT JOIN usuarios u ON u.id=m.usuario_id WHERE m.producto_id=? ORDER BY m.id DESC LIMIT 100`, [req.params.id]);
    res.json(rows);
  } catch (e) { next(e); }
});

// tipo: entrada | salida | ajuste (ajuste = fijar el stock contado)
router.post('/ajuste', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const { producto_id, tipo, motivo } = req.body || {};
    const cant = Number(req.body?.cantidad);
    if (!['entrada', 'salida', 'ajuste'].includes(tipo)) return res.status(400).json({ error: 'Tipo de movimiento inválido' });
    if (!(cant >= 0) || (tipo !== 'ajuste' && !(cant > 0))) return res.status(400).json({ error: 'Ingrese una cantidad válida' });
    await conn.beginTransaction();
    const [[p]] = await conn.query('SELECT id, stock FROM productos WHERE id=? FOR UPDATE', [producto_id]);
    if (!p) { await conn.rollback(); return res.status(404).json({ error: 'Producto no encontrado' }); }
    const actual = Number(p.stock);
    const nuevo = tipo === 'entrada' ? actual + cant : tipo === 'salida' ? actual - cant : cant;
    if (nuevo < 0) { await conn.rollback(); return res.status(400).json({ error: `Stock insuficiente (disponible: ${actual})` }); }
    await conn.query('UPDATE productos SET stock=? WHERE id=?', [nuevo, p.id]);
    await conn.query('INSERT INTO movimientos_stock (producto_id,tipo,cantidad,motivo,usuario_id) VALUES (?,?,?,?,?)',
      [p.id, tipo, tipo === 'ajuste' ? nuevo - actual : cant, motivo || (tipo === 'ajuste' ? 'Ajuste de inventario' : 'Movimiento manual'), req.user.id]);
    await conn.commit();
    res.json({ ok: true, stock: nuevo });
  } catch (e) { await conn.rollback().catch(() => {}); next(e); } finally { conn.release(); }
});
module.exports = router;
