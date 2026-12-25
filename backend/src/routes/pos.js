// Punto de venta e historial de ventas
const router = require('express').Router();
const { pool, NOMBRE } = require('../db');
const { calcularPromo } = require('../promos');
const { verCostos } = require('../permisos');

const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

// Productos activos para el mostrador y los selectores
router.get('/productos', async (req, res, next) => {
  try {
    const [rows] = await pool.query(`SELECT p.id, p.codigo, p.codigo_barras, ${NOMBRE()} nombre, p.unidad, p.precio_compra, p.precio_venta, p.precio_mayorista,
      p.stock, p.stock_minimo, p.pesable, p.fecha_vencimiento, p.lote, p.categoria_id, c.nombre categoria, COALESCE(c.color,'#16A34A') color, p.ubicacion
      FROM productos p LEFT JOIN categorias c ON c.id=p.categoria_id WHERE p.activo=1 ORDER BY p.nombre`);
    if (!verCostos(req.user)) rows.forEach(r => { r.precio_compra = 0; });
    res.json(rows);
  } catch (e) { next(e); }
});

router.post('/ventas', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const b = req.body || {};
    const items = Array.isArray(b.items) ? b.items : [];
    if (!items.length) throw new HttpError(400, 'Agregue al menos un producto');
    const credito = b.condicion === 'credito';
    if (credito && !b.cliente_id) throw new HttpError(400, 'Seleccione un cliente para vender al crédito');
    await conn.beginTransaction();

    const [[emp]] = await conn.query('SELECT impuesto_porcentaje p, precios_incluyen_impuesto i FROM empresa WHERE id=1');
    const ids = [...new Set(items.map(i => Number(i.producto_id)))];
    const [prods] = await conn.query('SELECT id, nombre, precio_compra, stock, fecha_vencimiento FROM productos WHERE id IN (?) FOR UPDATE', [ids]);
    const mp = Object.fromEntries(prods.map(p => [p.id, p]));
    const need = {};
    let bruto = 0;
    const lineas = items.map(i => {
      const p = mp[Number(i.producto_id)];
      const q = Number(i.cantidad), pr = Number(i.precio);
      if (!p) throw new HttpError(400, 'Producto no encontrado');
      if (!(q > 0)) throw new HttpError(400, `Cantidad inválida en ${p.nombre}`);
      if (p.fecha_vencimiento && String(p.fecha_vencimiento).slice(0, 10) < new Date().toISOString().slice(0, 10)) throw new HttpError(400, `${p.nombre} está vencido y no se puede vender`);
      if (!(pr >= 0)) throw new HttpError(400, `Precio inválido en ${p.nombre}`);
      need[p.id] = (need[p.id] || 0) + q;
      if (need[p.id] > Number(p.stock)) throw new HttpError(400, `Stock insuficiente de ${p.nombre} (disponible: ${Number(p.stock)})`);
      bruto += q * pr;
      return { p, q, pr };
    });
    const manual = Math.min(Math.max(Number(b.descuento) || 0, 0), bruto);
    const promo = await calcularPromo(conn, lineas.map(l => ({ producto_id: l.p.id, cantidad: l.q, precio: l.pr })), b.cupon);
    const descuento = r2(Math.min(manual + promo.descuento, bruto));
    let total = r2(bruto - descuento), impuesto, subtotal;
    const pct = Number(emp.p) / 100;
    if (emp.i) { impuesto = r2(total - total / (1 + pct)); subtotal = r2(total - impuesto); }
    else { subtotal = total; impuesto = r2(total * pct); total = r2(subtotal + impuesto); }

    if (credito) {
      const [[c]] = await conn.query('SELECT limite_credito FROM clientes WHERE id=?', [b.cliente_id]);
      if (!c) throw new HttpError(400, 'Cliente no encontrado');
      const [[d]] = await conn.query('SELECT COALESCE(SUM(saldo),0) deuda FROM cuentas_cobrar WHERE cliente_id=? AND saldo>0', [b.cliente_id]);
      if (Number(c.limite_credito) <= 0) throw new HttpError(400, 'Este cliente no tiene línea de crédito asignada');
      if (Number(d.deuda) + total > Number(c.limite_credito))
        throw new HttpError(400, `Excede el límite de crédito (límite ${Number(c.limite_credito).toFixed(2)}, deuda actual ${Number(d.deuda).toFixed(2)})`);
    }

    const [[{ nx }]] = await conn.query('SELECT COALESCE(MAX(id),0)+1 nx FROM ventas');
    const numero = 'V-' + String(nx).padStart(5, '0');
    const metodo = credito ? 'credito' : (['efectivo', 'tarjeta', 'yape_plin', 'transferencia'].includes(b.metodo_pago) ? b.metodo_pago : 'efectivo');
    const [v] = await conn.query(
      `INSERT INTO ventas (numero,comprobante,cliente_id,usuario_id,subtotal,descuento,impuesto,total,metodo_pago,condicion,entrega,estado)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [numero, ['ticket', 'boleta', 'factura'].includes(b.comprobante) ? b.comprobante : 'ticket', b.cliente_id || null, req.user.id, subtotal, descuento, impuesto, total,
        metodo, credito ? 'credito' : 'contado', ['mostrador', 'delivery', 'recojo'].includes(b.entrega) ? b.entrega : 'mostrador', credito ? 'pendiente' : 'pagada']);
    if (promo.aplicada) await conn.query('INSERT INTO promocion_usos (promocion_id,venta_id,monto) VALUES (?,?,?)', [promo.aplicada.id, v.insertId, promo.descuento]);
    for (const l of lineas) {
      await conn.query('INSERT INTO venta_detalle (venta_id,producto_id,cantidad,precio,costo) VALUES (?,?,?,?,?)', [v.insertId, l.p.id, l.q, l.pr, l.p.precio_compra]);
      await conn.query('UPDATE productos SET stock=stock-? WHERE id=?', [l.q, l.p.id]);
      await conn.query('INSERT INTO movimientos_stock (producto_id,tipo,cantidad,motivo,usuario_id) VALUES (?,?,?,?,?)', [l.p.id, 'salida', l.q, 'Venta ' + numero, req.user.id]);
    }
    if (credito) {
      const dias = Math.min(Math.max(parseInt(b.dias_credito) || 30, 1), 365);
      await conn.query(`INSERT INTO cuentas_cobrar (venta_id,cliente_id,monto,saldo,emision,vencimiento,estado) VALUES (?,?,?,?,CURDATE(),DATE_ADD(CURDATE(),INTERVAL ? DAY),'pendiente')`,
        [v.insertId, b.cliente_id, total, total, dias]);
    }
    if (b.cotizacion_id) await conn.query("UPDATE cotizaciones SET estado='aprobada' WHERE id=?", [b.cotizacion_id]);
    await conn.commit();
    res.json({ id: v.insertId, numero, total, subtotal, impuesto, descuento });
  } catch (e) {
    await conn.rollback().catch(() => {});
    if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
    next(e);
  } finally { conn.release(); }
});

router.get('/ventas', async (req, res, next) => {
  try {
    const { desde, hasta, estado, q } = req.query;
    const w = ['1=1'], p = [];
    if (desde) { w.push('DATE(v.fecha)>=?'); p.push(desde); }
    if (hasta) { w.push('DATE(v.fecha)<=?'); p.push(hasta); }
    if (estado) { w.push('v.estado=?'); p.push(estado); }
    if (q) { w.push('(v.numero LIKE ? OR c.nombre LIKE ?)'); p.push(`%${q}%`, `%${q}%`); }
    const [rows] = await pool.query(`SELECT v.id, v.numero, v.comprobante, v.total, v.metodo_pago, v.condicion, v.entrega, v.estado, v.fecha,
      c.nombre cliente, u.nombre vendedor, (SELECT COUNT(*) FROM venta_detalle d WHERE d.venta_id=v.id) items
      FROM ventas v LEFT JOIN clientes c ON c.id=v.cliente_id LEFT JOIN usuarios u ON u.id=v.usuario_id
      WHERE ${w.join(' AND ')} ORDER BY v.fecha DESC, v.id DESC LIMIT 300`, p);
    res.json(rows);
  } catch (e) { next(e); }
});

router.get('/ventas/:id', async (req, res, next) => {
  try {
    const [[v]] = await pool.query(`SELECT v.*, c.nombre cliente, c.documento, u.nombre vendedor FROM ventas v
      LEFT JOIN clientes c ON c.id=v.cliente_id LEFT JOIN usuarios u ON u.id=v.usuario_id WHERE v.id=?`, [req.params.id]);
    if (!v) return res.status(404).json({ error: 'Venta no encontrada' });
    const [items] = await pool.query(`SELECT d.cantidad, d.precio, ${NOMBRE()} nombre, p.unidad FROM venta_detalle d JOIN productos p ON p.id=d.producto_id WHERE d.venta_id=? ORDER BY d.id`, [v.id]);
    res.json({ ...v, items });
  } catch (e) { next(e); }
});

router.post('/ventas/:id/anular', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[v]] = await conn.query('SELECT * FROM ventas WHERE id=? FOR UPDATE', [req.params.id]);
    if (!v) throw new HttpError(404, 'Venta no encontrada');
    if (v.estado === 'anulada') throw new HttpError(400, 'La venta ya está anulada');
    const [[dv]] = await conn.query('SELECT COUNT(*) n FROM devoluciones WHERE venta_id=?', [v.id]);
    if (dv.n > 0) throw new HttpError(400, 'No se puede anular: la venta tiene devoluciones registradas');
    const [[cta]] = await conn.query('SELECT id FROM cuentas_cobrar WHERE venta_id=?', [v.id]);
    if (cta) {
      const [[n]] = await conn.query('SELECT COUNT(*) n FROM cobros WHERE cuenta_id=?', [cta.id]);
      if (n.n > 0) throw new HttpError(400, 'No se puede anular: la venta tiene abonos registrados');
      await conn.query('DELETE FROM cuentas_cobrar WHERE id=?', [cta.id]);
    }
    const [items] = await conn.query('SELECT producto_id, cantidad FROM venta_detalle WHERE venta_id=?', [v.id]);
    for (const i of items) {
      await conn.query('UPDATE productos SET stock=stock+? WHERE id=?', [i.cantidad, i.producto_id]);
      await conn.query('INSERT INTO movimientos_stock (producto_id,tipo,cantidad,motivo,usuario_id) VALUES (?,?,?,?,?)', [i.producto_id, 'entrada', i.cantidad, 'Anulación ' + v.numero, req.user.id]);
    }
    await conn.query("UPDATE ventas SET estado='anulada' WHERE id=?", [v.id]);
    await conn.commit();
    res.json({ ok: true });
  } catch (e) {
    await conn.rollback().catch(() => {});
    if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
    next(e);
  } finally { conn.release(); }
});

module.exports = router;
module.exports.HttpError = HttpError;
