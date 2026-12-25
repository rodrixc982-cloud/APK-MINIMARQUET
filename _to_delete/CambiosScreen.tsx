import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';
import { useEmpresa } from '../context/EmpresaContext';
import { useToast } from '../components/Toast';
import { Input, Lbl, Sheet } from '../components/Sheet';
import { Button } from '../components/UI';
import ProductPicker from '../components/ProductPicker';
import { colors, display, displayBlack } from '../theme';
import type { PosProducto } from '../types';
import { formatDate } from '../utils/format';
import ModuleListScreen from './ModuleListScreen';

const METODOS: [string, string][] = [['efectivo', 'Efectivo'], ['tarjeta', 'Tarjeta'], ['yape_plin', 'Yape/Plin'], ['transferencia', 'Transf.']];
const MOTIVOS = ['Talla incorrecta', 'Color diferente', 'Prenda defectuosa', 'Cliente no conforme', 'Error en la venta'];

interface VentaItem { producto_id: number; nombre: string; unidad: string; vendida: number; precio: number; devuelta: number; disponible: number }
interface VentaDet { id: number; numero: string; total: number; fecha: string; condicion: string; cliente: string | null; dias: number; plazoDias: number; fuera_plazo: boolean; items: VentaItem[] }
interface Nuevo { id: number; nombre: string; precio: number; cantidad: number; stock: number }

const chip = (on: boolean) => ({ paddingHorizontal: 13, paddingVertical: 9, borderRadius: 13, borderWidth: 1.5, borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primarySoft : '#fff' });
const chipTxt = (on: boolean) => ({ fontWeight: '700' as const, fontSize: 12.5, color: on ? colors.primaryDark : colors.muted });

