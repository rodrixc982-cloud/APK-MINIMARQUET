-- Base de datos del sistema de Minimarket
CREATE DATABASE IF NOT EXISTS apps_minimarket CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE apps_minimarket;
SET FOREIGN_KEY_CHECKS=0;

CREATE TABLE IF NOT EXISTS roles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(50) NOT NULL UNIQUE,
  descripcion VARCHAR(150)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS usuarios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(120) NOT NULL,
  usuario VARCHAR(50) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  email VARCHAR(120),
  rol_id INT NOT NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  ultimo_acceso DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (rol_id) REFERENCES roles(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS empresa (
  id INT PRIMARY KEY DEFAULT 1,
  razon_social VARCHAR(160) NOT NULL DEFAULT 'Mi Minimarket S.A.C.',
  nombre_comercial VARCHAR(120) NOT NULL DEFAULT 'Mi Minimarket',
  ruc VARCHAR(20),
  direccion VARCHAR(200),
  telefono VARCHAR(30),
  email VARCHAR(120),
  web VARCHAR(120),
  logo LONGTEXT,
  moneda_codigo VARCHAR(5) NOT NULL DEFAULT 'PEN',
  moneda_simbolo VARCHAR(6) NOT NULL DEFAULT 'S/',
  simbolo_posicion ENUM('antes','despues') NOT NULL DEFAULT 'antes',
  decimales TINYINT NOT NULL DEFAULT 2,
  sep_decimal CHAR(1) NOT NULL DEFAULT '.',
  sep_miles CHAR(1) NOT NULL DEFAULT ',',
  impuesto_nombre VARCHAR(20) NOT NULL DEFAULT 'IGV',
  impuesto_porcentaje DECIMAL(5,2) NOT NULL DEFAULT 18.00,
  precios_incluyen_impuesto TINYINT(1) NOT NULL DEFAULT 1,
  propina_porcentaje DECIMAL(5,2) NOT NULL DEFAULT 0,
  zona_horaria VARCHAR(50) NOT NULL DEFAULT 'America/Lima',
  formato_fecha VARCHAR(20) NOT NULL DEFAULT 'DD/MM/YYYY',
  pie_ticket VARCHAR(250) DEFAULT '¡Gracias por su compra! Conserve su comprobante. Vuelva pronto.',
  stock_minimo_alerta INT NOT NULL DEFAULT 5,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS categorias (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(80) NOT NULL,
  color VARCHAR(9) DEFAULT '#16A34A',
  icono VARCHAR(40) DEFAULT 'basket',
  activo TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS marcas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(80) NOT NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS proveedores (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(150) NOT NULL,
  ruc VARCHAR(20),
  contacto VARCHAR(100),
  telefono VARCHAR(30),
  email VARCHAR(120),
  direccion VARCHAR(200),
  activo TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS productos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  categoria_id INT NULL,
  marca_id INT NULL,
  proveedor_id INT NULL,
  codigo VARCHAR(40),
  codigo_barras VARCHAR(40),
  nombre VARCHAR(160) NOT NULL,
  fecha_vencimiento DATE NULL,
  lote VARCHAR(30) NULL,
  pesable TINYINT(1) NOT NULL DEFAULT 0,
  descripcion VARCHAR(300),
  unidad VARCHAR(12) NOT NULL DEFAULT 'und',
  precio_compra DECIMAL(12,2) NOT NULL DEFAULT 0,
  precio_venta DECIMAL(12,2) NOT NULL DEFAULT 0,
  precio_mayorista DECIMAL(12,2) NULL,
  stock DECIMAL(12,2) NOT NULL DEFAULT 0,
  stock_minimo DECIMAL(12,2) NOT NULL DEFAULT 5,
  ubicacion VARCHAR(40),
  imagen LONGTEXT NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (categoria_id) REFERENCES categorias(id) ON DELETE SET NULL,
  FOREIGN KEY (marca_id) REFERENCES marcas(id) ON DELETE SET NULL,
  FOREIGN KEY (proveedor_id) REFERENCES proveedores(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS clientes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(150) NOT NULL,
  tipo ENUM('persona','empresa','mayorista') NOT NULL DEFAULT 'persona',
  documento VARCHAR(20),
  telefono VARCHAR(30),
  email VARCHAR(120),
  direccion VARCHAR(200),
  limite_credito DECIMAL(12,2) NOT NULL DEFAULT 0,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ventas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  numero VARCHAR(20) NOT NULL,
  comprobante ENUM('ticket','boleta','factura') NOT NULL DEFAULT 'ticket',
  cliente_id INT NULL,
  usuario_id INT NULL,
  subtotal DECIMAL(12,2) NOT NULL DEFAULT 0,
  descuento DECIMAL(12,2) NOT NULL DEFAULT 0,
  impuesto DECIMAL(12,2) NOT NULL DEFAULT 0,
  total DECIMAL(12,2) NOT NULL DEFAULT 0,
  metodo_pago ENUM('efectivo','tarjeta','yape_plin','transferencia','credito') NULL,
  condicion ENUM('contado','credito') NOT NULL DEFAULT 'contado',
  entrega ENUM('mostrador','delivery','recojo') NOT NULL DEFAULT 'mostrador',
  estado ENUM('pagada','pendiente','anulada') NOT NULL DEFAULT 'pagada',
  fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (fecha), INDEX (estado),
  FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS venta_detalle (
  id INT AUTO_INCREMENT PRIMARY KEY,
  venta_id INT NOT NULL,
  producto_id INT NOT NULL,
  cantidad DECIMAL(12,2) NOT NULL,
  precio DECIMAL(12,2) NOT NULL,
  costo DECIMAL(12,2) NOT NULL DEFAULT 0,
  FOREIGN KEY (venta_id) REFERENCES ventas(id) ON DELETE CASCADE,
  FOREIGN KEY (producto_id) REFERENCES productos(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS cuentas_cobrar (
  id INT AUTO_INCREMENT PRIMARY KEY,
  venta_id INT NULL,
  cliente_id INT NOT NULL,
  monto DECIMAL(12,2) NOT NULL,
  saldo DECIMAL(12,2) NOT NULL,
  emision DATE NOT NULL,
  vencimiento DATE NOT NULL,
  estado ENUM('pendiente','parcial','pagada') NOT NULL DEFAULT 'pendiente',
  FOREIGN KEY (cliente_id) REFERENCES clientes(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS cotizaciones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  numero VARCHAR(20) NOT NULL,
  cliente_id INT NULL,
  total DECIMAL(12,2) NOT NULL DEFAULT 0,
  validez DATE NULL,
  estado ENUM('pendiente','aprobada','rechazada','vencida') NOT NULL DEFAULT 'pendiente',
  nota VARCHAR(250),
  fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS cobros (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cuenta_id INT NOT NULL,
  monto DECIMAL(12,2) NOT NULL,
  metodo ENUM('efectivo','tarjeta','yape_plin','transferencia') NOT NULL DEFAULT 'efectivo',
  usuario_id INT NULL,
  fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (cuenta_id) REFERENCES cuentas_cobrar(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS cotizacion_detalle (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cotizacion_id INT NOT NULL,
  producto_id INT NOT NULL,
  cantidad DECIMAL(12,2) NOT NULL,
  precio DECIMAL(12,2) NOT NULL,
  FOREIGN KEY (cotizacion_id) REFERENCES cotizaciones(id) ON DELETE CASCADE,
  FOREIGN KEY (producto_id) REFERENCES productos(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS compras (
  id INT AUTO_INCREMENT PRIMARY KEY,
  proveedor_id INT NULL,
  documento VARCHAR(40),
  total DECIMAL(12,2) NOT NULL DEFAULT 0,
  estado ENUM('pendiente','recibida','anulada') NOT NULL DEFAULT 'recibida',
  fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (proveedor_id) REFERENCES proveedores(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS compra_detalle (
  id INT AUTO_INCREMENT PRIMARY KEY,
  compra_id INT NOT NULL,
  producto_id INT NOT NULL,
  cantidad DECIMAL(12,2) NOT NULL,
  costo DECIMAL(12,2) NOT NULL,
  lote VARCHAR(30) NULL,
  fecha_vencimiento DATE NULL,
  FOREIGN KEY (compra_id) REFERENCES compras(id) ON DELETE CASCADE,
  FOREIGN KEY (producto_id) REFERENCES productos(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS movimientos_stock (
  id INT AUTO_INCREMENT PRIMARY KEY,
  producto_id INT NOT NULL,
  tipo ENUM('entrada','salida','ajuste') NOT NULL,
  cantidad DECIMAL(12,2) NOT NULL,
  motivo VARCHAR(120),
  usuario_id INT NULL,
  fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (producto_id) REFERENCES productos(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS cajas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NULL,
  apertura DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cierre DATETIME NULL,
  monto_inicial DECIMAL(12,2) NOT NULL DEFAULT 0,
  monto_final DECIMAL(12,2) NULL,
  monto_esperado DECIMAL(12,2) NULL,
  diferencia DECIMAL(12,2) NULL,
  observacion VARCHAR(200) NULL,
  estado ENUM('abierta','cerrada') NOT NULL DEFAULT 'abierta'
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS caja_movimientos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  caja_id INT NOT NULL,
  tipo ENUM('ingreso','egreso') NOT NULL,
  concepto VARCHAR(160) NOT NULL,
  monto DECIMAL(12,2) NOT NULL,
  fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (caja_id) REFERENCES cajas(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS gastos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  concepto VARCHAR(160) NOT NULL,
  categoria VARCHAR(60),
  monto DECIMAL(12,2) NOT NULL,
  fecha DATE NOT NULL
) ENGINE=InnoDB;

-- Promociones y descuentos (se aplican en el punto de venta; con 'cupon' solo si el cliente presenta el código)
CREATE TABLE IF NOT EXISTS promociones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL,
  tipo ENUM('porcentaje','monto','2x1','3x2') NOT NULL DEFAULT 'porcentaje',
  valor DECIMAL(12,2) NOT NULL DEFAULT 0,
  categoria_id INT NULL,
  marca_id INT NULL,
  min_compra DECIMAL(12,2) NOT NULL DEFAULT 0,
  desde DATE NULL,
  hasta DATE NULL,
  cupon VARCHAR(30) NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (categoria_id) REFERENCES categorias(id) ON DELETE SET NULL,
  FOREIGN KEY (marca_id) REFERENCES marcas(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS promocion_usos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  promocion_id INT NOT NULL,
  venta_id INT NOT NULL,
  monto DECIMAL(12,2) NOT NULL,
  FOREIGN KEY (promocion_id) REFERENCES promociones(id) ON DELETE CASCADE,
  FOREIGN KEY (venta_id) REFERENCES ventas(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Devoluciones de clientes sobre una venta (con o sin reingreso al stock)
CREATE TABLE IF NOT EXISTS devoluciones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  numero VARCHAR(20) NOT NULL,
  venta_id INT NOT NULL,
  cliente_id INT NULL,
  usuario_id INT NULL,
  motivo VARCHAR(80) NOT NULL,
  nota VARCHAR(250),
  total DECIMAL(12,2) NOT NULL DEFAULT 0,
  metodo ENUM('efectivo','tarjeta','yape_plin','transferencia','cuenta') NOT NULL DEFAULT 'efectivo',
  fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (venta_id), INDEX (fecha),
  FOREIGN KEY (venta_id) REFERENCES ventas(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS devolucion_detalle (
  id INT AUTO_INCREMENT PRIMARY KEY,
  devolucion_id INT NOT NULL,
  producto_id INT NOT NULL,
  cantidad DECIMAL(12,2) NOT NULL,
  precio DECIMAL(12,2) NOT NULL,
  costo DECIMAL(12,2) NOT NULL DEFAULT 0,
  merma TINYINT(1) NOT NULL DEFAULT 0,
  FOREIGN KEY (devolucion_id) REFERENCES devoluciones(id) ON DELETE CASCADE,
  FOREIGN KEY (producto_id) REFERENCES productos(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS backups_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  archivo VARCHAR(200) NOT NULL,
  tamano BIGINT DEFAULT 0,
  tipo ENUM('manual','restauracion','reset') NOT NULL DEFAULT 'manual',
  usuario VARCHAR(60),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

SET FOREIGN_KEY_CHECKS=1;
