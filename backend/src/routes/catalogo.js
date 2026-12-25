// Listados de solo lectura para los módulos (fase 1). Cada módulo tendrá luego su CRUD propio.
const router = require('express').Router();
const { pool } = require('../db');
const { verCostos } = require('../permisos');

const PROD = `SELECT p.id, p.categoria_id, p.marca_id, p.proveedor_id, p.codigo_barras, p.descripcion, p.fecha_vencimiento, p.lote, p.pesable, p.precio_mayorista, p.imagen, p.codigo, p.nombre, p.unidad, p.precio_compra, p.precio_venta, p.stock, p.stock_minimo, p.ubicacion, p.activo,
  c.nombre categoria, c.color, m.nombre marca FROM productos p LEFT JOIN categorias c ON c.id=p.categoria_id LEFT JOIN marcas m ON m.id=p.marca_id`;
const TABLAS = {
  productos: `${PROD} ORDER BY c.nombre, p.nombre`,
  inventario: `${PROD} WHERE p.activo=1 ORDER BY (p.stock/GREATEST(p.stock_minimo,1)), p.nombre`,
  categorias: `SELECT c.id, c.nombre, c.color, c.icono, c.activo, (SELECT COUNT(*) FROM productos p WHERE p.categoria_id=c.id) productos FROM categorias c ORDER BY c.nombre`,
  marcas: `SELECT m.id, m.nombre, m.activo, (SELECT COUNT(*) FROM productos p WHERE p.marca_id=m.id) productos FROM marcas m ORDER BY m.nombre`,
  clientes: `SELECT c.id, c.nombre, c.tipo, c.documento, c.telefono, c.email, c.direccion, c.limite_credito,
    COALESCE((SELECT SUM(saldo) FROM cuentas_cobrar WHERE cliente_id=c.id),0) deuda FROM clientes c ORDER BY c.nombre`,
  proveedores: `SELECT pr.id, pr.nombre, pr.ruc, pr.contacto, pr.telefono, pr.email, pr.direccion, (SELECT COUNT(*) FROM productos p WHERE p.proveedor_id=pr.id) productos FROM proveedores pr ORDER BY pr.nombre`,
  devoluciones: `SELECT x.id, x.numero, x.motivo, x.total, x.metodo, x.fecha, v.numero venta, c.nombre cliente,
    (SELECT COUNT(*) FROM devolucion_detalle d WHERE d.devolucion_id=x.id) items FROM devoluciones x JOIN ventas v ON v.id=x.venta_id LEFT JOIN clientes c ON c.id=x.cliente_id ORDER BY x.fecha DESC, x.id DESC LIMIT 300`,
  gastos: `SELECT id, concepto, categoria, monto, fecha FROM gastos ORDER BY fecha DESC, id DESC LIMIT 300`,
  cotizaciones: `SELECT q.id, q.cliente_id, q.numero, q.total, q.validez, q.estado, q.nota, q.fecha, c.nombre cliente FROM cotizaciones q LEFT JOIN clientes c ON c.id=q.cliente_id ORDER BY q.fecha DESC LIMIT 300`,
  promociones: `SELECT p.id, p.nombre, p.tipo, p.valor, p.categoria_id, p.marca_id, p.min_compra, p.desde, p.hasta, p.cupon, p.activo, c.nombre categoria, m.nombre marca,
    (SELECT COUNT(*) FROM promocion_usos u JOIN ventas v ON v.id=u.venta_id WHERE u.promocion_id=p.id AND v.estado<>'anulada') usos,
    (SELECT COALESCE(SUM(u.monto),0) FROM promocion_usos u JOIN ventas v ON v.id=u.venta_id WHERE u.promocion_id=p.id AND v.estado<>'anulada') descontado,
    CASE WHEN p.activo=0 THEN 'inactiva' WHEN p.desde IS NOT NULL AND p.desde>CURDATE() THEN 'programada' WHEN p.hasta IS NOT NULL AND p.hasta<CURDATE() THEN 'vencida' ELSE 'vigente' END estado
    FROM promociones p LEFT JOIN categorias c ON c.id=p.categoria_id LEFT JOIN marcas m ON m.id=p.marca_id ORDER BY p.activo DESC, p.id DESC`,
  usuarios: `SELECT u.id, u.nombre, u.usuario, u.email, r.nombre rol, u.activo, u.ultimo_acceso FROM usuarios u JOIN roles r ON r.id=u.rol_id ORDER BY u.nombre`,
};

router.get('/:tabla', async (req, res, next) => {
  try {
    const sql = TABLAS[req.params.tabla];
    if (!sql) return res.status(404).json({ error: 'Módulo no encontrado' });
    const [rows] = await pool.query(sql);
    if (!verCostos(req.user)) rows.forEach(r => { if ('precio_compra' in r) r.precio_compra = 0; });
    res.json(rows);
  } catch (e) { next(e); }
});
module.exports = router;
