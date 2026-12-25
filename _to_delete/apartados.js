// Apartados: separaciones de prendas con adelanto. El stock se reserva al crear y se libera al cancelar.
const router = require('express').Router();
const { pool, NOMBRE } = require('../db');
const { HttpError, r2, metodoValido, tx, movCaja, movStock } = require('../helpers');

const MIN_ADELANTO_PCT = 20; // adelanto mínimo (% del total)

router.get('/config', (_, res) => res.json({ minAdelantoPct: MIN_ADELANTO_PCT }));

router.get('/', async (_, res, next) => {
  try {
    const [rows] = await pool.query(`SELECT a.id, a.numero, a.cliente_id, c.nombre cliente, c.telefono, a.total, a.saldo, a.total-a.saldo pagado, a.fecha_limite,
      a.estado, a.nota, a.fecha, DATEDIFF(CURDATE(), a.fecha_limite) dias_vencido,
      (SELECT COALESCE(SUM(cantidad),0) FROM apartado_detalle d WHERE d.apartado_id=a.id) prendas
      FROM apartados a JOIN clientes c ON c.id=a.cliente_id ORDER BY (a.estado='activo') DESC, a.fecha_limite ASC, a.id DESC LIMIT 300`);
    res.json(rows);
  } catch (e) { next(e); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const [[a]] = await pool.query(`SELECT a.*, a.total-a.saldo pagado, c.nombre cliente, c.telefono, DATEDIFF(CURDATE(), a.fecha_limite) dias_vencido
      FROM apartados a JOIN clientes c ON c.id=a.cliente_id WHERE a.id=?`, [req.params.id]);
    if (!a) return res.status(404).json({ error: 'Apartado no encontrado' });
    const [items] = await pool.query(`SELECT d.producto_id, d.cantidad, d.precio, ${NOMBRE()} nombre, p.unidad FROM apartado_detalle d JOIN productos p ON p.id=d.producto_id WHERE d.apartado_id=? ORDER BY d.id`, [a.id]);
    const [pagos] = await pool.query('SELECT p.id, p.tipo, p.monto, p.metodo, p.fecha, u.nombre usuario FROM apartado_pagos p LEFT JOIN usuarios u ON u.id=p.usuario_id WHERE p.apartado_id=? ORDER BY p.id', [a.id]);
    res.json({ ...a, items, pagos });
  } catch (e) { next(e); }
});

router.post('/', (req, res, next) => tx(res, next, async (conn) => {
  const b = req.body || {};
  const items = Array.isArray(b.items) ? b.items : [];
  if (!b.cliente_id) throw new HttpError(400, 'Seleccione el cliente del apartado');
  if (!items.length) throw new HttpError(400, 'Agregue al menos una prenda');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.fecha_limite || '')) throw new HttpError(400, 'Indique la fecha límite de recojo');
  const [[{ hoy }]] = await conn.query("SELECT DATE_FORMAT(CURDATE(),'%Y-%m-%d') hoy");
  if (b.fecha_limite < hoy) throw new HttpError(400, 'La fecha límite no puede ser anterior a hoy');
  const [[cli]] = await conn.query('SELECT id FROM clientes WHERE id=?', [b.cliente_id]);
  if (!cli) throw new HttpError(400, 'Cliente no encontrado');

  const ids = [...new Set(items.map(i => Number(i.producto_id)))];
  const [prods] = await conn.query('SELECT id, nombre, stock FROM productos WHERE id IN (?) FOR UPDATE', [ids]);
  const mp = Object.fromEntries(prods.map(p => [p.id, p]));
  const need = {}; let total = 0;
  const lineas = items.map(i => {
    const p = mp[Number(i.producto_id)], q = Number(i.cantidad), pr = Number(i.precio);
    if (!p) throw new HttpError(400, 'Producto no encontrado');
    if (!(q > 0) || !(pr >= 0)) throw new HttpError(400, `Revise cantidad y precio de ${p.nombre}`);
    need[p.id] = (need[p.id] || 0) + q;
    if (need[p.id] > Number(p.stock)) throw new HttpError(400, `Stock insuficiente de ${p.nombre} (disponible: ${Number(p.stock)})`);
    total += q * pr;
    return { id: p.id, q, pr };
  });
  total = r2(total);
  const adelanto = r2(b.adelanto), minimo = r2(total * MIN_ADELANTO_PCT / 100);
  if (!(adelanto >= minimo - 0.005)) throw new HttpError(400, `El adelanto mínimo es ${minimo.toFixed(2)} (${MIN_ADELANTO_PCT}% del total)`);
  if (adelanto > total + 0.005) throw new HttpError(400, 'El adelanto no puede superar el total');
  const metodo = metodoValido(b.metodo);

  const [[{ nx }]] = await conn.query('SELECT COALESCE(MAX(id),0)+1 nx FROM apartados');
  const numero = 'AP-' + String(nx).padStart(4, '0');
  const [a] = await conn.query('INSERT INTO apartados (numero,cliente_id,usuario_id,total,saldo,fecha_limite,nota) VALUES (?,?,?,?,?,?,?)',
    [numero, b.cliente_id, req.user.id, total, r2(total - adelanto), b.fecha_limite, b.nota || null]);
  for (const l of lineas) {
    await conn.query('INSERT INTO apartado_detalle (apartado_id,producto_id,cantidad,precio) VALUES (?,?,?,?)', [a.insertId, l.id, l.q, l.pr]);
    await movStock(conn, l.id, 'salida', l.q, 'Apartado ' + numero, req.user.id);
  }
  await conn.query('INSERT INTO apartado_pagos (apartado_id,tipo,monto,metodo,usuario_id) VALUES (?,?,?,?,?)', [a.insertId, 'pago', adelanto, metodo, req.user.id]);
  await movCaja(conn, metodo, 'ingreso', `Adelanto apartado ${numero}`, adelanto);
  return { id: a.insertId, numero, total, saldo: r2(total - adelanto) };
}));