export default function CambiosScreen() {
  const { money } = useEmpresa();
  const toast = useToast();
  const [rk, setRk] = useState(0);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [ventas, setVentas] = useState<any[]>([]);
  const [venta, setVenta] = useState<VentaDet | null>(null);
  const [tipo, setTipo] = useState<'cambio' | 'devolucion'>('cambio');
  const [dev, setDev] = useState<Record<number, number>>({});
  const [nuevos, setNuevos] = useState<Nuevo[]>([]);
  const [motivo, setMotivo] = useState('');
  const [metodo, setMetodo] = useState('efectivo');
  const [nota, setNota] = useState('');
  const [pick, setPick] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const [det, setDet] = useState<any | null>(null);

  useEffect(() => {
    if (!open || venta) return;
    const t = setTimeout(() => api.get<any[]>('/cambios/ventas?q=' + encodeURIComponent(q.trim())).then(setVentas).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [open, venta, q]);
  useEffect(() => { setDet(null); if (sel) api.get<any>('/cambios/' + sel).then(setDet).catch(e => { toast(e.message, 'error'); setSel(null); }); }, [sel, toast]);

  const abrir = () => { setQ(''); setVenta(null); setTipo('cambio'); setDev({}); setNuevos([]); setMotivo(''); setMetodo('efectivo'); setNota(''); setOpen(true); };
  const elegirVenta = async (id: number) => {
    try { setVenta(await api.get<VentaDet>('/cambios/venta/' + id)); setDev({}); setNuevos([]); } catch (e: any) { toast(e.message, 'error'); }
  };
  const setQty = (it: VentaItem, d: number) => setDev(p => ({ ...p, [it.producto_id]: Math.min(Math.max((p[it.producto_id] || 0) + d, 0), Number(it.disponible)) }));
  const addNuevo = (p: PosProducto) => setNuevos(n => (n.some(x => x.id === p.id) ? n.map(x => (x.id === p.id ? { ...x, cantidad: Math.min(x.cantidad + 1, x.stock) } : x))
    : [...n, { id: p.id, nombre: p.nombre, precio: Number(p.precio_venta), cantidad: 1, stock: Number(p.stock) }]));
  const qtyNuevo = (id: number, d: number) => setNuevos(n => n.flatMap(x => (x.id !== id ? [x] : x.cantidad + d <= 0 ? [] : [{ ...x, cantidad: Math.min(x.cantidad + d, x.stock) }])));

  const totalDev = venta ? venta.items.reduce((a, i) => a + (dev[i.producto_id] || 0) * Number(i.precio), 0) : 0;
  const totalNuevo = tipo === 'cambio' ? nuevos.reduce((a, n) => a + n.cantidad * n.precio, 0) : 0;
  const diferencia = Math.round((totalNuevo - totalDev) * 100) / 100;

  const guardar = async () => {
    if (!venta) return;
    setSaving(true);
    try {
      const r = await api.post<{ numero: string; diferencia: number; reingresaStock: boolean }>('/cambios', {
        venta_id: venta.id, tipo, motivo, nota, metodo,
        devueltos: Object.entries(dev).filter(([, c]) => c > 0).map(([id, c]) => ({ producto_id: Number(id), cantidad: c })),
        nuevos: tipo === 'cambio' ? nuevos.map(n => ({ producto_id: n.id, cantidad: n.cantidad })) : [],
      });
      toast(`${r.numero} registrado${r.diferencia > 0 ? ` · cobrar ${money(r.diferencia)}` : r.diferencia < 0 ? ` · devolver ${money(-r.diferencia)}` : ''}${r.reingresaStock ? '' : ' · la prenda defectuosa no vuelve al stock'}`);
      setOpen(false); setRk(k => k + 1);
    } catch (e: any) { toast(e.message, 'error'); } finally { setSaving(false); }
  };
  const listo = !!venta && totalDev > 0 && !!motivo && (tipo === 'devolucion' || nuevos.length > 0);
  const etiquetaDif = diferencia > 0 ? `El cliente paga ${money(diferencia)}` : diferencia < 0 ? `Devolver ${money(-diferencia)} al cliente` : 'Cambio parejo, sin diferencia';

  return (
    <>
      <ModuleListScreen moduleKey="Cambios" reloadKey={rk} onRowPress={r => setSel(r.id)} fab={{ label: 'Nuevo cambio o devolución', onPress: abrir }} />

      <Sheet visible={open} onClose={() => setOpen(false)} tall title={venta ? `Venta ${venta.numero}` : 'Cambio o devolución'} subtitle={venta ? `${venta.cliente || 'Cliente varios'} · ${formatDate(venta.fecha)}` : 'Busque la venta original del cliente'} icon="swap-horizontal"
        footer={venta ? <Button title={tipo === 'cambio' ? 'Registrar cambio' : 'Registrar devolución'} icon="checkmark-circle-outline" onPress={guardar} loading={saving} disabled={!listo} /> : undefined}>
        {!venta ? (
          <View>
            <Input icon="search" value={q} onChangeText={setQ} placeholder="N° de venta (V-00012) o nombre del cliente" />
            {ventas.map(v => (
              <Pressable key={v.id} onPress={() => elegirVenta(v.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="receipt" size={19} color={colors.primary} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '800', color: colors.text }}>{v.numero} <Text style={{ fontWeight: '600', color: colors.muted }}>· {v.cliente || 'Cliente varios'}</Text></Text>
                  <Text style={{ fontSize: 12, color: colors.muted }}>{formatDate(v.fecha)} · hace {v.dias} día{v.dias === 1 ? '' : 's'}</Text>
                </View>
                <Text style={{ ...display, fontSize: 17, color: colors.navy }}>{money(Number(v.total))}</Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <View>
            {venta.fuera_plazo && <View style={{ backgroundColor: colors.amberSoft, borderRadius: 12, padding: 10, marginBottom: 12 }}><Text style={{ color: '#8A5A2B', fontWeight: '800' }}>Fuera de plazo: pasaron {venta.dias} días (plazo {venta.plazoDias}). Solo el administrador puede autorizarlo.</Text></View>}
            <Pressable onPress={() => setVenta(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 }}><Ionicons name="arrow-back" size={16} color={colors.primary} /><Text style={{ color: colors.primary, fontWeight: '800' }}>Elegir otra venta</Text></Pressable>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
              {([['cambio', 'Cambio de prenda', 'swap-horizontal'], ['devolucion', 'Devolución', 'return-down-back']] as const).map(([k, l, ic]) => (
                <Pressable key={k} onPress={() => setTipo(k)} style={[chip(tipo === k), { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }]}>
                  <Ionicons name={ic} size={17} color={tipo === k ? colors.primary : colors.muted} /><Text style={chipTxt(tipo === k)}>{l}</Text>
                </Pressable>
              ))}
            </View>
            <Lbl>PRENDAS QUE DEVUELVE EL CLIENTE</Lbl>
            {venta.items.map(i => {
              const c = dev[i.producto_id] || 0, sinCupo = Number(i.disponible) <= 0;
              return (
                <View key={i.producto_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: sinCupo ? 0.5 : 1 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '700', color: colors.text }}>{i.nombre}</Text>
                    <Text style={{ fontSize: 12, color: colors.muted }}>{money(Number(i.precio))} · vendidas {Number(i.vendida)}{Number(i.devuelta) > 0 ? ` · ya devueltas ${Number(i.devuelta)}` : ''}</Text>
                  </View>
                  {!sinCupo && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Pressable onPress={() => setQty(i, -1)} style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: colors.neutralSoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="remove" size={18} color={colors.text} /></Pressable>
                      <Text style={{ minWidth: 22, textAlign: 'center', fontWeight: '800', fontSize: 16, color: c > 0 ? colors.primary : colors.muted }}>{c}</Text>
                      <Pressable onPress={() => setQty(i, 1)} style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="add" size={18} color={colors.primary} /></Pressable>
                    </View>
                  )}
                </View>
              );
            })}
            <View style={{ height: 14 }} />
            <Lbl>MOTIVO</Lbl>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
              {MOTIVOS.map(m => <Pressable key={m} onPress={() => setMotivo(m)} style={chip(motivo === m)}><Text style={chipTxt(motivo === m)}>{m}</Text></Pressable>)}
            </View>
            {motivo === 'Prenda defectuosa' && <Text style={{ fontSize: 12, color: colors.amber, marginBottom: 8 }}>La prenda defectuosa no se repone al stock.</Text>}
            {tipo === 'cambio' && (
              <View style={{ marginTop: 10 }}>
                <Lbl>PRENDA DE REEMPLAZO</Lbl>
                {nuevos.map(n => (
                  <View key={n.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                    <View style={{ flex: 1 }}><Text style={{ fontWeight: '700', color: colors.text }}>{n.nombre}</Text><Text style={{ fontSize: 12, color: colors.muted }}>{money(n.precio)} · stock {n.stock}</Text></View>
                    <Pressable onPress={() => qtyNuevo(n.id, -1)} style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: colors.neutralSoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={n.cantidad === 1 ? 'trash-outline' : 'remove'} size={17} color={n.cantidad === 1 ? colors.red : colors.text} /></Pressable>
                    <Text style={{ minWidth: 20, textAlign: 'center', fontWeight: '800', fontSize: 16 }}>{n.cantidad}</Text>
                    <Pressable onPress={() => qtyNuevo(n.id, 1)} style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="add" size={18} color={colors.primary} /></Pressable>
                  </View>
                ))}
                <View style={{ height: 8 }} />
                <Button title="Elegir prenda (talla / color)" icon="add-circle-outline" variant="soft" onPress={() => setPick(true)} />
              </View>
            )}
            <View style={{ backgroundColor: colors.bg, borderRadius: 16, padding: 14, marginTop: 16 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: colors.muted }}>Prendas devueltas</Text><Text style={{ fontWeight: '800', color: colors.text }}>{money(totalDev)}</Text></View>
              {tipo === 'cambio' && <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}><Text style={{ color: colors.muted }}>Prendas nuevas</Text><Text style={{ fontWeight: '800', color: colors.text }}>{money(totalNuevo)}</Text></View>}
              <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 10 }} />
              <Text style={{ ...displayBlack, fontSize: 22, color: diferencia > 0 ? colors.primaryDark : diferencia < 0 ? colors.red : colors.green }}>{etiquetaDif}</Text>
            </View>
            {diferencia !== 0 && (
              <View style={{ marginTop: 14 }}>
                <Lbl>{diferencia > 0 ? 'EL CLIENTE PAGA CON' : 'DEVOLVER POR'}</Lbl>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{METODOS.map(([k, l]) => <Pressable key={k} onPress={() => setMetodo(k)} style={chip(metodo === k)}><Text style={chipTxt(metodo === k)}>{l}</Text></Pressable>)}</View>
              </View>
            )}
            <View style={{ marginTop: 14 }}><Lbl>OBSERVACIÓN</Lbl><Input value={nota} onChangeText={setNota} placeholder="Opcional" /></View>
          </View>
        )}
      </Sheet>
      <ProductPicker visible={pick} onClose={() => setPick(false)} onPick={addNuevo} mode="venta" />

      <Sheet visible={!!sel} onClose={() => setSel(null)} title={det ? det.numero : 'Registro'} subtitle={det ? `${det.tipo === 'cambio' ? 'Cambio' : 'Devolución'} · venta ${det.venta} · ${det.motivo}` : 'Cargando...'} icon="swap-horizontal">
        {det && (
          <View>
            {(['entra', 'sale'] as const).map(s => {
              const rows = det.items.filter((i: any) => i.sentido === s);
              if (!rows.length) return null;
              return (
                <View key={s} style={{ marginBottom: 12 }}>
                  <Lbl>{s === 'entra' ? 'PRENDAS DEVUELTAS' : 'PRENDAS ENTREGADAS'}</Lbl>
                  {rows.map((i: any, k: number) => (
                    <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                      <Text style={{ flex: 1, fontWeight: '700', color: colors.text }}>{Number(i.cantidad)} × {i.nombre}</Text>
                      <Text style={{ color: colors.muted }}>{money(Number(i.cantidad) * Number(i.precio))}</Text>
                    </View>
                  ))}
                </View>
              );
            })}
            <Text style={{ ...displayBlack, fontSize: 22, color: Number(det.diferencia) < 0 ? colors.red : colors.text }}>
              {Number(det.diferencia) === 0 ? 'Sin diferencia' : Number(det.diferencia) > 0 ? `Cobrado ${money(Number(det.diferencia))}` : `Devuelto ${money(-Number(det.diferencia))}`}
            </Text>
            {!!det.nota && <Text style={{ color: colors.muted, marginTop: 8 }}>{det.nota}</Text>}
          </View>
        )}
      </Sheet>
    </>
  );
}
