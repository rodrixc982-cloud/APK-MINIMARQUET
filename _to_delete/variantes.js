// Asistente de modelos: crea de una vez todas las variantes (talla × color) de una prenda
const router = require('express').Router();
const { HttpError, r2, tx, movStock } = require('../helpers');
const { requireAdmin } = require('../auth');
const { eanInterno } = require('../ean');

const GENEROS = ['mujer', 'hombre', 'unisex', 'nino', 'nina'];
const MAX_VARIANTES = 300;

router.post('/modelo', requireAdmin, (req, res, next) => tx(res, next, async (conn) => {
  const b = req.body || {};
  const nombre = String(b.nombre || '').trim();
  const variantes = Array.isArray(b.variantes) ? b.variantes : [];
  if (!nombre) throw new HttpError(400, 'Ingrese el nombre del modelo');
  if (!variantes.length) throw new HttpError(400, 'Seleccione al menos una talla y un color');
  if (variantes.length > MAX_VARIANTES) throw new HttpError(400, `Máximo ${MAX_VARIANTES} variantes por modelo`);
  const venta = Number(b.precio_venta), compra = Number(b.precio_compra) || 0;
  if (!(venta > 0)) throw new HttpError(400, 'Ingrese el precio de venta');
  const mayorista = b.precio_mayorista === '' || b.precio_mayorista == null ? null : Number(b.precio_mayorista);
  const genero = GENEROS.includes(b.genero) ? b.genero : 'unisex';

  // Variantes que ya existen (mismo modelo, talla y color) no se duplican
  const [ya] = await conn.query('SELECT talla, color_prenda FROM productos WHERE nombre=?', [nombre]);
  const existentes = new Set(ya.map(p => `${p.talla || ''}|${p.color_prenda || ''}`.toLowerCase()));
  const [[{ mx }]] = await conn.query("SELECT COALESCE(MAX(CAST(SUBSTRING(codigo,3) AS UNSIGNED)),1000) mx FROM productos WHERE codigo REGEXP '^RP[0-9]+$'");
  let seq = Number(mx), creados = 0, omitidos = 0, unidades = 0;
  const vistos = new Set();

  for (const v of variantes) {
    const talla = String(v.talla || '').trim(), color = String(v.color || '').trim();
    const key = `${talla}|${color}`.toLowerCase();
    if (existentes.has(key) || vistos.has(key)) { omitidos++; continue; }
    vistos.add(key);
    const stock = Math.max(Number(v.stock) || 0, 0);
    seq++;
    const [r] = await conn.query(`INSERT INTO productos (categoria_id,marca_id,proveedor_id,codigo,nombre,talla,color_prenda,genero,temporada,material,descripcion,unidad,
      precio_compra,precio_venta,precio_mayorista,stock,stock_minimo,ubicacion) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?)`,
      [b.categoria_id || null, b.marca_id || null, b.proveedor_id || null, 'RP' + seq, nombre, talla || null, color || null, genero, b.temporada || null, b.material || null,
        b.descripcion || null, b.unidad || 'und', r2(compra), r2(venta), mayorista == null ? null : r2(mayorista), Number(b.stock_minimo) >= 0 ? Number(b.stock_minimo) : 3, b.ubicacion || null]);
    await conn.query('UPDATE productos SET codigo_barras=? WHERE id=?', [eanInterno(r.insertId), r.insertId]);
    if (stock > 0) { await movStock(conn, r.insertId, 'entrada', stock, 'Stock inicial (modelo)', req.user.id); unidades += stock; }
    creados++;
  }
  if (!creados) throw new HttpError(400, 'Todas las variantes seleccionadas ya existen para este modelo');
  return { ok: true, creados, omitidos, unidades };
}));

module.exports = router;
