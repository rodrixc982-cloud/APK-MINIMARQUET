# App Minimarket (React Native + Expo + TypeScript + MySQL)

```
app_minimarket/
├── database/schema.sql      Esquema MySQL (base: apps_minimarket)
├── backend/                 API Node.js + Express (puerto 4750)
└── mobile/                  App Expo / React Native / TypeScript
```

## 1. Base de datos y API (Node 18+, MySQL en localhost:3306, usuario root)
```bash
cd backend
npm install
npm run setup      # crea apps_minimarket, tablas, usuario admin y datos demo (30 días de ventas)
npm start          # API en http://localhost:4750
```
Base limpia sin datos demo: `node src/setup.js --sin-demo`. Si root tiene contraseña, edite `backend/.env` (copie `.env.example`).

**Usuario inicial:** `admin` / `admin123`

## 2. App móvil
```bash
cd mobile
npm install
npx expo install --fix
npx expo start     # w = web, a = Android, o escanee el QR con Expo Go
```
Emulador Android: API en `http://10.0.2.2:4750`. Celular real: en el login, "Configurar servidor" → `http://IP-DE-SU-PC:4750`.

## Fase 1 (esta entrega)
- Login con identidad del negocio (logo y nombre desde la configuración de empresa).
- Dashboard: banner con ilustración del minimarket, KPI, ventas vs utilidad, mapa de calor día×hora, categorías, medidores de stock, cartera, medios de pago.
- Menú vertical con todos los módulos, filtrado por rol (Administrador, Vendedor, Almacenero, Cajero).
- Configuración de empresa: datos, logo, moneda, separadores de decimales y miles, impuestos, alerta de stock.
- Copia de seguridad, restauración y reinicio para una empresa nueva.
- Productos (con vencimiento, lote y venta por peso), Categorías, Marcas, Clientes, Proveedores, Gastos, Cotizaciones, Promociones, Stock/kardex, Compras, Caja, Cuentas por cobrar, Reportes, Punto de venta y Usuarios.

> Esta base se generó a partir de la arquitectura de las otras apps del taller. Aún no se ha ejecutado contra MySQL: tras `npm run setup` revise el flujo completo y reporte cualquier ajuste.

## Fase 2
- **Compras con lote y vencimiento:** cada línea admite lote y fecha de vencimiento; el producto conserva el vencimiento más próximo con stock.
- **Devoluciones de clientes:** parcial o total sobre una venta; reingresa al stock o se registra como merma (dañado/vencido), descuenta la caja (efectivo) o la cuenta por cobrar (venta al crédito) y se resta de ventas, utilidad y reportes.
- **Ticket imprimible** de 80 mm desde el punto de venta y el historial de ventas.
- **Al actualizar:** detenga el API, ejecute `npm run setup` en `backend` (crea las tablas nuevas y agrega columnas sin borrar datos) y luego `npm start`.
- **Reposición sugerida:** lista de productos agotados, bajo el mínimo o que se agotan en menos de 7 días, agrupados por proveedor. La cantidad sugerida cubre los días de venta elegidos (7, 15 o 30) más el stock mínimo; se puede editar y compartir o imprimir el pedido.
- **Reposición → Compras:** el botón "Registrar compra de este pedido" abre Compras con el proveedor y los productos ya cargados.
- **Permisos finos:** solo Administrador y Almacenero ven precios de compra, utilidad y valor a costo. Para Vendedor y Cajero el servidor devuelve esos datos en cero y el dashboard muestra ventas realizadas e inventario a precio de venta.
