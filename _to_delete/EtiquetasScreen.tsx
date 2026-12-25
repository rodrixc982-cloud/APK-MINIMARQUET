import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useEmpresa } from '../context/EmpresaContext';
import { useToast } from '../components/Toast';
import ConfirmModal from '../components/ConfirmModal';
import { Input } from '../components/Sheet';
import { Button, Card, SectionHeader } from '../components/UI';
import { colors, display, displayBlack } from '../theme';
import type { PosProducto } from '../types';
import { ean13Barras, esEan13 } from '../utils/ean13';
import { EtiquetaOpts, TAMANOS, etiquetasHtml, imprimirHtml } from '../utils/labels';

function Barras({ code, width = 190 }: { code: string; width?: number }) {
  const barras = ean13Barras(code), m = 9, h = 50;
  if (!barras) return <Text style={{ color: colors.red, fontSize: 12 }}>Código no válido</Text>;
  return (
    <Svg width={width} height={(width / 113) * (h + 10)} viewBox={`0 0 113 ${h + 10}`}>
      {barras.map(([x, w]) => <Rect key={x} x={x + m} y={0} width={w} height={h} fill="#000" />)}
      <SvgText fontFamily="sans-serif" x={m - 2} y={h + 9} fontSize={9} textAnchor="end" fill="#000">{code[0]}</SvgText>
      <SvgText fontFamily="sans-serif" x={m + 24} y={h + 9} fontSize={9} textAnchor="middle" fill="#000">{code.slice(1, 7)}</SvgText>
      <SvgText fontFamily="sans-serif" x={m + 71} y={h + 9} fontSize={9} textAnchor="middle" fill="#000">{code.slice(7)}</SvgText>
    </Svg>
  );
}

