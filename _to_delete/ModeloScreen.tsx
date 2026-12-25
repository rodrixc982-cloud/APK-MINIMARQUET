import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { api } from '../api';
import { useEmpresa } from '../context/EmpresaContext';
import { useToast } from '../components/Toast';
import { Button, Card, Field, SectionHeader } from '../components/UI';
import { colors, display, displayBlack } from '../theme';

interface Opt { id: number; nombre: string }
interface Talla { id: number; nombre: string; grupo: string }
interface Color { id: number; nombre: string; hex: string }
const GRUPOS: Record<string, string> = { ropa: 'Ropa (XS–XXL)', numerica: 'Numéricas (pantalón)', calzado: 'Calzado', infantil: 'Infantil', unica: 'Talla única' };
const GENEROS: [string, string][] = [['mujer', 'Mujer'], ['hombre', 'Hombre'], ['unisex', 'Unisex'], ['nina', 'Niña'], ['nino', 'Niño']];
const UNIDADES = ['und', 'par', 'set', 'pack'];
const num = (v: string) => Number(String(v).replace(',', '.')) || 0;

function Pills({ options, value, onChange, allowEmpty }: { options: [string, string][]; value: string; onChange: (v: string) => void; allowEmpty?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
      {allowEmpty && <Pressable onPress={() => onChange('')} style={[s.pill, !value && s.pillOn]}><Text style={[s.pillTxt, !value && s.pillTxtOn]}>Ninguno</Text></Pressable>}
      {options.map(([k, l]) => <Pressable key={k} onPress={() => onChange(k)} style={[s.pill, value === k && s.pillOn]}><Text style={[s.pillTxt, value === k && s.pillTxtOn]}>{l}</Text></Pressable>)}
    </View>
  );
}
const Lab = ({ children }: { children: string }) => <Text style={s.lab}>{children}</Text>;

