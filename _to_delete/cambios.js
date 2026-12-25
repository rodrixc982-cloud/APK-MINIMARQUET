// Cambios de talla/color y devoluciones sobre ventas ya emitidas
const router = require('express').Router();
const { pool, NOMBRE } = require('../db');
const { HttpError, r2, metodoValido, tx, movCaja, movStock } = require('../helpers');

const PLAZO_DIAS = 7;                       // plazo de cambios; el administrador puede autorizar fuera de plazo
const SIN_REINGRESO = ['Prenda defectuosa']; // estas prendas no vuelven al stock vendible
const MOTIVOS = ['Talla incorrecta', 'Color diferente', 'Prenda defectuosa', 'Cliente no conforme', 'Error en la venta'];

router.get('/config', (_, res) => res.json({ plazoDias: PLAZO_DIAS, motivos: MOTIVOS, sinReingreso: SIN_REINGRESO }));

router.get('/', async (_, res, next) => {
  try {
    const [rows] = await pool.query(`SELECT x.id, x.numero, x.tipo, x.motivo, x.nota, x.total_devuelto, x.total_nuevo, x.diferencia, x.metodo, x.fecha,
      v.numero venta, c.nombre cliente, u.nombre usuario
      FROM cambios x JOIN ventas v ON v.id=x.venta_id LEFT JOIN clientes c ON c.id=x.cliente_id LEFT JOIN usuarios u ON u.id=x.usuario_id
      ORDER BY x.id DESC LIMIT 300`);
    res.json(rows);
  } catch (e) { next(e); }
});

// Buscar ventas para iniciar un cambio (por número o cliente)
router.get('/ventas', async (req, res, next) => {
  try {
    const q = `%${String(req.query.q || '').trim()}%`;
    const [rows] = await pool.query(`SELECT v.id, v.numero, v.total, v.fecha, v.condicion, c.nombre cliente, DATEDIFF(CURDATE(), DATE(v.fecha)) dias
      FROM ventas v LEFT JOIN clientes c ON c.id=v.cliente_id WHERE v.estado<>'anulada' AND (v.numero LIKE ? OR c.nombre LIKE ?)
      ORDER BY v.fecha DESC, v.id DESC LIMIT 25`, [q, q]);
    res.json(rows);
  } catch (e) { next(e); }
});

// Detalle de una venta con lo ya devuelto y lo que aún se puede devolver
router.get('/venta/:id', async (req, res, next) => {
  try {
    const [[v]] = await pool.query(`SELECT v.id, v.numero, v.total, v.fecha, v.condicion, v.estado, v.cliente_id, c.nombre cliente, DATEDIFF(CURDATE(), DATE(v.fecha)) dias
      FROM ventas v LEFT JOIN clientes c ON c.id=v.cliente_id WHERE v.id=?`, [req.params.id]);
    if (!v) return res.status(404).json({ error: 'Venta no encontrada' });
    const [items] = await pool.query(`SELECT t.producto_id, ${NOMBRE()} nombre, p.unidad, t.vendida, t.precio,
      COALESCE((SELECT SUM(cd.cantidad) FROM cambio_detalle cd JOIN cambios x ON x.id=cd.cambio_id WHERE x.venta_id=? AND cd.producto_id=t.producto_id AND cd.sentido='entra'),0) devuelta
      FROM (SELECT producto_id, SUM(cantidad) vendida, MAX(precio) precio FROM venta_detalle WHERE venta_id=? GROUP BY producto_id) t
      JOIN productos p ON p.id=t.producto_id ORDER BY nombre`, [v.id, v.id]);
    res.json({ ...v, plazoDias: PLAZO_DIAS, fuera_plazo: v.dias > PLAZO_DIAS, items: items.map(i => ({ ...i, disponible: r2(Number(i.vendida) - Number(i.devuelta)) })) });
  } catch (e) { next(e); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const [[x]] = await pool.query(`SELECT x.*, v.numero venta, c.nombre cliente FROM cambios x JOIN ventas v ON v.id=x.venta_id LEFT JOIN clientes c ON c.id=x.cliente_id WHERE x.id=?`, [req.params.id]);
    if (!x) return res.status(404).json({ error: 'Registro no encontrado' });
    const [items] = await pool.query(`SELECT d.sentido, d.cantidad, d.precio, ${NOMBRE()} nombre FROM cambio_detalle d JOIN productos p ON p.id=d.producto_id WHERE d.cambio_id=? ORDER BY d.sentido, d.id`, [x.id]);
    res.json({ ...x, items });
  } catch (e) { next(e); }
});

