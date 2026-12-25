const router = require('express').Router();
const { pool, NOMBRE } = require('../db');
const { MOV } = require('../ajustes');
const { verCostos } = require('../permisos');

const VAL = "v.estado<>'anulada'";

router.get('/', async (req, res, next) => {
  try {
    const dias = Math.min(Math.max(Number(req.query.dias) || 7, 7), 90);
    const q = async (sql, params = []) => (await pool.query(sql, params))[0];
    const [emp] = await q('SELECT impuesto_porcentaje p, precios_incluyen_impuesto i FROM empresa WHERE id=1');
    const f = emp && emp.i ? 1 + Number(emp.p) / 100 : 1; // factor para separar el impuesto
    const UT = `COALESCE(SUM(d.cantidad*(d.precio/${f}-d.costo)),0)`;

    // Ventas netas: se restan las devoluciones y cambios registrados en el mismo período
    const dia = async (cond) => {
      const [a] = await q(`SELECT COALESCE(SUM(v.total),0) ventas, COUNT(*) tickets FROM ventas v WHERE ${VAL} AND ${cond}`);
      const [adj] = await q(`SELECT -COALESCE(SUM(x.total),0) dif FROM devoluciones x WHERE ${cond.replace(/v\.fecha/g, 'x.fecha')}`);
      const [b] = await q(`SELECT COALESCE(SUM(m.utilidad),0) utilidad FROM (${MOV(f)}) m WHERE ${cond.replace(/v\.fecha/g, 'm.fecha')}`);
      return { ventas: Number(a.ventas) + Number(adj.dif), tickets: a.tickets, utilidad: b.utilidad, devoluciones: Number(adj.dif) };
    };
    const hoy = await dia('DATE(v.fecha)=CURDATE()');
    const ayer = await dia('DATE(v.fecha)=DATE_SUB(CURDATE(),INTERVAL 1 DAY)');
    const mes = await dia('YEAR(v.fecha)=YEAR(CURDATE()) AND MONTH(v.fecha)=MONTH(CURDATE())');
    const mesAnt = await dia('YEAR(v.fecha)=YEAR(DATE_SUB(CURDATE(),INTERVAL 1 MONTH)) AND MONTH(v.fecha)=MONTH(DATE_SUB(CURDATE(),INTERVAL 1 MONTH))');
    const [gastosMes] = await q('SELECT COALESCE(SUM(monto),0) t FROM gastos WHERE YEAR(fecha)=YEAR(CURDATE()) AND MONTH(fecha)=MONTH(CURDATE())');
    const [cotiz] = await q("SELECT COUNT(*) n, COALESCE(SUM(total),0) t FROM cotizaciones WHERE estado='pendiente'");
    const [inv] = await q(`SELECT COUNT(*) total, COALESCE(SUM(stock<=0),0) agotados, COALESCE(SUM(stock>0 AND stock<=stock_minimo),0) bajos,
      COALESCE(SUM(stock*precio_compra),0) valorCosto, COALESCE(SUM(stock*precio_venta),0) valorVenta FROM productos WHERE activo=1`);

    const [venc] = await q(`SELECT COALESCE(SUM(fecha_vencimiento<CURDATE()),0) vencidos, COALESCE(SUM(fecha_vencimiento>=CURDATE()),0) porVencer
      FROM productos WHERE activo=1 AND stock>0 AND fecha_vencimiento IS NOT NULL AND fecha_vencimiento<=DATE_ADD(CURDATE(),INTERVAL 30 DAY)`);
    const porVencerLista = await q(`SELECT id, nombre, unidad, stock, fecha_vencimiento, DATEDIFF(fecha_vencimiento,CURDATE()) dias FROM productos
      WHERE activo=1 AND stock>0 AND fecha_vencimiento IS NOT NULL AND fecha_vencimiento<=DATE_ADD(CURDATE(),INTERVAL 30 DAY) ORDER BY fecha_vencimiento, nombre LIMIT 7`);
    const serie = await q(`SELECT DATE(v.fecha) d, SUM(v.total) ventas, COUNT(*) tickets FROM ventas v WHERE ${VAL}
      AND v.fecha>=DATE_SUB(CURDATE(),INTERVAL ? DAY) GROUP BY DATE(v.fecha)`, [dias - 1]);
    const serieU = await q(`SELECT DATE(m.fecha) d, SUM(m.utilidad) utilidad FROM (${MOV(f)}) m WHERE m.fecha>=DATE_SUB(CURDATE(),INTERVAL ? DAY) GROUP BY DATE(m.fecha)`, [dias - 1]);
    const serieD = await q('SELECT DATE(x.fecha) d, -SUM(x.total) dif FROM devoluciones x WHERE x.fecha>=DATE_SUB(CURDATE(),INTERVAL ? DAY) GROUP BY DATE(x.fecha)', [dias - 1]);
    const md = Object.fromEntries(serieD.map(s => [String(s.d).slice(0, 10), Number(s.dif)]));
    const mv = Object.fromEntries(serie.map(s => [String(s.d).slice(0, 10), s]));
    const mu = Object.fromEntries(serieU.map(s => [String(s.d).slice(0, 10), s]));
    const ventasDias = [];
    for (let i = dias - 1; i >= 0; i--) {
      const dt = new Date(); dt.setDate(dt.getDate() - i);
      const k = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      ventasDias.push({ fecha: k, ventas: Number(mv[k]?.ventas || 0) + (md[k] || 0), tickets: Number(mv[k]?.tickets || 0), utilidad: Number(mu[k]?.utilidad || 0) });
    }

    const heat = await q(`SELECT DAYOFWEEK(v.fecha) dow, HOUR(v.fecha) h, COUNT(*) n FROM ventas v WHERE ${VAL}
      AND v.fecha>=DATE_SUB(CURDATE(),INTERVAL 28 DAY) GROUP BY dow, h`);
    const porCategoria = await q(`SELECT COALESCE(c.nombre,'Sin categoría') nombre, COALESCE(c.color,'#9EA2A8') color, SUM(m.total) total
      FROM (${MOV(f)}) m JOIN productos p ON p.id=m.producto_id LEFT JOIN categorias c ON c.id=p.categoria_id
      WHERE m.fecha>=DATE_SUB(CURDATE(),INTERVAL ? DAY) GROUP BY c.id, c.nombre, c.color HAVING SUM(m.total)>0 ORDER BY total DESC`, [dias - 1]);
    const topProductos = await q(`SELECT ${NOMBRE()} nombre, p.unidad, SUM(m.cantidad) cantidad, SUM(m.total) total, SUM(m.utilidad) utilidad
      FROM (${MOV(f)}) m JOIN productos p ON p.id=m.producto_id
      WHERE m.fecha>=DATE_SUB(CURDATE(),INTERVAL ? DAY) GROUP BY p.id, p.nombre, p.unidad HAVING SUM(m.cantidad)>0 ORDER BY total DESC LIMIT 6`, [dias - 1]);
    const stockCritico = await q(`SELECT id, nombre, unidad, stock, stock_minimo, ubicacion FROM productos
      WHERE activo=1 AND stock<=stock_minimo ORDER BY (stock/GREATEST(stock_minimo,1)) ASC, nombre LIMIT 7`);
    const [cart] = await q(`SELECT COALESCE(SUM(saldo),0) total, COUNT(DISTINCT cliente_id) clientes,
      COALESCE(SUM(CASE WHEN vencimiento>=CURDATE() THEN saldo END),0) vigente,
      COALESCE(SUM(CASE WHEN vencimiento<CURDATE() AND DATEDIFF(CURDATE(),vencimiento)<=30 THEN saldo END),0) d30,
      COALESCE(SUM(CASE WHEN DATEDIFF(CURDATE(),vencimiento) BETWEEN 31 AND 60 THEN saldo END),0) d60,
      COALESCE(SUM(CASE WHEN DATEDIFF(CURDATE(),vencimiento)>60 THEN saldo END),0) d90
      FROM cuentas_cobrar WHERE saldo>0`);
    const metodos = await q(`SELECT metodo_pago metodo, SUM(total) total FROM ventas v WHERE ${VAL}
      AND v.fecha>=DATE_SUB(CURDATE(),INTERVAL ? DAY) GROUP BY metodo_pago`, [dias - 1]);
    // Medios de pago netos: los reembolsos de devoluciones se restan del medio con que se pagaron
    const metDev = await q("SELECT x.metodo metodo, -SUM(x.total) total FROM devoluciones x WHERE x.metodo<>'cuenta' AND x.fecha>=DATE_SUB(CURDATE(),INTERVAL ? DAY) GROUP BY x.metodo", [dias - 1]);
    const mm = {}; metodos.forEach(m => { mm[m.metodo] = Number(m.total); }); metDev.forEach(m => { mm[m.metodo] = (mm[m.metodo] || 0) + Number(m.total); });
    const metodosNeto = Object.entries(mm).filter(([, t]) => t > 0).map(([metodo, total]) => ({ metodo: metodo === 'null' ? null : metodo, total }));
    const entregas = await q(`SELECT entrega, COUNT(*) n FROM ventas v WHERE ${VAL}
      AND v.fecha>=DATE_SUB(CURDATE(),INTERVAL ? DAY) GROUP BY entrega`, [dias - 1]);
    const ultimas = await q(`SELECT v.id, v.numero, v.comprobante, v.estado, v.condicion, v.total, v.fecha, c.nombre cliente,
      (SELECT ${NOMBRE()} FROM venta_detalle d JOIN productos p ON p.id=d.producto_id WHERE d.venta_id=v.id ORDER BY d.id LIMIT 1) producto,
      (SELECT COUNT(*) FROM venta_detalle WHERE venta_id=v.id) items
      FROM ventas v LEFT JOIN clientes c ON c.id=v.cliente_id ORDER BY v.fecha DESC, v.id DESC LIMIT 6`);

    const costos = verCostos(req.user);
    if (!costos) { // sin permiso: no se expone utilidad ni valor a costo
      [hoy, ayer, mes, mesAnt].forEach(o => { o.utilidad = 0; });
      inv.valorCosto = 0;
      ventasDias.forEach(v => { v.utilidad = 0; });
      topProductos.forEach(t => { t.utilidad = 0; });
    }
    res.json({
      permisos: { costos },
      kpis: {
        ventasHoy: hoy.ventas, ventasAyer: ayer.ventas, ticketsHoy: hoy.tickets, ticketsAyer: ayer.tickets,
        utilidadHoy: hoy.utilidad, utilidadAyer: ayer.utilidad, ticketPromedio: hoy.tickets ? hoy.ventas / hoy.tickets : 0, devolucionesHoy: hoy.devoluciones, devolucionesMes: mes.devoluciones,
        ventasMes: mes.ventas, ventasMesAnterior: mesAnt.ventas, utilidadMes: mes.utilidad, ticketsMes: mes.tickets,
        gastosMes: gastosMes.t, cotizacionesPend: cotiz.n, cotizacionesMonto: cotiz.t,
        porCobrar: cart.total, clientesDeuda: cart.clientes,
        vencidos: Number(venc.vencidos), porVencer: Number(venc.porVencer), productos: inv.total, agotados: Number(inv.agotados), stockBajo: Number(inv.bajos),
        valorInventarioCosto: inv.valorCosto, valorInventarioVenta: inv.valorVenta,
      },
      porVencerLista, ventasDias, heat, porCategoria, topProductos, stockCritico,
      cartera: { vigente: cart.vigente, d30: cart.d30, d60: cart.d60, d90: cart.d90 },
      metodos: metodosNeto, entregas, ultimas,
    });
  } catch (e) { next(e); }
});
module.exports = router;
