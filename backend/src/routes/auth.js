const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { pool } = require('../db');
const { sign, requireAuth } = require('../auth');

router.post('/login', async (req, res, next) => {
  try {
    const { usuario, password } = req.body || {};
    if (!usuario || !password) return res.status(400).json({ error: 'Ingrese usuario y contraseña' });
    const [rows] = await pool.query(
      `SELECT u.*, r.nombre AS rol FROM usuarios u JOIN roles r ON r.id=u.rol_id WHERE u.usuario=? LIMIT 1`, [usuario]);
    const u = rows[0];
    if (!u || !u.activo || !(await bcrypt.compare(password, u.password_hash)))
      return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
    await pool.query('UPDATE usuarios SET ultimo_acceso=NOW() WHERE id=?', [u.id]);
    res.json({ token: sign(u), user: { id: u.id, nombre: u.nombre, usuario: u.usuario, email: u.email, rol: u.rol } });
  } catch (e) { next(e); }
});

router.get('/me', requireAuth, (req, res) => res.json(req.user));
module.exports = router;
