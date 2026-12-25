// Vista previa de promociones para el carrito del punto de venta
const router = require('express').Router();
const { pool } = require('../db');
const { calcularPromo } = require('../promos');

router.post('/calcular', async (req, res, next) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    res.json(await calcularPromo(pool, items, req.body?.cupon));
  } catch (e) { next(e); }
});
module.exports = router;
