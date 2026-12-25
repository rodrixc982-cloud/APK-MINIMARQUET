require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { requireAuth } = require('./auth');

const app = express();
app.use(cors());
app.use(express.json({ limit: '200mb' }));

app.get('/api/ping', (_, res) => res.json({ ok: true }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/empresa', require('./routes/empresa'));
app.use('/api/dashboard', requireAuth, require('./routes/dashboard'));
app.use('/api/catalogo', requireAuth, require('./routes/catalogo'));
app.use('/api/pos', requireAuth, require('./routes/pos'));
app.use('/api/cobranzas', requireAuth, require('./routes/cobranzas'));
app.use('/api/inventario', requireAuth, require('./routes/inventario'));
app.use('/api/compras', requireAuth, require('./routes/compras'));
app.use('/api/promociones', requireAuth, require('./routes/promociones'));
app.use('/api/devoluciones', requireAuth, require('./routes/devoluciones'));
app.use('/api/reposicion', requireAuth, require('./routes/reposicion'));
app.use('/api/caja', requireAuth, require('./routes/caja'));
app.use('/api/cotizaciones', requireAuth, require('./routes/cotizaciones'));
app.use('/api/reportes', requireAuth, require('./routes/reportes'));
app.use('/api/crud', requireAuth, require('./routes/crud'));
app.use('/api/usuarios', requireAuth, require('./routes/usuarios'));
app.use('/api/backup', requireAuth, require('./routes/backup'));

// Sirve la versión web de la app (carpeta backend/public) desde el mismo servidor
const fs = require('fs');
const path = require('path');
const pub = path.join(__dirname, '..', 'public');
if (fs.existsSync(path.join(pub, 'index.html'))) {
  app.use(express.static(pub));
  app.get(/^\/(?!api).*/, (req, res) => res.sendFile(path.join(pub, 'index.html')));
}

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: err.message || 'Error interno' });
});

const port = process.env.PORT || 4750;
app.listen(port, '0.0.0.0', () => console.log(`API Minimarket lista en http://0.0.0.0:${port}`));
