// Apertura, movimientos, arqueo y cierre de caja
const router = require('express').Router();
const { pool } = require('../db');

async function resumen(caja) {
  const q = async (sql, p) => (await pool.query(sql, p))[0];
  const ventas = await q(`SELECT metodo_pago m, COALESCE(SUM(total),0) t, COUNT(*) n FROM ventas WHERE estado<>'anulada' AND condicion='contado' AND fecha>=? AND (?<=>NULL OR fecha<=?) GROUP BY metodo_pago`, [caja.apertura, caja.cierre, caja.cierre]);
  const cobros = await q(`SELECT metodo m, COALESCE(SUM(monto),0) t FROM cobros WHERE fecha>=? AND (?<=>NULL OR fecha<=?) GROUP BY metodo`, [caja.apertura, caja.cierre, caja.cierre]);
  const [mov] = await q(`SELECT COALESCE(SUM(CASE WHEN tipo='ingreso' THEN monto END),0) ingresos, COALESCE(SUM(CASE WHEN tipo='egreso' THEN monto END),0) egresos FROM caja_movimientos WHERE caja_id=?`, [caja.id]);
  const porMetodo = { efectivo: 0, tarjeta: 0, yape_plin: 0, transferencia: 0 };
  ventas.forEach(v => { if (porMetodo[v.m] !== undefined) porMetodo[v.m] += Number(v.t); });
  const cobrosMetodo = { efectivo: 0, tarjeta: 0, yape_plin: 0, transferencia: 0 };
  cobros.forEach(v => { if (cobrosMetodo[v.m] !== undefined) cobrosMetodo[v.m] += Number(v.t); });
  const esperado = Number(caja.monto_inicial) + porMetodo.efectivo + cobrosMetodo.efectivo + Number(mov.ingresos) - Number(mov.egresos);
  return {
    porMetodo, cobros: cobrosMetodo, ingresos: Number(mov.ingresos), egresos: Number(mov.egresos),
    nVentas: ventas.reduce((a, v) => a + Number(v.n), 0), esperado: Math.round(esperado * 100) / 100,
    totalVentas: Object.values(porMetodo).reduce((a, b) => a + b, 0), totalCobros: Object.values(cobrosMetodo).reduce((a, b) => a + b, 0),
  };
}

router.get('/actual', async (_, res, next) => {
  try {
    const [[caja]] = await pool.query(`SELECT c.*, u.nombre usuario FROM cajas c LEFT JOIN usuarios u ON u.id=c.usuario_id WHERE c.estado='abierta' ORDER BY c.id DESC LIMIT 1`);
    if (!caja) return res.json({ caja: null });
    const [movs] = await pool.query('SELECT id, tipo, concepto, monto, fecha FROM caja_movimientos WHERE caja_id=? ORDER BY id DESC', [caja.id]);
    res.json({ caja, resumen: await resumen(caja), movimientos: movs });
  } catch (e) { next(e); }
});

router.post('/abrir', async (req, res, next) => {
  try {
    const [[ab]] = await pool.query("SELECT id FROM cajas WHERE estado='abierta' LIMIT 1");
    if (ab) return res.status(400).json({ error: 'Ya hay una caja abierta' });
    const m = Number(req.body?.monto_inicial);
    if (!(m >= 0)) return res.status(400).json({ error: 'Ingrese el monto inicial' });
    const [r] = await pool.query('INSERT INTO cajas (usuario_id,monto_inicial) VALUES (?,?)', [req.user.id, m]);
    res.json({ id: r.insertId });
  } catch (e) { next(e); }
});

router.post('/movimiento', async (req, res, next) => {
  try {
    const { tipo, concepto } = req.body || {}, monto = Number(req.body?.monto);
    const [[caja]] = await pool.query("SELECT id FROM cajas WHERE estado='abierta' LIMIT 1");
    if (!caja) return res.status(400).json({ error: 'No hay una caja abierta' });
    if (!['ingreso', 'egreso'].includes(tipo) || !concepto || !(monto > 0)) return res.status(400).json({ error: 'Complete concepto y monto' });
    await pool.query('INSERT INTO caja_movimientos (caja_id,tipo,concepto,monto) VALUES (?,?,?,?)', [caja.id, tipo, concepto, monto]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.post('/cerrar', async (req, res, next) => {
  try {
    const [[caja]] = await pool.query("SELECT * FROM cajas WHERE estado='abierta' ORDER BY id DESC LIMIT 1");
    if (!caja) return res.status(400).json({ error: 'No hay una caja abierta' });
    const final = Number(req.body?.monto_final);
    if (!(final >= 0)) return res.status(400).json({ error: 'Ingrese el efectivo contado' });
    const r = await resumen({ ...caja, cierre: null });
    const dif = Math.round((final - r.esperado) * 100) / 100;
    await pool.query("UPDATE cajas SET estado='cerrada', cierre=NOW(), monto_final=?, monto_esperado=?, diferencia=?, observacion=? WHERE id=?", [final, r.esperado, dif, req.body?.observacion || null, caja.id]);
    res.json({ ok: true, esperado: r.esperado, diferencia: dif });
  } catch (e) { next(e); }
});

router.get('/historial', async (_, res, next) => {
  try {
    const [rows] = await pool.query(`SELECT c.id, c.apertura, c.cierre, c.monto_inicial, c.monto_final, c.monto_esperado, c.diferencia, c.observacion, u.nombre usuario
      FROM cajas c LEFT JOIN usuarios u ON u.id=c.usuario_id WHERE c.estado='cerrada' ORDER BY c.id DESC LIMIT 30`);
    res.json(rows);
  } catch (e) { next(e); }
});
module.exports = router;
