// Datos de demostración para el minimarket (catálogo, clientes, ventas de 30 días)
const rnd = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
const pick = (arr) => arr[rnd(0, arr.length - 1)];
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dc = (b) => { let s = 0; for (let i = 0; i < 12; i++) s += Number(b[i]) * (i % 2 ? 3 : 1); return String((10 - (s % 10)) % 10); };
const ean = () => { const b = '775' + String(rnd(100000000, 999999999)); return b + dc(b); };

const CATS = [['Abarrotes','#D97706'],['Bebidas','#0EA5E9'],['Lácteos y huevos','#6366F1'],['Carnes y embutidos','#DC2626'],['Frutas y verduras','#16A34A'],
  ['Panadería','#B45309'],['Snacks y golosinas','#EC4899'],['Limpieza del hogar','#0891B2'],['Cuidado personal','#8B5CF6'],['Mascotas y otros','#64748B']];
const MARCAS = ['Alicorp', 'Gloria', 'Backus', 'Coca-Cola', 'Nestlé', 'Laive', 'Costeño', 'Sapolio', 'Marca propia'];
// [categoría, marca, nombre, unidad, compra, venta, pesable, vence en (días) o null]
const PRODUCTOS = [
  [1,3,'Arroz extra 5 kg','bolsa',17.5,21.9,0,400],[1,3,'Azúcar rubia 1 kg','kg',3.4,4.5,0,500],[1,1,'Aceite vegetal 1 L','und',8.2,10.9,0,300],
  [1,1,'Fideo spaghetti 500 g','und',2.2,3.2,0,420],[1,7,'Menestras lentejas 500 g','und',4.1,5.9,0,380],[1,1,'Atún en aceite 170 g','und',4.4,6.2,0,700],
  [1,5,'Leche evaporada 400 g','und',3.4,4.5,0,450],[1,7,'Sal de mesa 1 kg','und',1.1,1.8,0,900],[1,1,'Avena en hojuelas 500 g','und',3.6,5.2,0,300],
  [1,8,'Harina preparada 1 kg','und',3.9,5.5,0,320],[1,5,'Café instantáneo 100 g','und',9.5,13.9,0,500],[1,5,'Cocoa en polvo 200 g','und',5.2,7.5,0,450],
  [2,4,'Gaseosa cola 500 ml','und',1.9,2.8,0,240],[2,4,'Gaseosa cola 3 L','und',7.5,10.5,0,240],[2,3,'Cerveza rubia 355 ml','und',2.8,4.2,0,300],
  [2,7,'Agua mineral 625 ml','und',0.9,1.8,0,500],[2,4,'Jugo de naranja 1 L','und',3.6,5.5,0,180],[2,3,'Bebida rehidratante 500 ml','und',2.1,3.5,0,270],
  [2,5,'Néctar de durazno 1 L','und',3.1,4.6,0,200],[2,4,'Té helado limón 500 ml','und',1.8,2.9,0,220],
  [3,2,'Leche entera 1 L','und',3.9,5.2,0,25],[3,2,'Yogurt natural 1 L','und',5.5,7.8,0,18],[3,6,'Queso fresco 250 g','und',6.8,9.9,0,15],
  [3,6,'Mantequilla 200 g','und',6.4,8.9,0,60],[3,7,'Huevos pardos (docena)','doc',6.2,8.5,0,25],[3,2,'Yogurt de fresa 1 L','und',5.8,8.2,0,18],
  [4,9,'Pollo entero fresco','kg',8.9,12.5,1,3],[4,9,'Carne molida de res','kg',19.5,26.0,1,3],[4,6,'Hot dog x10','pack',6.9,9.9,0,40],
  [4,6,'Jamón inglés 250 g','und',7.4,10.9,0,30],[4,9,'Chuleta de cerdo','kg',16.5,22.0,1,3],
  [5,9,'Plátano de seda','kg',2.3,3.8,1,6],[5,9,'Tomate italiano','kg',2.1,3.5,1,7],[5,9,'Cebolla roja','kg',1.6,2.8,1,20],
  [5,9,'Papa blanca','kg',1.4,2.4,1,30],[5,9,'Limón','kg',3.2,5.0,1,15],[5,9,'Manzana delicia','kg',4.1,6.5,1,18],[5,9,'Palta fuerte','kg',7.0,10.5,1,6],
  [6,9,'Pan francés (unidad)','und',0.2,0.4,0,2],[6,9,'Pan de molde blanco','und',4.4,6.5,0,8],[6,9,'Keke de vainilla','und',2.4,3.9,0,12],
  [7,5,'Galletas de soda x6','pack',2.5,3.9,0,200],[7,5,'Chocolate de leche 100 g','und',3.4,5.2,0,300],[7,9,'Papitas fritas 180 g','und',2.9,4.5,0,150],
  [7,9,'Caramelos masticables x20','bolsa',1.6,2.8,0,400],[7,5,'Barra de cereal','und',1.3,2.2,0,200],
  [8,8,'Detergente en polvo 800 g','und',8.9,12.5,0,700],[8,8,'Lejía 1 L','und',2.8,4.2,0,500],[8,8,'Lavavajilla 500 g','und',3.6,5.5,0,700],
  [8,8,'Papel higiénico x4','pack',5.9,8.4,0,900],[8,8,'Esponja de cocina x3','pack',1.9,3.2,0,900],[8,8,'Suavizante 900 ml','und',6.6,9.5,0,700],
  [9,1,'Shampoo 400 ml','und',9.4,13.9,0,600],[9,1,'Jabón de tocador x3','pack',4.2,6.5,0,800],[9,1,'Pasta dental 100 g','und',3.9,5.9,0,700],
  [9,1,'Desodorante roll-on','und',6.4,9.5,0,700],[9,1,'Toallas higiénicas x10','pack',3.6,5.5,0,900],
  [10,9,'Alimento para perro 1 kg','kg',8.5,12.9,0,300],[10,9,'Pilas AA x4','pack',6.5,9.9,0,900],[10,9,'Fósforos x10 cajas','pack',2.4,3.9,0,900],
];
const CLIENTES = [['María Fernanda Quispe','persona'],['Carlos Mendoza Ruiz','persona'],['Restaurante El Sabor Criollo S.A.C.','empresa'],['Andrea Flores','persona'],
  ['Pollería Don Pepe E.I.R.L.','empresa'],['Lucía Torres','persona'],['Colegio San Martín','empresa'],['Sofía Castillo','persona'],
  ['Jorge Salazar','persona'],['Bodega Los Andes (mayorista)','mayorista']];