export default function ModeloScreen({ navigation }: any) {
  const { money } = useEmpresa();
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [tallas, setTallas] = useState<Talla[]>([]);
  const [colores, setColores] = useState<Color[]>([]);
  const [cats, setCats] = useState<Opt[]>([]);
  const [marcas, setMarcas] = useState<Opt[]>([]);
  const [provs, setProvs] = useState<Opt[]>([]);
  const [f, setF] = useState({ nombre: '', categoria_id: '', marca_id: '', proveedor_id: '', genero: 'unisex', temporada: '', material: '', unidad: 'und',
    precio_compra: '', precio_venta: '', precio_mayorista: '', stock_minimo: '3', ubicacion: '' });
  const [selT, setSelT] = useState<string[]>([]);
  const [selC, setSelC] = useState<string[]>([]);
  const [stock, setStock] = useState<Record<string, string>>({});
  const [rapido, setRapido] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF(p => ({ ...p, [k]: v }));

  useFocusEffect(useCallback(() => {
    Promise.all([api.get<Talla[]>('/catalogo/tallas'), api.get<Color[]>('/catalogo/colores'), api.get<Opt[]>('/catalogo/categorias'), api.get<Opt[]>('/catalogo/marcas'), api.get<Opt[]>('/catalogo/proveedores')])
      .then(([t, c, ca, m, p]) => { setTallas(t); setColores(c); setCats(ca); setMarcas(m); setProvs(p); })
      .catch(e => toast(e.message, 'error')).finally(() => setLoading(false));
  }, [toast]));

  const tallasSel = useMemo(() => tallas.filter((t, i, a) => selT.includes(t.nombre) && a.findIndex(x => x.nombre === t.nombre) === i), [tallas, selT]);
  const coloresSel = useMemo(() => colores.filter(c => selC.includes(c.nombre)), [colores, selC]);
  const total = tallasSel.length * coloresSel.length;
  const unidades = tallasSel.reduce((a, t) => a + coloresSel.reduce((b, c) => b + num(stock[`${t.nombre}|${c.nombre}`] || ''), 0), 0);
  const toggle = (arr: string[], set: (v: string[]) => void, v: string) => set(arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v]);
  const aplicarATodos = () => { const n = String(Math.max(num(rapido), 0)); const m: Record<string, string> = { ...stock }; tallasSel.forEach(t => coloresSel.forEach(c => { m[`${t.nombre}|${c.nombre}`] = n; })); setStock(m); };
  const margen = num(f.precio_venta) > 0 ? Math.round(((num(f.precio_venta) - num(f.precio_compra)) / num(f.precio_venta)) * 100) : 0;
  const listo = f.nombre.trim().length > 0 && num(f.precio_venta) > 0 && total > 0;

  const crear = async () => {
    setSaving(true);
    try {
      const variantes = tallasSel.flatMap(t => coloresSel.map(c => ({ talla: t.nombre, color: c.nombre, stock: num(stock[`${t.nombre}|${c.nombre}`] || '') })));
      const r = await api.post<{ creados: number; omitidos: number; unidades: number }>('/variantes/modelo', {
        ...f, categoria_id: f.categoria_id || null, marca_id: f.marca_id || null, proveedor_id: f.proveedor_id || null, variantes,
        precio_compra: num(f.precio_compra), precio_venta: num(f.precio_venta), precio_mayorista: f.precio_mayorista === '' ? null : num(f.precio_mayorista), stock_minimo: num(f.stock_minimo),
      });
      toast(`${r.creados} variantes creadas · ${r.unidades} unidades${r.omitidos ? ` · ${r.omitidos} ya existían` : ''}`);
      setF(p => ({ ...p, nombre: '', precio_compra: '', precio_venta: '', precio_mayorista: '' })); setSelT([]); setSelC([]); setStock({}); setRapido('');
      navigation?.navigate?.('Productos');
    } catch (e: any) { toast(e.message, 'error'); } finally { setSaving(false); }
  };

  if (loading) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator size="large" color={colors.primary} /></View>;

  const grupos = [...new Set(tallas.map(t => t.grupo))];
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <View style={{ width: '100%', maxWidth: 960, alignSelf: 'center', padding: 16, gap: 14 }}>
        <LinearGradient colors={[colors.navy, colors.navy2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.banner}>
          <View style={s.stripe} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={s.bIcon}><Ionicons name="grid" size={24} color={colors.brand} /></View>
            <View style={{ flex: 1 }}>
              <Text style={{ ...displayBlack, fontSize: 26, color: '#fff' }}>Modelos y variantes</Text>
              <Text style={{ color: '#CFE8DA', fontSize: 12.5 }}>Cree un modelo con todas sus tallas y colores en un solo paso</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
            {[[String(tallasSel.length), 'Tallas', 'resize'], [String(coloresSel.length), 'Colores', 'color-palette'], [String(total), 'Variantes', 'layers'], [String(unidades), 'Unidades', 'cube']].map(([v, l, ic]) => (
              <View key={l} style={s.stat}><Ionicons name={ic as any} size={14} color={colors.brand} /><Text style={{ ...display, fontSize: 20, color: '#fff' }}>{v}</Text><Text style={{ fontSize: 10.5, color: '#CFE8DA' }}>{l}</Text></View>
            ))}
          </View>
        </LinearGradient>

        <Card>
          <SectionHeader icon="shirt" title="1. Datos del modelo" />
          <Field label="Nombre del modelo *" value={f.nombre} onChangeText={set('nombre')} placeholder="Ej. Polo básico algodón" />
          <Lab>CATEGORÍA</Lab>
          <Pills allowEmpty options={cats.map(c => [String(c.id), c.nombre])} value={f.categoria_id} onChange={set('categoria_id')} />
          <Lab>MARCA</Lab>
          <Pills allowEmpty options={marcas.map(c => [String(c.id), c.nombre])} value={f.marca_id} onChange={set('marca_id')} />
          <Lab>GÉNERO</Lab>
          <Pills options={GENEROS} value={f.genero} onChange={set('genero')} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Field label="Temporada" value={f.temporada} onChangeText={set('temporada')} placeholder="Verano 2026" /></View>
            <View style={{ flex: 1 }}><Field label="Material" value={f.material} onChangeText={set('material')} placeholder="100% algodón" /></View>
          </View>
          <Lab>PROVEEDOR HABITUAL</Lab>
          <Pills allowEmpty options={provs.map(c => [String(c.id), c.nombre])} value={f.proveedor_id} onChange={set('proveedor_id')} />
        </Card>

        <Card>
          <SectionHeader icon="cash" title="2. Precios y control" color={colors.green} bg={colors.greenSoft} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Field label="Precio de compra" value={f.precio_compra} onChangeText={set('precio_compra')} keyboardType="decimal-pad" placeholder="0.00" /></View>
            <View style={{ flex: 1 }}><Field label="Precio de venta *" value={f.precio_venta} onChangeText={set('precio_venta')} keyboardType="decimal-pad" placeholder="0.00" /></View>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Field label="Precio mayorista" value={f.precio_mayorista} onChangeText={set('precio_mayorista')} keyboardType="decimal-pad" placeholder="Opcional" /></View>
            <View style={{ flex: 1 }}><Field label="Stock mínimo por variante" value={f.stock_minimo} onChangeText={set('stock_minimo')} keyboardType="decimal-pad" /></View>
          </View>
          <Field label="Ubicación (estante / almacén)" value={f.ubicacion} onChangeText={set('ubicacion')} placeholder="A-01" />
          <Lab>UNIDAD</Lab>
          <Pills options={UNIDADES.map(u => [u, u])} value={f.unidad} onChange={set('unidad')} />
          {num(f.precio_venta) > 0 && <Text style={{ color: margen >= 30 ? colors.green : colors.amber, fontWeight: '800' }}>Margen: {margen}% · ganancia {money(num(f.precio_venta) - num(f.precio_compra))} por prenda</Text>}
        </Card>

        <Card>
          <SectionHeader icon="resize" title="3. Tallas" color={colors.purple} bg={colors.purpleSoft} />
          {grupos.map(g => (
            <View key={g} style={{ marginBottom: 10 }}>
              <Lab>{(GRUPOS[g] || g).toUpperCase()}</Lab>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {tallas.filter(t => t.grupo === g).map(t => { const on = selT.includes(t.nombre); return (
                  <Pressable key={t.id} onPress={() => toggle(selT, setSelT, t.nombre)} style={[s.talla, on && s.pillOn]}><Text style={[s.pillTxt, on && s.pillTxtOn, { fontSize: 14 }]}>{t.nombre}</Text></Pressable>
                ); })}
              </View>
            </View>
          ))}
        </Card>

        <Card>
          <SectionHeader icon="color-palette" title="4. Colores" color={colors.amber} bg={colors.amberSoft} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {colores.map(c => { const on = selC.includes(c.nombre); return (
              <Pressable key={c.id} onPress={() => toggle(selC, setSelC, c.nombre)} style={[s.pill, { flexDirection: 'row', alignItems: 'center', gap: 7 }, on && s.pillOn]}>
                <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: c.hex, borderWidth: 1, borderColor: '#0002' }} />
                <Text style={[s.pillTxt, on && s.pillTxtOn]}>{c.nombre}</Text>
              </Pressable>
            ); })}
          </View>
        </Card>

        {total > 0 && (
          <Card>
            <SectionHeader icon="grid" title={`5. Stock inicial por variante (${total})`} color={colors.teal} bg={colors.tealSoft} />
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 12 }}>
              <TextInput value={rapido} onChangeText={setRapido} keyboardType="number-pad" placeholder="Unidades" placeholderTextColor={colors.faint} style={[s.cell, { width: 100, outlineStyle: 'none' } as any]} />
              <Pressable onPress={aplicarATodos} style={{ paddingHorizontal: 14, height: 40, borderRadius: 12, backgroundColor: colors.primarySoft, justifyContent: 'center' }}><Text style={{ color: colors.primaryDark, fontWeight: '800' }}>Aplicar a todas</Text></Pressable>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View>
                <View style={{ flexDirection: 'row' }}>
                  <View style={{ width: 130 }} />
                  {tallasSel.map(t => <Text key={t.id} style={s.th}>{t.nombre}</Text>)}
                </View>
                {coloresSel.map(c => (
                  <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
                    <View style={{ width: 130, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: c.hex, borderWidth: 1, borderColor: '#0002' }} />
                      <Text numberOfLines={1} style={{ fontWeight: '700', color: colors.text, flex: 1 }}>{c.nombre}</Text>
                    </View>
                    {tallasSel.map(t => {
                      const k = `${t.nombre}|${c.nombre}`;
                      return <TextInput key={k} value={stock[k] ?? ''} onChangeText={v => setStock(p => ({ ...p, [k]: v.replace(/[^0-9]/g, '') }))} keyboardType="number-pad" placeholder="0" placeholderTextColor={colors.faint} style={[s.cell, { outlineStyle: 'none' } as any]} />;
                    })}
                  </View>
                ))}
              </View>
            </ScrollView>
          </Card>
        )}

        <Button title={total ? `Crear ${total} variante${total === 1 ? '' : 's'}${unidades ? ` · ${unidades} unidades` : ''}` : 'Seleccione tallas y colores'} icon="checkmark-circle-outline" onPress={crear} loading={saving} disabled={!listo} />
        {!listo && <Text style={{ textAlign: 'center', color: colors.muted, fontSize: 12.5 }}>Complete el nombre, el precio de venta y elija al menos una talla y un color.</Text>}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  banner: { borderRadius: 22, padding: 16, overflow: 'hidden' },
  stripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 5, backgroundColor: colors.brand },
  bIcon: { width: 46, height: 46, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  stat: { flex: 1, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 14, padding: 10, alignItems: 'center', gap: 2 },
  lab: { fontSize: 10.5, fontWeight: '800', color: colors.faint, letterSpacing: 1, marginBottom: 6, marginTop: 4 },
  pill: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 13, borderWidth: 1.5, borderColor: colors.border, backgroundColor: '#fff' },
  pillOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  pillTxt: { fontWeight: '700', fontSize: 12.5, color: colors.muted },
  pillTxtOn: { color: colors.primaryDark },
  talla: { minWidth: 52, alignItems: 'center', paddingHorizontal: 12, paddingVertical: 9, borderRadius: 13, borderWidth: 1.5, borderColor: colors.border, backgroundColor: '#fff' },
  th: { width: 56, marginRight: 6, textAlign: 'center', fontWeight: '800', color: colors.muted, fontSize: 13 },
  cell: { width: 56, height: 40, marginRight: 6, borderRadius: 11, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.bg, textAlign: 'center', fontWeight: '700', fontSize: 14.5, color: colors.text },
});
