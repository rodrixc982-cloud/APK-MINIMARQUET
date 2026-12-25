import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';
import { useEmpresa } from '../context/EmpresaContext';
import { useToast } from '../components/Toast';
import { Input, Lbl, Sheet } from '../components/Sheet';
import { Button } from '../components/UI';
import ConfirmModal from '../components/ConfirmModal';
import ClientePicker from '../components/ClientePicker';
import LineEditor, { totalLineas } from '../components/LineEditor';
import { colors, display, displayBlack } from '../theme';
import type { Cliente, Linea } from '../types';
import { formatDate } from '../utils/format';
import ModuleListScreen from './ModuleListScreen';

const METODOS: [string, string, React.ComponentProps<typeof Ionicons>['name']][] = [['efectivo', 'Efectivo', 'cash-outline'], ['tarjeta', 'Tarjeta', 'card-outline'], ['yape_plin', 'Yape/Plin', 'phone-portrait-outline'], ['transferencia', 'Transf.', 'swap-horizontal']];
const num = (v: string) => Number(String(v).replace(',', '.')) || 0;
const sumarDias = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

interface Detalle {
  id: number; numero: string; estado: string; total: number; saldo: number; pagado: number; fecha_limite: string; nota: string | null; cliente: string; telefono: string | null; dias_vencido: number; motivo_cancelacion: string | null;
  items: { producto_id: number; cantidad: number; precio: number; nombre: string; unidad: string }[];
  pagos: { id: number; tipo: 'pago' | 'devolucion'; monto: number; metodo: string; fecha: string; usuario: string | null }[];
}

