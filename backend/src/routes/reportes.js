// Reportes tabulares (la app los muestra y exporta a CSV)
const router = require('express').Router();
const { pool, NOMBRE } = require('../db');
const { MOV } = require('../ajustes');

const VAL = "v.estado<>'anulada'";
router.get('/:tipo', async (req, res, next) => {
  try {
    const hoy = new Date().toISOString().slice(0, 10);
    const hasta = /^\d{4}-\d{2}-\d{2}$/.test(req.query.hasta || '') ? req.query.hasta : hoy;
    const desde = /^\d{4}-\d{2}-\d{2}$/.test(req.query.desde || '') ? req.query.desde : hasta;
    const rango = [desde, hasta];
    const [[emp]] = await pool.query('SELECT impuesto_porcentaje p, precios_incluyen_impuesto i FROM empresa WHERE id=1');
    const f = emp && emp.i ? 1 + Number(emp.p) / 100 : 1;
    const q = async (sql, p = []) => (await pool.query(sql, p))[0];
    let out;
    switch (req.params.tipo) {
      case 'ventas-dia': {
        // Netas: ventas del día + diferencias de cambios y devoluciones; la utilidad incluye esos movimientos
        const ven = await q(`SELECT DATE(v.fecha) fecha, COUNT(*) ventas, SUM(v.total) total FROM ventas v WHERE ${VAL} AND DATE(v.fecha) BETWEEN ? AND ? GROUP BY DATE(v.fecha)`, rango);
        const dev = await q('SELECT DATE(x.fecha) fecha, -SUM(x.total) dif FROM devoluciones x WHERE DATE(x.fecha) BETWEEN ? AND ? GROUP BY DATE(x.fecha)', rango);
        const uti = await q(`SELECT DATE(m.fecha) fecha, SUM(m.utilidad) utilidad FROM (${MOV(f)}) m WHERE DATE(m.fecha) BETWEEN ? AND ? GROUP BY DATE(m.fecha)`, rango);
        const k = (r) => String(r.fecha).slice(0, 10), map = {};
        const get = (r) => map[k(r)] || (map[k(r)] = { fecha: k(r), ventas: 0, total: 0, utilidad: 0 });
        ven.forEach(r => { const o = get(r); o.ventas = Number(r.ventas); o.total += Number(r.total); });
        dev.forEach(r => { get(r).total += Number(r.dif); });
        uti.forEach(r => { get(r).utilidad += Number(r.utilidad); });
        const rows = Object.values(map).sort((a, b) => a.fecha.localeCompare(b.fecha));
        out = { titulo: 'Ventas por día (netas de devoluciones)', columns: [['fecha', 'Fecha', 'date'], ['ventas', 'N° ventas', 'num'], ['total', 'Total neto', 'money'], ['utilidad', 'Utilidad', 'money']], rows };
        break;
      }
      case 'productos': {
        const rows = await q(`SELECT ${NOMBRE()} nombre, COALESCE(c.nombre,'-') categoria, p.unidad, SUM(m.cantidad) cantidad, SUM(m.total) total, SUM(m.utilidad) utilidad
          FROM (${MOV(f)}) m JOIN productos p ON p.id=m.producto_id LEFT JOIN categorias c ON c.id=p.categoria_id
          WHERE DATE(m.fecha) BETWEEN ? AND ? GROUP BY p.id, p.nombre, p.unidad, c.nombre HAVING SUM(m.cantidad)<>0 ORDER BY total DESC LIMIT 200`, rango);
        out = { titulo: 'Ventas por producto', columns: [['nombre', 'Producto', 'text'], ['categoria', 'Categoría', 'text'], ['cantidad', 'Cantidad', 'num'], ['total', 'Total', 'money'], ['utilidad', 'Utilidad', 'money']], rows };
        break;
      }
      case 'categorias': {
        const rows = await q(`SELECT COALESCE(c.nombre,'Sin categoría') categoria, SUM(m.cantidad) unidades, SUM(m.total) total, SUM(m.utilidad) utilidad
          FROM (${MOV(f)}) m JOIN productos p ON p.id=m.producto_id LEFT JOIN categorias c ON c.id=p.categoria_id
          WHERE DATE(m.fecha) BETWEEN ? AND ? GROUP BY c.id, c.nombre ORDER BY total DESC`, rango);
        out = { titulo: 'Ventas por categoría', columns: [['categoria', 'Categoría', 'text'], ['unidades', 'Unidades', 'num'], ['total', 'Total', 'money'], ['utilidad', 'Utilidad', 'money']], rows };
        break;
      }
      case 'vendedores': {
        // Netas: la devolución se descuenta al vendedor que hizo la venta original
        const ven = await q(`SELECT v.usuario_id id, COALESCE(u.nombre,'—') vendedor, COUNT(*) ventas, SUM(v.total) total FROM ventas v LEFT JOIN usuarios u ON u.id=v.usuario_id
          WHERE ${VAL} AND DATE(v.fecha) BETWEEN ? AND ? GROUP BY v.usuario_id, u.nombre`, rango);
        const dev = await q(`SELECT v.usuario_id id, COALESCE(u.nombre,'—') vendedor, -SUM(x.total) dif FROM devoluciones x JOIN ventas v ON v.id=x.venta_id LEFT JOIN usuarios u ON u.id=v.usuario_id WHERE DATE(x.fecha) BETWEEN ? AND ? GROUP BY v.usuario_id, u.nombre`, rango);
        const map = {};
        const get = (r) => map[r.id ?? 'x'] || (map[r.id ?? 'x'] = { vendedor: r.vendedor, ventas: 0, devoluciones: 0, total: 0 });
        ven.forEach(r => { const o = get(r); o.ventas = Number(r.ventas); o.total += Number(r.total); });
        dev.forEach(r => { const o = get(r); o.devoluciones += Number(r.dif); o.total += Number(r.dif); });
        const rows = Object.values(map).map(o => ({ ...o, ticket: o.ventas ? o.total / o.ventas : 0 })).sort((a, b) => b.total - a.total);
        out = { titulo: 'Ventas por vendedor (netas)', columns: [['vendedor', 'Vendedor', 'text'], ['ventas', 'N° ventas', 'num'], ['ticket', 'Ticket prom.', 'money'], ['devoluciones', 'Devoluciones', 'money'], ['total', 'Total neto', 'money']], rows };
        break;
      }
      case 'clientes': {
        const ven = await q(`SELECT v.cliente_id id, COALESCE(c.nombre,'Cliente varios') cliente, COUNT(*) compras, SUM(v.total) total FROM ventas v LEFT JOIN clientes c ON c.id=v.cliente_id
          WHERE ${VAL} AND DATE(v.fecha) BETWEEN ? AND ? GROUP BY v.cliente_id, c.nombre`, rango);
        const dev = await q(`SELECT x.cliente_id id, COALESCE(c.nombre,'Cliente varios') cliente, -SUM(x.total) dif FROM devoluciones x LEFT JOIN clientes c ON c.id=x.cliente_id WHERE DATE(x.fecha) BETWEEN ? AND ? GROUP BY x.cliente_id, c.nombre`, rango);
        const map = {};
        const get = (r) => map[r.id ?? 'x'] || (map[r.id ?? 'x'] = { cliente: r.cliente, compras: 0, devoluciones: 0, total: 0 });
        ven.forEach(r => { const o = get(r); o.compras = Number(r.compras); o.total += Number(r.total); });
        dev.forEach(r => { const o = get(r); o.devoluciones += Number(r.dif); o.total += Number(r.dif); });
        const rows = Object.values(map).sort((a, b) => b.total - a.total).slice(0, 100);
        out = { titulo: 'Mejores clientes (netos)', columns: [['cliente', 'Cliente', 'text'], ['compras', 'N° compras', 'num'], ['devoluciones', 'Devoluciones', 'money'], ['total', 'Total neto', 'money']], rows };
        break;
      }
      case 'metodos': {
        // Netos: los reembolsos y diferencias de cambios se asignan al medio de pago con que se hicieron
        const ven = await q(`SELECT COALESCE(v.metodo_pago,'otro') metodo, COUNT(*) ventas, SUM(v.total) total FROM ventas v WHERE ${VAL} AND DATE(v.fecha) BETWEEN ? AND ? GROUP BY COALESCE(v.metodo_pago,'otro')`, rango);
        const dev = await q(`SELECT x.metodo metodo, -SUM(x.total) dif FROM devoluciones x WHERE x.metodo<>'cuenta' AND DATE(x.fecha) BETWEEN ? AND ? GROUP BY x.metodo`, rango);
        const map = {};
        const get = (m) => map[m] || (map[m] = { metodo: m, ventas: 0, devoluciones: 0, total: 0 });
        ven.forEach(r => { const o = get(r.metodo); o.ventas = Number(r.ventas); o.total += Number(r.total); });
        dev.forEach(r => { const o = get(r.metodo); o.devoluciones += Number(r.dif); o.total += Number(r.dif); });
        const rows = Object.values(map).sort((a, b) => b.total - a.total);
        out = { titulo: 'Medios de pago (netos)', columns: [['metodo', 'Medio de pago', 'text'], ['ventas', 'N° ventas', 'num'], ['devoluciones', 'Devoluciones', 'money'], ['total', 'Total neto', 'money']], rows };
        break;
      }
      case 'vencimientos': {
        const rows = await q(`SELECT p.nombre, COALESCE(c.nombre,'-') categoria, p.fecha_vencimiento vence, DATEDIFF(p.fecha_vencimiento,CURDATE()) dias, p.stock, p.stock*p.precio_compra valor_costo
          FROM productos p LEFT JOIN categorias c ON c.id=p.categoria_id WHERE p.activo=1 AND p.stock>0 AND p.fecha_vencimiento IS NOT NULL
          AND p.fecha_vencimiento<=DATE_ADD(CURDATE(),INTERVAL 60 DAY) ORDER BY p.fecha_vencimiento`);
        out = { titulo: 'Productos por vencer (60 días)', columns: [['nombre', 'Producto', 'text'], ['categoria', 'Categoría', 'text'], ['vence', 'Vence', 'date'], ['dias', 'Días', 'num'], ['stock', 'Stock', 'num'], ['valor_costo', 'Valor costo', 'money']], rows };
        break;
      }
      case 'sin-movimiento': {
        // Prendas con stock que no se vendieron en el período: candidatas a liquidación
        const rows = await q(`SELECT ${NOMBRE()} nombre, COALESCE(c.nombre,'-') categoria, p.stock, p.stock*p.precio_compra valor_costo,
          (SELECT MAX(DATE(v.fecha)) FROM venta_detalle d JOIN ventas v ON v.id=d.venta_id WHERE d.producto_id=p.id AND v.estado<>'anulada') ultima_venta
          FROM productos p LEFT JOIN categorias c ON c.id=p.categoria_id
          WHERE p.activo=1 AND p.stock>0 AND NOT EXISTS (SELECT 1 FROM venta_detalle d JOIN ventas v ON v.id=d.venta_id WHERE d.producto_id=p.id AND v.estado<>'anulada' AND DATE(v.fecha) BETWEEN ? AND ?)
          ORDER BY valor_costo DESC LIMIT 200`, rango);
        const hoyMs = new Date(hoy).getTime();
        rows.forEach(r => { r.dias = r.ultima_venta ? Math.floor((hoyMs - new Date(String(r.ultima_venta).slice(0, 10)).getTime()) / 864e5) : null; });
        out = { titulo: 'Prendas sin movimiento', columns: [['nombre', 'Prenda', 'text'], ['categoria', 'Categoría', 'text'], ['stock', 'Stock', 'num'], ['valor_costo', 'Capital parado', 'money'], ['ultima_venta', 'Última venta', 'date'], ['dias', 'Días sin vender', 'num']], rows };
        break;
      }
      case 'stock': {
        const rows = await q(`SELECT ${NOMBRE()} nombre, COALESCE(c.nombre,'-') categoria, p.unidad, p.stock, p.stock_minimo, p.precio_compra, p.stock*p.precio_compra valor_costo, p.stock*p.precio_venta valor_venta
          FROM productos p LEFT JOIN categorias c ON c.id=p.categoria_id WHERE p.activo=1 ORDER BY valor_costo DESC`);
        out = { titulo: 'Inventario valorizado', columns: [['nombre', 'Producto', 'text'], ['categoria', 'Categoría', 'text'], ['stock', 'Stock', 'num'], ['stock_minimo', 'Mínimo', 'num'], ['valor_costo', 'Valor costo', 'money'], ['valor_venta', 'Valor venta', 'money']], rows };
        break;
      }
      case 'cartera': {
        const rows = await q(`SELECT c.nombre cliente, COUNT(*) documentos, SUM(q.saldo) saldo, MAX(DATEDIFF(CURDATE(),q.vencimiento)) max_atraso FROM cuentas_cobrar q JOIN clientes c ON c.id=q.cliente_id WHERE q.saldo>0 GROUP BY q.cliente_id, c.nombre ORDER BY saldo DESC`);
        out = { titulo: 'Cuentas por cobrar por cliente', columns: [['cliente', 'Cliente', 'text'], ['documentos', 'Documentos', 'num'], ['saldo', 'Saldo', 'money'], ['max_atraso', 'Días de atraso', 'num']], rows };
        break;
      }
      case 'compras': {
        const rows = await q(`SELECT COALESCE(p.nombre,'—') proveedor, COUNT(*) compras, SUM(c.total) total FROM compras c LEFT JOIN proveedores p ON p.id=c.proveedor_id WHERE c.estado<>'anulada' AND DATE(c.fecha) BETWEEN ? AND ? GROUP BY c.proveedor_id, p.nombre ORDER BY total DESC`, rango);
        out = { titulo: 'Compras por proveedor', columns: [['proveedor', 'Proveedor', 'text'], ['compras', 'N° compras', 'num'], ['total', 'Total', 'money']], rows };
        break;
      }
      default: return res.status(404).json({ error: 'Reporte no encontrado' });
    }
    out.columns = out.columns.map(([key, label, type]) => ({ key, label, type }));
    out.desde = desde; out.hasta = hasta;
    res.json(out);
  } catch (e) { next(e); }
});
module.exports = router;
