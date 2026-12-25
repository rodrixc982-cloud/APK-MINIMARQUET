// Crea la base apps_minimarket, las tablas y datos iniciales (con datos demo para el dashboard)
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const { base, dbName } = require('./db');
const { sembrarDemo } = require('./demo');

const DEMO = !process.argv.includes('--sin-demo');

(async () => {
  const conn = await mysql.createConnection({ ...base, multipleStatements: true, charset: 'utf8mb4' });
  console.log('› Creando base de datos y tablas...');
  await conn.query(fs.readFileSync(path.join(__dirname, '..', '..', 'database', 'schema.sql'), 'utf8'));
  await conn.query(`USE \`${dbName}\``);

  // Migraciones para bases creadas con versiones anteriores
  const addCol = async (tabla, col, def) => {
    const [r] = await conn.query('SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? AND COLUMN_NAME=?', [dbName, tabla, col]);
    if (!r.length) { await conn.query(`ALTER TABLE \`${tabla}\` ADD COLUMN \`${col}\` ${def}`); console.log(`  + ${tabla}.${col}`); }
  };
  await addCol('compra_detalle', 'lote', 'VARCHAR(30) NULL');
  await addCol('compra_detalle', 'fecha_vencimiento', 'DATE NULL');

  const [[{ n }]] = await conn.query('SELECT COUNT(*) n FROM roles');
  if (n > 0) { console.log('✔ La base ya tenía datos. No se vuelve a sembrar.'); return conn.end(); }

  console.log('› Insertando datos iniciales...');
  await conn.query(`INSERT INTO roles (nombre,descripcion) VALUES
    ('Administrador','Acceso total'),('Vendedor','Ventas y clientes'),('Almacenero','Inventario y compras'),('Cajero','Caja y cobranzas')`);
  const hash = await bcrypt.hash('admin123', 10);
  await conn.query(`INSERT INTO usuarios (nombre,usuario,password_hash,email,rol_id) VALUES ('Administrador','admin',?, 'admin@minimarket.com',1)`, [hash]);
  await conn.query(`INSERT INTO empresa (id,razon_social,nombre_comercial,ruc,direccion,telefono,email) VALUES
    (1,'Minimarket Fresh Market S.A.C.','Fresh Market','20123456789','Av. Principal 456, Lima','(01) 555-4567','ventas@freshmarket.com')`);

  if (!DEMO) { console.log('✔ Listo (sin datos demo). Usuario: admin / admin123'); return conn.end(); }
  console.log('› Generando datos demo (30 días de ventas)...');
  await sembrarDemo(conn);
  console.log('✔ Listo. Usuario: admin  |  Contraseña: admin123');
  await conn.end();
})().catch(e => { console.error('✖ Error:', e.message); process.exit(1); });
