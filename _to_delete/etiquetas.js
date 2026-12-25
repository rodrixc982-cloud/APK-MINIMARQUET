// Códigos de barras de las prendas: asigna códigos EAN-13 internos a las que no tienen uno válido
const router = require('express').Router();
const { pool } = require('../db');
const { esEan13, eanInterno } = require('../ean');

router.post('/asignar', async (req, res, next) => {
  try {
    if (!['Administrador', 'Almacenero'].includes(req.user.rol)) return res.status(403).json({ error: 'Solo administrador o almacenero pueden asignar códigos' });
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Boolean) : null;
    const [rows] = await pool.query(`SELECT id, codigo_barras FROM productos WHERE activo=1${ids ? ' AND id IN (?)' : ''}`, ids ? [ids] : []);
    let asignados = 0;
    for (const p of rows) {
      if (esEan13(p.codigo_barras)) continue;
      await pool.query('UPDATE productos SET codigo_barras=? WHERE id=?', [eanInterno(p.id), p.id]);
      asignados++;
    }
    res.json({ ok: true, asignados, yaValidos: rows.length - asignados });
  } catch (e) { next(e); }
});
module.exports = router;
