const router = require('express').Router();
const { pool } = require('../db');

const CFG = {
  productos: ['categoria_id', 'marca_id', 'proveedor_id', 'codigo', 'codigo_barras', 'nombre', 'fecha_vencimiento', 'lote', 'pesable', 'descripcion', 'unidad', 'precio_compra', 'precio_venta', 'precio_mayorista', 'stock', 'stock_minimo', 'ubicacion', 'imagen', 'activo'],
  categorias: ['nombre', 'color', 'icono', 'activo'],
  marcas: ['nombre', 'activo'],
  clientes: ['nombre', 'tipo', 'documento', 'telefono', 'email', 'direccion', 'limite_credito', 'activo'],
  proveedores: ['nombre', 'ruc', 'contacto', 'telefono', 'email', 'direccion', 'activo'],
  promociones: ['nombre', 'tipo', 'valor', 'categoria_id', 'marca_id', 'min_compra', 'desde', 'hasta', 'cupon', 'activo'],
  gastos: ['concepto', 'categoria', 'monto', 'fecha'],
  cotizaciones: ['numero', 'cliente_id', 'total', 'validez', 'estado', 'nota'],
};
const SOLO_ADMIN = ['promociones', 'productos', 'categorias', 'marcas', 'proveedores'];

router.use('/:tabla', (req, res, next) => {
  const t = req.params.tabla;
  if (!CFG[t]) return res.status(404).json({ error: 'Módulo no encontrado' });
  if (req.method !== 'GET' && SOLO_ADMIN.includes(t) && req.user.rol !== 'Administrador')
    return res.status(403).json({ error: 'Solo el administrador puede modificar este módulo' });
  next();
});

const limpiar = (t, body, soloPresentes = false) => {
  const cols = [], vals = [];
  for (const c of CFG[t]) {
    if (!(c in body)) continue;
    let v = body[c];
    if (v === '' || v === undefined) { if (soloPresentes) continue; v = null; }
    cols.push(c); vals.push(v);
  }
  return { cols, vals };
};

router.post('/:tabla', async (req, res, next) => {
  try {
    const t = req.params.tabla;
    const { cols, vals } = limpiar(t, req.body, true);
    if (!cols.length) return res.status(400).json({ error: 'Sin datos' });
    const [r] = await pool.query(`INSERT INTO \`${t}\` (${cols.map(c => `\`${c}\``).join(',')}) VALUES (${cols.map(() => '?').join(',')})`, vals);
    if (t === 'productos' && Number(req.body.stock) > 0)
      await pool.query('INSERT INTO movimientos_stock (producto_id,tipo,cantidad,motivo,usuario_id) VALUES (?,?,?,?,?)', [r.insertId, 'entrada', Number(req.body.stock), 'Stock inicial', req.user.id]);
    res.json({ id: r.insertId });
  } catch (e) { next(e); }
});

router.put('/:tabla/:id', async (req, res, next) => {
  try {
    const t = req.params.tabla;
    const { cols, vals } = limpiar(t, req.body);
    if (!cols.length) return res.status(400).json({ error: 'Sin datos' });
    if (t === 'productos' && 'stock' in req.body) {
      const [[prev]] = await pool.query('SELECT stock FROM productos WHERE id=?', [req.params.id]);
      const delta = Number(req.body.stock) - Number(prev?.stock || 0);
      if (prev && delta !== 0) await pool.query('INSERT INTO movimientos_stock (producto_id,tipo,cantidad,motivo,usuario_id) VALUES (?,?,?,?,?)', [req.params.id, 'ajuste', delta, 'Edición del producto', req.user.id]);
    }
    await pool.query(`UPDATE \`${t}\` SET ${cols.map(c => `\`${c}\`=?`).join(',')} WHERE id=?`, [...vals, req.params.id]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.delete('/:tabla/:id', async (req, res, next) => {
  try {
    await pool.query(`DELETE FROM \`${req.params.tabla}\` WHERE id=?`, [req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    if (e.code === 'ER_ROW_IS_REFERENCED_2')
      return res.status(409).json({ error: 'No se puede eliminar: tiene registros asociados (por ejemplo ventas). Desactívelo en su lugar.' });
    next(e);
  }
});

module.exports = router;
