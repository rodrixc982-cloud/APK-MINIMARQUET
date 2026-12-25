// Movimientos de venta por producto: producto_id, fecha, cantidad, total, utilidad.
// f = factor de impuesto (1 + IGV si los precios lo incluyen)
const MOV = (f) => `
  SELECT d.producto_id, v.fecha, d.cantidad, d.cantidad*d.precio total, d.cantidad*(d.precio/${f}-d.costo) utilidad
    FROM venta_detalle d JOIN ventas v ON v.id=d.venta_id WHERE v.estado<>'anulada'
  UNION ALL
  SELECT dd.producto_id, x.fecha, -dd.cantidad, -dd.cantidad*dd.precio, -(dd.cantidad*dd.precio/${f}) + IF(dd.merma=0, dd.cantidad*dd.costo, 0)
    FROM devolucion_detalle dd JOIN devoluciones x ON x.id=dd.devolucion_id`;
module.exports = { MOV };
