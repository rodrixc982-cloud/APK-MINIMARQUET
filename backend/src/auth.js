const jwt = require('jsonwebtoken');
const secret = process.env.JWT_SECRET || 'dev_secret';

const sign = (u) => jwt.sign({ id: u.id, usuario: u.usuario, rol: u.rol }, secret, { expiresIn: '12h' });

function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No autenticado' });
  try { req.user = jwt.verify(token, secret); next(); }
  catch { res.status(401).json({ error: 'Sesión expirada' }); }
}
const requireAdmin = (req, res, next) =>
  req.user?.rol === 'Administrador' ? next() : res.status(403).json({ error: 'Solo el administrador puede realizar esta acción' });

module.exports = { sign, requireAuth, requireAdmin };