router.post('/', (req, res, next) => tx(res, next, async (conn) => {
  const b = req.body || {};
  const tipo = b.tipo === 'devolucion' ? 'devolucion' : 'cambio';
  const motivo = MOTIVOS.includes(b.motivo) ? b.motivo : null;
  const devueltos = (Array.isArray(b.devueltos) ? b.devueltos : []).filter(i => Number(i.cantidad) > 0);
  const nuevos = (Array.isArray(b.nuevos) ? b.nuevos : []).filter(i => Number(i.cantidad) > 0);
  if (!motivo) throw new HttpError(400, 'Seleccione el motivo');
  if (!devueltos.length) throw new HttpError(400, 'Seleccione las prendas que el cliente devuelve');
  if (tipo === 'cambio' && !nuevos.length) throw new HttpError(400, 'Seleccione la prenda de reemplazo');
  if (tipo === 'devolucion' && nuevos.length) throw new HttpError(400, 'Una devolución no lleva prendas nuevas');

  const [[v]] = await conn.query('SELECT *, DATEDIFF(CURDATE(), DATE(fecha)) dias FROM ventas WHERE id=? FOR UPDATE', [b.venta_id]);
  if (!v || v.estado === 'anulada') throw new HttpError(400, 'La venta no existe o está anulada');
  if (v.dias > PLAZO_DIAS && req.user.rol !== 'Administrador')
    throw new HttpError(403, `Pasaron ${v.dias} días (plazo ${PLAZO_DIAS}). Solo el administrador puede autorizar este cambio`);

  // Lo devuelto no puede exceder lo vendido menos lo ya devuelto
  const [vend] = await conn.query('SELECT producto_id, SUM(cantidad) vendida, MAX(precio) precio FROM venta_detalle WHERE venta_id=? GROUP BY producto_id', [v.id]);
  const [ya] = await conn.query(`SELECT cd.producto_id, SUM(cd.cantidad) q FROM cambio_detalle cd JOIN cambios x ON x.id=cd.cambio_id WHERE x.venta_id=? AND cd.sentido='entra' GROUP BY cd.producto_id`, [v.id]);
  const mv = Object.fromEntries(vend.map(r => [r.producto_id, r])), my = Object.fromEntries(ya.map(r => [r.producto_id, Number(r.q)]));
  const acum = {}; let totalDev = 0;
  const lDev = devueltos.map(i => {
    const pid = Number(i.producto_id), q = Number(i.cantidad), s = mv[pid];
    if (!s) throw new HttpError(400, 'Una prenda no pertenece a esta venta');
    acum[pid] = (acum[pid] || 0) + q;
    if (acum[pid] > Number(s.vendida) - (my[pid] || 0) + 0.005) throw new HttpError(400, 'La cantidad devuelta excede lo vendido (o ya devuelto)');
    totalDev += q * Number(s.precio);
    return { pid, q, pr: Number(s.precio) };
  });
  totalDev = r2(totalDev);

  // Prendas de reemplazo: se valoran con el precio vigente y se valida el stock
  const ids = [...new Set(nuevos.map(i => Number(i.producto_id)))];
  const [prods] = ids.length ? await conn.query('SELECT id, nombre, stock, precio_venta FROM productos WHERE id IN (?) FOR UPDATE', [ids]) : [[]];
  const mp = Object.fromEntries(prods.map(p => [p.id, p])); const need = {}; let totalNuevo = 0;
  const lNew = nuevos.map(i => {
    const p = mp[Number(i.producto_id)], q = Number(i.cantidad);
    if (!p) throw new HttpError(400, 'Prenda de reemplazo no encontrada');
    need[p.id] = (need[p.id] || 0) + q;
    if (need[p.id] > Number(p.stock)) throw new HttpError(400, `Stock insuficiente de ${p.nombre} (disponible: ${Number(p.stock)})`);
    totalNuevo += q * Number(p.precio_venta);
    return { pid: p.id, q, pr: Number(p.precio_venta) };
  });
  totalNuevo = r2(totalNuevo);
  const diferencia = r2(totalNuevo - totalDev);   // > 0 el cliente paga; < 0 se le devuelve
  if (v.condicion === 'credito' && diferencia < 0) throw new HttpError(400, 'Venta al crédito: regularice la devolución desde Cuentas por cobrar');
  const metodo = metodoValido(b.metodo);

  const [[{ nx }]] = await conn.query('SELECT COALESCE(MAX(id),0)+1 nx FROM cambios');
  const numero = 'CD-' + String(nx).padStart(4, '0');
  const [x] = await conn.query('INSERT INTO cambios (numero,venta_id,cliente_id,usuario_id,tipo,motivo,nota,total_devuelto,total_nuevo,diferencia,metodo) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    [numero, v.id, v.cliente_id, req.user.id, tipo, motivo, b.nota || null, totalDev, totalNuevo, diferencia, Math.abs(diferencia) > 0 ? metodo : null]);
  for (const l of lDev) {
    await conn.query('INSERT INTO cambio_detalle (cambio_id,producto_id,sentido,cantidad,precio) VALUES (?,?,?,?,?)', [x.insertId, l.pid, 'entra', l.q, l.pr]);
    if (!SIN_REINGRESO.includes(motivo)) await movStock(conn, l.pid, 'entrada', l.q, `${tipo === 'cambio' ? 'Cambio' : 'Devolución'} ${numero} (${v.numero})`, req.user.id);
  }
  for (const l of lNew) {
    await conn.query('INSERT INTO cambio_detalle (cambio_id,producto_id,sentido,cantidad,precio) VALUES (?,?,?,?,?)', [x.insertId, l.pid, 'sale', l.q, l.pr]);
    await movStock(conn, l.pid, 'salida', l.q, `Cambio ${numero} (${v.numero})`, req.user.id);
  }
  if (diferencia > 0) await movCaja(conn, metodo, 'ingreso', `Diferencia cambio ${numero}`, diferencia);
  if (diferencia < 0) await movCaja(conn, metodo, 'egreso', `${tipo === 'cambio' ? 'Reembolso cambio' : 'Devolución'} ${numero}`, -diferencia);
  return { id: x.insertId, numero, diferencia, totalDevuelto: totalDev, totalNuevo, reingresaStock: !SIN_REINGRESO.includes(motivo) };
}));

module.exports = router;
