// Permisos finos por rol. Costos y utilidad solo los ven quienes administran o abastecen.
const VER_COSTOS = ['Administrador', 'Almacenero'];
const verCostos = (user) => VER_COSTOS.includes(user && user.rol);
module.exports = { verCostos };
