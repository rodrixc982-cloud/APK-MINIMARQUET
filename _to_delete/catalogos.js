// Tallas y colores iniciales (se siembran una sola vez si las tablas están vacías)
const TALLAS = [
  ['ropa', ['XS', 'S', 'M', 'L', 'XL', 'XXL']],
  ['numerica', ['26', '28', '30', '32', '34', '36', '38']],
  ['calzado', ['35', '36', '37', '38', '39', '40', '41', '42', '43', '44']],
  ['infantil', ['2', '4', '6', '8', '10', '12', '14']],
  ['unica', ['Única']],
];
const COLORES = [['Blanco', '#FFFFFF'], ['Negro', '#1F1F1F'], ['Gris', '#9AA0A6'], ['Azul', '#2F6FBF'], ['Azul oscuro', '#1B2A4A'], ['Celeste', '#8CC4EC'],
  ['Rojo', '#D13B3B'], ['Vino', '#6D1F34'], ['Rosa', '#F08DA8'], ['Palo rosa', '#E8C4C4'], ['Verde', '#3E9B5F'], ['Verde oliva', '#6B7B3A'], ['Amarillo', '#F2C94C'],
  ['Mostaza', '#D9A432'], ['Naranja', '#EF7D32'], ['Beige', '#D8C3A5'], ['Marrón', '#7B5036'], ['Morado', '#7B4FB5'], ['Crudo', '#F1EBDD'], ['Camel', '#B98A5E']];

async function sembrarCatalogos(conn) {
  const [[{ n }]] = await conn.query('SELECT COUNT(*) n FROM tallas');
  if (n === 0) for (const [grupo, noms] of TALLAS) for (let i = 0; i < noms.length; i++) await conn.query('INSERT INTO tallas (nombre,grupo,orden) VALUES (?,?,?)', [noms[i], grupo, i]).catch(() => {});
  const [[{ m }]] = await conn.query('SELECT COUNT(*) m FROM colores');
  if (m === 0) for (const [nm, hex] of COLORES) await conn.query('INSERT INTO colores (nombre,hex) VALUES (?,?)', [nm, hex]);
}
module.exports = { sembrarCatalogos };