router.post('/:id/pago', (req, res, next) => tx(res, next, async (conn) => {
  const monto = r2(req.body?.monto), metodo = metodoValido(req.body?.metodo);
  if (!(monto > 0)) throw new HttpError(400, 'Ingrese un monto válido');
  const [[a]] = await conn.query('SELECT * FROM apartados WHERE id=? FOR UPDATE', [req.params.id]);
  if (!a) throw new HttpError(404, 'Apartado no encontrado');
  if (a.estado !== 'activo') throw new HttpError(400, 'El apartado ya no está activo');
  if (monto > Number(a.saldo) + 0.005) throw new HttpError(400, `El pago excede el saldo (${Number(a.saldo).toFixed(2)})`);
  const saldo = Math.max(r2(Number(a.saldo) - monto), 0);
  await conn.query('INSERT INTO apartado_pagos (apartado_id,tipo,monto,metodo,usuario_id) VALUES (?,?,?,?,?)', [a.id, 'pago', monto, metodo, req.user.id]);
  await conn.query('UPDATE apartados SET saldo=? WHERE id=?', [saldo, a.id]);
  await movCaja(conn, metodo, 'ingreso', `Pago apartado ${a.numero}`, monto);
  return { ok: true, saldo };
}));

// Entrega: con saldo cero se emite la venta. Los cobros ya entraron a caja como movimientos, por eso la venta no lleva método de pago.
router.post('/:id/entregar', (req, res, next) => tx(res, next, async (conn) => {
  const [[a]] = await conn.query('SELECT * FROM apartados WHERE id=? FOR UPDATE', [req.params.id]);
  if (!a) throw new HttpError(404, 'Apartado no encontrado');
  if (a.estado !== 'activo') throw new HttpError(400, 'El apartado ya no está activo');
  if (Number(a.saldo) > 0.005) throw new HttpError(400, `Aún hay un saldo pendiente de ${Number(a.saldo).toFixed(2)}`);
  const [[emp]] = await conn.query('SELECT impuesto_porcentaje p, precios_incluyen_impuesto i FROM empresa WHERE id=1');
  const pct = Number(emp.p) / 100;
  let total = Number(a.total), impuesto, subtotal;
  if (emp.i) { impuesto = r2(total - total / (1 + pct)); subtotal = r2(total - impuesto); }
  else { subtotal = total; impuesto = r2(total * pct); total = r2(subtotal + impuesto); }
  const [[{ nx }]] = await conn.query('SELECT COALESCE(MAX(id),0)+1 nx FROM ventas');
  const numero = 'V-' + String(nx).padStart(5, '0');
  const comp = ['ticket', 'boleta', 'factura'].includes(req.body?.comprobante) ? req.body.comprobante : 'boleta';
  const [v] = await conn.query(`INSERT INTO ventas (numero,comprobante,cliente_id,usuario_id,subtotal,impuesto,total,metodo_pago,condicion,entrega,estado)
    VALUES (?,?,?,?,?,?,?,NULL,'contado','recojo','pagada')`, [numero, comp, a.cliente_id, req.user.id, subtotal, impuesto, total]);
  const [det] = await conn.query('SELECT d.producto_id, d.cantidad, d.precio, p.precio_compra FROM apartado_detalle d JOIN productos p ON p.id=d.producto_id WHERE d.apartado_id=?', [a.id]);
  for (const d of det) await conn.query('INSERT INTO venta_detalle (venta_id,producto_id,cantidad,precio,costo) VALUES (?,?,?,?,?)', [v.insertId, d.producto_id, d.cantidad, d.precio, d.precio_compra]);
  await conn.query("UPDATE apartados SET estado='entregado', venta_id=? WHERE id=?", [v.insertId, a.id]);
  return { ok: true, venta: numero };
}));

// Cancelación: libera el stock y devuelve lo pagado (menos una penalidad opcional)
router.post('/:id/cancelar', (req, res, next) => tx(res, next, async (conn) => {
  const [[a]] = await conn.query('SELECT * FROM apartados WHERE id=? FOR UPDATE', [req.params.id]);
  if (!a) throw new HttpError(404, 'Apartado no encontrado');
  if (a.estado !== 'activo') throw new HttpError(400, 'El apartado ya no está activo');
  const pagado = r2(Number(a.total) - Number(a.saldo));
  const retener = r2(Math.min(Math.max(Number(req.body?.retener) || 0, 0), pagado));
  const devolver = r2(pagado - retener), metodo = metodoValido(req.body?.metodo);
  const [det] = await conn.query('SELECT producto_id, cantidad FROM apartado_detalle WHERE apartado_id=?', [a.id]);
  for (const d of det) await movStock(conn, d.producto_id, 'entrada', d.cantidad, 'Cancelación apartado ' + a.numero, req.user.id);
  if (devolver > 0) {
    await conn.query('INSERT INTO apartado_pagos (apartado_id,tipo,monto,metodo,usuario_id) VALUES (?,?,?,?,?)', [a.id, 'devolucion', devolver, metodo, req.user.id]);
    await movCaja(conn, metodo, 'egreso', `Devolución apartado ${a.numero}`, devolver);
  }
  await conn.query("UPDATE apartados SET estado='cancelado', motivo_cancelacion=? WHERE id=?", [String(req.body?.motivo || 'Sin motivo').slice(0, 200), a.id]);
  return { ok: true, devuelto: devolver, retenido: retener };
}));

module.exports = router;