export default function EtiquetasScreen() {
  const { user } = useAuth();
  const { money, empresa } = useEmpresa();
  const toast = useToast();
  const puedeAsignar = user?.rol === 'Administrador' || user?.rol === 'Almacenero';
  const [prods, setProds] = useState<PosProducto[] | null>(null);
  const [q, setQ] = useState('');
  const [soloStock, setSoloStock] = useState(true);
  const [sel, setSel] = useState<Record<number, number>>({});
  const [opts, setOpts] = useState<Pick<EtiquetaOpts, 'tamano' | 'precio'>>({ tamano: 'rollo', precio: true });
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const cargar = useCallback(() => { api.get<PosProducto[]>('/pos/productos').then(setProds).catch(e => toast(e.message, 'error')); }, [toast]);
  useFocusEffect(useCallback(() => { cargar(); }, [cargar]));

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (prods || []).filter(p => (!soloStock || Number(p.stock) > 0) && (!t || p.nombre.toLowerCase().includes(t) || (p.codigo || '').toLowerCase().includes(t) || (p.codigo_barras || '').includes(t))).slice(0, 150);
  }, [prods, q, soloStock]);
  const elegidos = useMemo(() => (prods || []).filter(p => sel[p.id] != null), [prods, sel]);
  const totalEt = elegidos.reduce((a, p) => a + sel[p.id], 0);
  const invalidos = elegidos.filter(p => !esEan13(p.codigo_barras));
  const sinCodigo = (prods || []).filter(p => !esEan13(p.codigo_barras)).length;

  const toggle = (p: PosProducto) => setSel(s => { const n = { ...s }; if (n[p.id] != null) delete n[p.id]; else n[p.id] = Math.max(1, Math.min(Math.floor(Number(p.stock)) || 1, 99)); return n; });
  const copias = (p: PosProducto, d: number) => setSel(s => ({ ...s, [p.id]: Math.min(Math.max((s[p.id] || 1) + d, 1), 200) }));
  const elegirVisibles = () => setSel(s => { const n = { ...s }; shown.forEach(p => { if (n[p.id] == null) n[p.id] = Math.max(1, Math.min(Math.floor(Number(p.stock)) || 1, 99)); }); return n; });

  const asignar = async () => {
    setBusy(true);
    try {
      const r = await api.post<{ asignados: number; yaValidos: number }>('/etiquetas/asignar', {});
      toast(r.asignados ? `${r.asignados} prendas con código nuevo` : 'Todas las prendas ya tienen código válido'); setConfirm(false); cargar();
    } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const imprimir = async () => {
    if (invalidos.length) return toast(`${invalidos.length} prendas elegidas no tienen código válido. Asigne los códigos primero.`, 'error');
    try {
      const html = etiquetasHtml(elegidos.map(p => ({ nombre: p.nombre.split(' · ')[0], detalle: [p.talla ? `Talla ${p.talla}` : '', p.color_prenda || ''].filter(Boolean).join(' · '), precio: money(Number(p.precio_venta)), codigo: p.codigo_barras as string, copias: sel[p.id] })),
        { ...opts, tienda: empresa?.nombre_comercial || '' });
      await imprimirHtml(html);
    } catch (e: any) { toast(e.message, 'error'); }
  };

  if (!prods) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator size="large" color={colors.primary} /></View>;
  const ejemplo = elegidos[0];
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <View style={{ width: '100%', maxWidth: 960, alignSelf: 'center', padding: 16, gap: 14 }}>
        <LinearGradient colors={[colors.navy, colors.navy2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.banner}>
          <View style={s.stripe} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={s.bIcon}><Ionicons name="barcode" size={24} color={colors.brand} /></View>
            <View style={{ flex: 1 }}>
              <Text style={{ ...displayBlack, fontSize: 26, color: '#fff' }}>Etiquetas de barras</Text>
              <Text style={{ color: '#CFE8DA', fontSize: 12.5 }}>Imprima etiquetas EAN-13 por talla y color para escanear en caja</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
            {[[String(elegidos.length), 'Prendas', 'shirt'], [String(totalEt), 'Etiquetas', 'pricetags'], [String(sinCodigo), 'Sin código válido', 'alert-circle']].map(([v, l, ic]) => (
              <View key={l} style={s.stat}><Ionicons name={ic as any} size={14} color={colors.brand} /><Text style={{ ...display, fontSize: 20, color: '#fff' }}>{v}</Text><Text numberOfLines={1} style={{ fontSize: 10.5, color: '#CFE8DA' }}>{l}</Text></View>
            ))}
          </View>
        </LinearGradient>

        {sinCodigo > 0 && puedeAsignar && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.amberSoft, borderRadius: 14, padding: 12 }}>
            <Ionicons name="alert-circle" size={20} color={colors.amber} />
            <Text style={{ flex: 1, color: '#8A5A2B', fontWeight: '700' }}>{sinCodigo} prendas no tienen un código EAN-13 válido.</Text>
            <Pressable onPress={() => setConfirm(true)} style={{ backgroundColor: colors.amber, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 }}><Text style={{ color: '#fff', fontWeight: '800' }}>Asignar</Text></Pressable>
          </View>
        )}

        <Card>
          <SectionHeader icon="options" title="Formato de impresión" color={colors.purple} bg={colors.purpleSoft} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {(Object.keys(TAMANOS) as (keyof typeof TAMANOS)[]).map(k => (
              <Pressable key={k} onPress={() => setOpts(o => ({ ...o, tamano: k }))} style={[s.opcion, opts.tamano === k && s.opcionOn]}>
                <Text style={{ fontWeight: '800', color: opts.tamano === k ? colors.primaryDark : colors.text }}>{TAMANOS[k].label}</Text>
                <Text style={{ fontSize: 11.5, color: colors.muted }}>{TAMANOS[k].sub}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable onPress={() => setOpts(o => ({ ...o, precio: !o.precio }))} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 }}>
            <Ionicons name={opts.precio ? 'checkbox' : 'square-outline'} size={22} color={opts.precio ? colors.primary : colors.faint} /><Text style={{ fontWeight: '700', color: colors.text }}>Mostrar el precio en la etiqueta</Text>
          </Pressable>
          {!!ejemplo && esEan13(ejemplo.codigo_barras) && (
            <View style={s.vista}>
              <Text style={{ fontSize: 8.5, letterSpacing: 1, color: '#555', textTransform: 'uppercase' }}>{empresa?.nombre_comercial}</Text>
              <Text numberOfLines={2} style={{ fontWeight: '800', fontSize: 13, color: '#000' }}>{ejemplo.nombre.split(' · ')[0]}</Text>
              <Text style={{ fontSize: 11, color: '#333' }}>{[ejemplo.talla ? `Talla ${ejemplo.talla}` : '', ejemplo.color_prenda || ''].filter(Boolean).join(' · ')}</Text>
              <Barras code={ejemplo.codigo_barras as string} />
              {opts.precio && <Text style={{ alignSelf: 'flex-end', fontWeight: '800', fontSize: 15, color: '#000' }}>{money(Number(ejemplo.precio_venta))}</Text>}
            </View>
          )}
        </Card>

        <Card>
          <SectionHeader icon="shirt" title="Prendas a etiquetar" />
          <Input icon="search" value={q} onChangeText={setQ} placeholder="Buscar por nombre, código o código de barras..." />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginBottom: 8, alignItems: 'center' }}>
            <Pressable onPress={() => setSoloStock(v => !v)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Ionicons name={soloStock ? 'checkbox' : 'square-outline'} size={20} color={soloStock ? colors.primary : colors.faint} /><Text style={{ fontWeight: '700', color: colors.muted }}>Solo con stock</Text></Pressable>
            <Pressable onPress={elegirVisibles}><Text style={{ color: colors.primary, fontWeight: '800' }}>Elegir las {shown.length} visibles</Text></Pressable>
            {elegidos.length > 0 && <Pressable onPress={() => setSel({})}><Text style={{ color: colors.red, fontWeight: '800' }}>Quitar selección</Text></Pressable>}
          </View>
          {shown.map(p => {
            const on = sel[p.id] != null, ok = esEan13(p.codigo_barras);
            return (
              <View key={p.id} style={s.fila}>
                <Pressable onPress={() => toggle(p)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? colors.primary : colors.faint} />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ fontWeight: '700', color: colors.text }}>{p.nombre}</Text>
                    <Text style={{ fontSize: 12, color: ok ? colors.muted : colors.red }}>{ok ? p.codigo_barras : 'Sin código EAN-13 válido'} · stock {Number(p.stock)} · {money(Number(p.precio_venta))}</Text>
                  </View>
                </Pressable>
                {on && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Pressable onPress={() => copias(p, -1)} style={s.mini}><Ionicons name="remove" size={16} color={colors.text} /></Pressable>
                    <Text style={{ minWidth: 24, textAlign: 'center', fontWeight: '800', color: colors.primary }}>{sel[p.id]}</Text>
                    <Pressable onPress={() => copias(p, 1)} style={[s.mini, { backgroundColor: colors.primarySoft }]}><Ionicons name="add" size={16} color={colors.primary} /></Pressable>
                  </View>
                )}
              </View>
            );
          })}
          {shown.length === 0 && <Text style={{ color: colors.muted, textAlign: 'center', paddingVertical: 20 }}>No hay prendas con ese filtro</Text>}
        </Card>

        <Button title={totalEt ? `Imprimir ${totalEt} etiqueta${totalEt === 1 ? '' : 's'}` : 'Elija las prendas a etiquetar'} icon="print-outline" onPress={imprimir} disabled={!totalEt} />
        {invalidos.length > 0 && <Text style={{ textAlign: 'center', color: colors.red, fontSize: 12.5 }}>{invalidos.length} de las prendas elegidas no tienen código válido.</Text>}
      </View>

      <ConfirmModal visible={confirm} title="¿Asignar códigos EAN-13?" confirmText="Asignar códigos" loading={busy} onConfirm={asignar} onCancel={() => setConfirm(false)}
        message={`Se generará un código interno para las ${sinCodigo} prendas que no tienen un EAN-13 válido. Las prendas con código válido no se modifican.`} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  banner: { borderRadius: 22, padding: 16, overflow: 'hidden' },
  stripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 5, backgroundColor: colors.brand },
  bIcon: { width: 46, height: 46, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  stat: { flex: 1, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 14, padding: 10, alignItems: 'center', gap: 2 },
  opcion: { flex: 1, minWidth: 220, padding: 12, borderRadius: 14, borderWidth: 1.5, borderColor: colors.border, backgroundColor: '#fff' },
  opcionOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  vista: { alignSelf: 'flex-start', marginTop: 14, padding: 12, borderRadius: 6, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, width: 230, gap: 1 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.border },
  mini: { width: 30, height: 30, borderRadius: 9, backgroundColor: colors.neutralSoft, alignItems: 'center', justifyContent: 'center' },
});