async function sembrarCatalogo(conn) {
  for (const [nm, c] of CATS) await conn.query('INSERT INTO categorias (nombre,color) VALUES (?,?)', [nm, c]);
  for (const m of MARCAS) await conn.query('INSERT INTO marcas (nombre) VALUES (?)', [m]);
  await conn.query(`INSERT INTO proveedores (nombre,ruc,contacto,telefono) VALUES
    ('Distribuidora Andina S.A.C.','20555111222','Rosa Quispe','987654321'),('Lácteos del Valle E.I.R.L.','20444333111','Elena Soto','986543210'),
    ('Agro Mercado Lima S.A.C.','20333222111','Marco Díaz','985432109'),('Bebidas y Más S.A.C.','20222111000','Carla Núñez','984321098')`);
  const skus = []; let cod = 1;
  for (const [c, m, nombre, unidad, pc, pv, pes, venc] of PRODUCTOS) {
    const r = Math.random();
    const stock = r < 0.06 ? 0 : r < 0.18 ? rnd(1, 4) : pes ? rnd(15, 80) : rnd(12, 120);
    const vence = venc ? ymd(new Date(Date.now() + (venc <= 30 && Math.random() < 0.4 ? rnd(2, 12) : venc) * 864e5)) : null;
    const [ins] = await conn.query(`INSERT INTO productos (categoria_id,marca_id,proveedor_id,codigo,codigo_barras,nombre,unidad,precio_compra,precio_venta,precio_mayorista,
      stock,stock_minimo,ubicacion,pesable,fecha_vencimiento) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [c, m, rnd(1, 4), 'MM' + String(1000 + cod), pes ? null : ean(), nombre, unidad, pc, pv, +(pv * 0.93).toFixed(2), stock, pes ? 10 : 12,
        pick(['A', 'B', 'C', 'D']) + '-' + String(rnd(1, 10)).padStart(2, '0'), pes, vence]);
    cod++; skus.push({ id: ins.insertId, precio: pv, costo: pc });
  }
  return skus;
}

async function sembrarVentas(conn, skus) {
  for (const [nm, t] of CLIENTES) await conn.query('INSERT INTO clientes (nombre,tipo,documento,telefono,limite_credito) VALUES (?,?,?,?,?)',
    [nm, t, t === 'persona' ? String(rnd(10000000, 79999999)) : '20' + rnd(100000000, 999999999), '9' + rnd(10000000, 99999999), t === 'persona' ? 0 : pick([2000, 5000, 10000])]);
  for (let d = 0; d < 30; d++)
    await conn.query('INSERT INTO gastos (concepto,categoria,monto,fecha) VALUES (?,?,?,DATE_SUB(CURDATE(),INTERVAL ? DAY))',
      [pick(['Servicio de luz', 'Alquiler de local', 'Agua y desagüe', 'Bolsas y empaques', 'Limpieza', 'Transporte de mercadería']), pick(['Operativo', 'Servicios', 'Logística']), rnd(30, 260), d]);

  // Más movimiento por la tarde-noche (16-20 h); viernes, sábado y domingo fuertes
  const horas = [8, 9, 10, 11, 12, 13, 17, 18, 18, 19, 19, 19, 20, 20, 21];
  let seq = 1; const credito = [];
  for (let d = 29; d >= 0; d--) {
    const dow = new Date(Date.now() - d * 864e5).getDay();
    const cant = dow === 0 ? rnd(26, 38) : dow === 6 ? rnd(34, 48) : dow === 5 ? rnd(28, 40) : rnd(18, 30);
    for (let k = 0; k < cant; k++) {
      const items = []; let total = 0;
      for (let i = rnd(2, 6); i > 0; i--) {
        const sk = skus[rnd(0, skus.length - 1)], q = rnd(1, 2);
        items.push([sk.id, q, sk.precio, sk.costo]); total += q * sk.precio;
      }
      total = +total.toFixed(2);
      const imp = +(total - total / 1.18).toFixed(2);
      const esCred = Math.random() < 0.06; const cli = esCred || Math.random() < 0.4 ? rnd(1, CLIENTES.length) : null;
      const metodo = esCred ? 'credito' : pick(['efectivo', 'efectivo', 'tarjeta', 'tarjeta', 'yape_plin', 'yape_plin', 'transferencia']);
      const [r] = await conn.query(
        `INSERT INTO ventas (numero,comprobante,cliente_id,usuario_id,subtotal,impuesto,total,metodo_pago,condicion,entrega,estado,fecha)
         VALUES (?,?,?,1,?,?,?,?,?,?,?,DATE_ADD(DATE_SUB(CURDATE(),INTERVAL ? DAY),INTERVAL ? MINUTE))`,
        ['V-' + String(seq++).padStart(5, '0'), pick(['ticket', 'boleta', 'boleta', 'factura']), cli, +(total - imp).toFixed(2), imp, total, metodo,
          esCred ? 'credito' : 'contado', pick(['mostrador', 'mostrador', 'mostrador', 'delivery', 'recojo']), esCred ? 'pendiente' : 'pagada', d, pick(horas) * 60 + rnd(0, 59)]);
      for (const [pid, q, pr, co] of items) await conn.query('INSERT INTO venta_detalle (venta_id,producto_id,cantidad,precio,costo) VALUES (?,?,?,?,?)', [r.insertId, pid, q, pr, co]);
      if (esCred) credito.push([r.insertId, cli, total, d]);
    }
  }
  for (const [vid, cli, monto, d] of credito) {
    const emi = new Date(Date.now() - d * 864e5), ven = new Date(emi.getTime() + 30 * 864e5);
    const pagado = Math.random() < 0.3 ? +(monto * 0.5).toFixed(2) : 0;
    await conn.query('INSERT INTO cuentas_cobrar (venta_id,cliente_id,monto,saldo,emision,vencimiento,estado) VALUES (?,?,?,?,?,?,?)',
      [vid, cli, monto, +(monto - pagado).toFixed(2), ymd(emi), ymd(ven), pagado ? 'parcial' : 'pendiente']);
  }
  for (let i = 0; i < 6; i++)
    await conn.query('INSERT INTO cotizaciones (numero,cliente_id,total,validez,estado,nota) VALUES (?,?,?,DATE_ADD(CURDATE(),INTERVAL ? DAY),?,?)',
      ['COT-' + String(i + 1).padStart(4, '0'), rnd(1, CLIENTES.length), rnd(300, 4500), rnd(3, 20), pick(['pendiente', 'pendiente', 'aprobada']), pick(['Pedido para evento', 'Compra por mayor', 'Abastecimiento mensual'])]);
}

async function sembrarPromociones(conn) {
  const ins = (n, t, v, cat, mar, min, d1, d2, cup) => conn.query('INSERT INTO promociones (nombre,tipo,valor,categoria_id,marca_id,min_compra,desde,hasta,cupon) VALUES (?,?,?,?,?,?,?,?,?)', [n, t, v, cat, mar, min, d1, d2, cup]);
  await ins('2x1 en gaseosas 500 ml', '2x1', 0, 2, null, 0, null, null, null);
  await ins('Lácteos -15% por la semana', 'porcentaje', 15, 3, null, 0, null, null, null);
  await ins('S/ 10 de descuento en compras desde S/ 150', 'monto', 10, null, null, 150, null, null, null);
  await ins('Cupón de bienvenida 10%', 'porcentaje', 10, null, null, 0, null, null, 'BIENVENIDA10');
  await ins('Cyber Minimarket 20%', 'porcentaje', 20, null, null, 0, new Date(Date.now() + 25 * 864e5).toISOString().slice(0, 10), new Date(Date.now() + 28 * 864e5).toISOString().slice(0, 10), null);
}


async function sembrarDemo(conn) { const skus = await sembrarCatalogo(conn); await sembrarVentas(conn, skus); await sembrarPromociones(conn); }
module.exports = { sembrarDemo };