function Metodos({ value, onChange }: { value: string; onChange: (m: string) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
      {METODOS.map(([k, l, ic]) => (
        <Pressable key={k} onPress={() => onChange(k)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12, borderWidth: 1.5, borderColor: value === k ? colors.primary : colors.border, backgroundColor: value === k ? colors.primarySoft : '#fff' }}>
          <Ionicons name={ic} size={16} color={value === k ? colors.primary : colors.muted} /><Text style={{ fontWeight: '700', fontSize: 12.5, color: value === k ? colors.primaryDark : colors.muted }}>{l}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export default function ApartadosScreen() {
  const { money } = useEmpresa();
  const toast = useToast();
  const [rk, setRk] = useState(0);
  const [minPct, setMinPct] = useState(20);
  // Nuevo apartado
  const [nuevo, setNuevo] = useState(false);
  const [cli, setCli] = useState<Cliente | null>(null);
  const [pickCli, setPickCli] = useState(false);
  const [lines, setLines] = useState<Linea[]>([]);
  const [dias, setDias] = useState(15);
  const [adelanto, setAdelanto] = useState('');
  const [metodo, setMetodo] = useState('efectivo');
  const [nota, setNota] = useState('');
  const [saving, setSaving] = useState(false);
  // Detalle
  const [sel, setSel] = useState<number | null>(null);
  const [d, setD] = useState<Detalle | null>(null);
  const [pago, setPago] = useState('');
  const [metPago, setMetPago] = useState('efectivo');
  const [busy, setBusy] = useState(false);
  const [cancel, setCancel] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [retener, setRetener] = useState('');

  useEffect(() => { api.get<{ minAdelantoPct: number }>('/apartados/config').then(c => setMinPct(c.minAdelantoPct)).catch(() => {}); }, []);
  useEffect(() => {
    setD(null);
    if (sel) api.get<Detalle>('/apartados/' + sel).then(r => { setD(r); setPago(String(r.saldo)); setMetPago('efectivo'); }).catch(e => { toast(e.message, 'error'); setSel(null); });
  }, [sel, rk, toast]);

  const total = useMemo(() => totalLineas(lines), [lines]);
  const minimo = Math.ceil(total * minPct) / 100;
  const abrirNuevo = () => { setCli(null); setLines([]); setDias(15); setAdelanto(''); setMetodo('efectivo'); setNota(''); setNuevo(true); };

  const guardar = async () => {
    if (!cli) return toast('Seleccione el cliente', 'error');
    if (!lines.length) return toast('Agregue al menos una prenda', 'error');
    if (lines.some(l => !(Number(l.cantidad) > 0))) return toast('Revise las cantidades', 'error');
    setSaving(true);
    try {
      const r = await api.post<{ numero: string; saldo: number }>('/apartados', {
        cliente_id: cli.id, fecha_limite: sumarDias(dias), adelanto: num(adelanto), metodo, nota,
        items: lines.map(l => ({ producto_id: l.producto_id, cantidad: Number(l.cantidad), precio: Number(l.precio) })),
      });
      toast(`Apartado ${r.numero} creado. Saldo: ${money(r.saldo)}`); setNuevo(false); setRk(k => k + 1);
    } catch (e: any) { toast(e.message, 'error'); } finally { setSaving(false); }
  };
  const registrarPago = async () => {
    const m = num(pago);
    if (!(m > 0)) return toast('Ingrese un monto válido', 'error');
    setBusy(true);
    try {
      const r = await api.post<{ saldo: number }>(`/apartados/${sel}/pago`, { monto: m, metodo: metPago });
      toast(r.saldo <= 0 ? 'Apartado pagado por completo' : `Pago registrado. Saldo: ${money(r.saldo)}`); setRk(k => k + 1);
    } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const entregar = async () => {
    setBusy(true);
    try { const r = await api.post<{ venta: string }>(`/apartados/${sel}/entregar`, {}); toast(`Entregado. Venta ${r.venta} registrada`); setSel(null); setRk(k => k + 1); }
    catch (e: any) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const cancelar = async () => {
    setBusy(true);
    try {
      const r = await api.post<{ devuelto: number; retenido: number }>(`/apartados/${sel}/cancelar`, { motivo: motivo || 'Sin motivo', retener: num(retener), metodo: metPago });
      toast(`Apartado cancelado. Se devolvieron ${money(r.devuelto)}`); setCancel(false); setSel(null); setRk(k => k + 1);
    } catch (e: any) { toast(e.message, 'error'); setCancel(false); } finally { setBusy(false); }
  };

  const activo = d?.estado === 'activo';
  const pagadoPct = d && d.total > 0 ? Math.min(d.pagado / d.total, 1) : 0;

  return (
    <>
      <ModuleListScreen moduleKey="Apartados" reloadKey={rk} onRowPress={r => setSel(r.id)} fab={{ label: 'Nuevo apartado', onPress: abrirNuevo }} />

      <Sheet visible={nuevo} onClose={() => setNuevo(false)} tall title="Nuevo apartado" subtitle="La prenda queda reservada hasta la fecha de recojo" icon="bookmark"
        footer={<Button title={`Apartar con adelanto de ${money(num(adelanto))}`} icon="checkmark-circle-outline" onPress={guardar} loading={saving} />}>
        <Lbl>CLIENTE</Lbl>
        <Pressable onPress={() => setPickCli(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.bg, marginBottom: 14 }}>
          <Ionicons name="person" size={18} color={colors.primary} /><Text style={{ flex: 1, fontWeight: '700', color: colors.text }}>{cli ? cli.nombre : 'Toque para elegir el cliente'}</Text><Ionicons name="chevron-forward" size={18} color={colors.faint} />
        </Pressable>
        <Lbl>PRENDAS A APARTAR</Lbl>
        <LineEditor lines={lines} setLines={setLines} mode="venta" priceLabel="Precio unit." />
        <View style={{ height: 14 }} />
        <Lbl>PLAZO DE RECOJO</Lbl>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 4 }}>
          {[7, 15, 30, 45].map(n => (
            <Pressable key={n} onPress={() => setDias(n)} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, borderWidth: 1.5, borderColor: dias === n ? colors.primary : colors.border, backgroundColor: dias === n ? colors.primarySoft : '#fff' }}>
              <Text style={{ fontWeight: '700', color: dias === n ? colors.primaryDark : colors.muted }}>{n} días</Text>
            </Pressable>
          ))}
        </View>
        <Text style={{ fontSize: 12, color: colors.muted, marginBottom: 14 }}>Recojo hasta el {formatDate(sumarDias(dias))}</Text>
        <Lbl>ADELANTO (MÍNIMO {minPct}%{total > 0 ? ` = ${money(minimo)}` : ''})</Lbl>
        <Input icon="cash-outline" value={adelanto} onChangeText={setAdelanto} keyboardType="decimal-pad" placeholder="0.00" />
        {total > 0 && (
          <View style={{ flexDirection: 'row', gap: 14, marginTop: -6, marginBottom: 14 }}>
            <Pressable onPress={() => setAdelanto(String(minimo))}><Text style={{ color: colors.primary, fontWeight: '800' }}>Mínimo</Text></Pressable>
            <Pressable onPress={() => setAdelanto(String(Math.round(total * 50) / 100))}><Text style={{ color: colors.primary, fontWeight: '800' }}>50%</Text></Pressable>
            <Pressable onPress={() => setAdelanto(String(total))}><Text style={{ color: colors.primary, fontWeight: '800' }}>Pagar todo</Text></Pressable>
            <Text style={{ color: colors.muted, marginLeft: 'auto' }}>Saldo: {money(Math.max(total - num(adelanto), 0))}</Text>
          </View>
        )}
        <Lbl>MEDIO DE PAGO DEL ADELANTO</Lbl>
        <Metodos value={metodo} onChange={setMetodo} />
        <Lbl>OBSERVACIÓN</Lbl>
        <Input value={nota} onChangeText={setNota} placeholder="Ej. Para regalo de cumpleaños" />
      </Sheet>
      <ClientePicker visible={pickCli} onClose={() => setPickCli(false)} onPick={setCli} allowNone={false} />

      <Sheet visible={!!sel} onClose={() => setSel(null)} tall title={d ? d.numero : 'Apartado'} subtitle={d ? `${d.cliente} · recojo hasta ${formatDate(d.fecha_limite)}` : 'Cargando...'} icon="bookmark"
        footer={d && activo ? (
          <>
            {d.saldo <= 0.005
              ? <Button title="Entregar y emitir venta" icon="gift-outline" onPress={entregar} loading={busy} />
              : <Button title={`Registrar pago de ${money(num(pago))}`} icon="checkmark-circle-outline" onPress={registrarPago} loading={busy} />}
            <Button title="Cancelar apartado" icon="close-circle-outline" variant="dangerSoft" onPress={() => { setMotivo(''); setRetener(''); setCancel(true); }} />
          </>
        ) : undefined}>
        {d && (
          <View>
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
              <View style={{ flex: 1, backgroundColor: colors.bg, borderRadius: 14, padding: 12 }}><Text style={{ fontSize: 10.5, fontWeight: '800', color: colors.faint, letterSpacing: 1 }}>TOTAL</Text><Text style={{ ...display, fontSize: 22, color: colors.text }}>{money(d.total)}</Text></View>
              <View style={{ flex: 1, backgroundColor: d.saldo > 0 ? colors.amberSoft : colors.greenSoft, borderRadius: 14, padding: 12 }}>
                <Text style={{ fontSize: 10.5, fontWeight: '800', color: d.saldo > 0 ? '#8A5A2B' : colors.green, letterSpacing: 1 }}>{d.saldo > 0 ? 'SALDO' : 'PAGADO'}</Text>
                <Text style={{ ...displayBlack, fontSize: 24, color: d.saldo > 0 ? '#8A5A2B' : colors.green }}>{money(d.saldo > 0 ? d.saldo : d.total)}</Text>
              </View>
            </View>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: '#E8F1EB', marginBottom: 14 }}><View style={{ width: `${Math.max(pagadoPct * 100, 3)}%`, height: 8, borderRadius: 4, backgroundColor: colors.primary }} /></View>
            {d.estado === 'cancelado' && <View style={{ backgroundColor: colors.neutralSoft, borderRadius: 12, padding: 10, marginBottom: 12 }}><Text style={{ color: colors.muted, fontWeight: '700' }}>Cancelado{d.motivo_cancelacion ? `: ${d.motivo_cancelacion}` : ''}</Text></View>}
            {d.estado === 'entregado' && <View style={{ backgroundColor: colors.greenSoft, borderRadius: 12, padding: 10, marginBottom: 12 }}><Text style={{ color: colors.green, fontWeight: '800' }}>Entregado y facturado como venta</Text></View>}
            {activo && d.dias_vencido > 0 && <View style={{ backgroundColor: colors.redSoft, borderRadius: 12, padding: 10, marginBottom: 12 }}><Text style={{ color: colors.red, fontWeight: '800' }}>Plazo vencido hace {d.dias_vencido} días{d.telefono ? ` · Tel. ${d.telefono}` : ''}</Text></View>}
            {!!d.nota && <Text style={{ color: colors.muted, marginBottom: 10 }}>{d.nota}</Text>}
            <Lbl>PRENDAS RESERVADAS</Lbl>
            {d.items.map((i, k) => (
              <View key={k} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.border, gap: 10 }}>
                <View style={{ flex: 1 }}><Text style={{ fontWeight: '700', color: colors.text }}>{i.nombre}</Text><Text style={{ fontSize: 12, color: colors.muted }}>{Number(i.cantidad)} {i.unidad} × {money(Number(i.precio))}</Text></View>
                <Text style={{ ...display, fontSize: 17, color: colors.navy }}>{money(Number(i.cantidad) * Number(i.precio))}</Text>
              </View>
            ))}
            {activo && d.saldo > 0.005 && (
              <View style={{ marginTop: 16 }}>
                <Lbl>NUEVO PAGO</Lbl>
                <Input icon="cash-outline" value={pago} onChangeText={setPago} keyboardType="decimal-pad" />
                <Metodos value={metPago} onChange={setMetPago} />
              </View>
            )}
            <View style={{ marginTop: 6 }}>
              <Lbl>MOVIMIENTOS DE PAGO</Lbl>
              {d.pagos.map(p => (
                <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '700', color: p.tipo === 'pago' ? colors.text : colors.red }}>{p.tipo === 'pago' ? '' : '− '}{money(Number(p.monto))}{p.tipo === 'devolucion' ? ' (devolución)' : ''}</Text>
                    <Text style={{ fontSize: 12, color: colors.muted }}>{formatDate(p.fecha)} · {p.metodo.replace('_', '/')}{p.usuario ? ` · ${p.usuario}` : ''}</Text>
                  </View>
                  <Ionicons name={p.tipo === 'pago' ? 'checkmark-circle' : 'arrow-undo-circle'} size={20} color={p.tipo === 'pago' ? colors.green : colors.red} />
                </View>
              ))}
            </View>
          </View>
        )}
      </Sheet>

      <ConfirmModal visible={cancel} danger title="¿Cancelar este apartado?" confirmText="Cancelar apartado" loading={busy} onConfirm={cancelar} onCancel={() => setCancel(false)}
        message={`Las prendas volverán al stock. Se devolverá lo pagado (${money(d?.pagado || 0)}) menos la penalidad que indique.`}>
        <Input value={motivo} onChangeText={setMotivo} placeholder="Motivo (ej. cliente desistió)" />
        <Input icon="cash-outline" value={retener} onChangeText={setRetener} keyboardType="decimal-pad" placeholder="Penalidad a retener (opcional)" />
        <Text style={{ fontSize: 10.5, fontWeight: '800', color: colors.faint, letterSpacing: 1, marginBottom: 6 }}>DEVOLVER POR</Text>
        <Metodos value={metPago} onChange={setMetPago} />
      </ConfirmModal>
    </>
  );
}
