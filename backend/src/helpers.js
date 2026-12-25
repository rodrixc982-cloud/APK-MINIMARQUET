// Utilidades compartidas por las rutas
const { pool } = require('./db');

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const METODOS = ['efectivo', 'tarjeta', 'yape_plin', 'transferencia'];
const metodoValido = (m) => (METODOS.includes(m) ? m : 'efectivo');

/** Ejecuta fn(conn) dentro de una transacción y traduce HttpError a respuesta JSON */
async function tx(res, next, fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const out = await fn(conn);
    await conn.commit();
    res.json(out);
  } catch (e) {
    await conn.rollback().catch(() => {});
    if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
    next(e);
  } finally { conn.release(); }
}

/** Efectivo que entra o sale de la caja: se exige caja abierta para que el arqueo cuadre */
async function movCaja(conn, metodo, tipo, concepto, monto) {
  if (metodo !== 'efectivo' || !(monto > 0)) return;
  const [[caja]] = await conn.query("SELECT id FROM cajas WHERE estado='abierta' ORDER BY id DESC LIMIT 1");
  if (!caja) throw new HttpError(400, 'Abra la caja para registrar movimientos en efectivo');
  await conn.query('INSERT INTO caja_movimientos (caja_id,tipo,concepto,monto) VALUES (?,?,?,?)', [caja.id, tipo, concepto, monto]);
}

async function movStock(conn, productoId, tipo, cantidad, motivo, usuarioId) {
  await conn.query('UPDATE productos SET stock=stock+? WHERE id=?', [tipo === 'entrada' ? cantidad : -cantidad, productoId]);
  await conn.query('INSERT INTO movimientos_stock (producto_id,tipo,cantidad,motivo,usuario_id) VALUES (?,?,?,?,?)', [productoId, tipo, cantidad, motivo, usuarioId]);
}

module.exports = { HttpError, r2, METODOS, metodoValido, tx, movCaja, movStock };
