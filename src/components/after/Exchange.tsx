/**
 * Customer exchange: on a received order — per item, a reason that fits the product type, then the
 * matching choice (another size, the same item new, another product of the category). Shows the
 * exchange's progress and, when there's a damage charge, lets them pay it digitally (amount-checked).
 */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Package, RefreshCw } from 'lucide-react';
import { Link } from 'react-router';
import { Button, Sheet } from '../ui';
import { toast } from '../ui/toast';
import { api, ApiError } from '../../lib/api';
import { useT, type TKey } from '../../lib/i18n';
import { birr, cn, formatDate } from '../../lib/format';
import { haptic } from '../../lib/telegram';
import type { Order } from '../../lib/types';

type Mode = 'variant' | 'same' | 'product' | 'manual';
interface ExItemInfo {
  orderItemId: string;
  name: string;
  size: string;
  color: string;
  quantity: number;
  unitPrice: number;
  image: string | null;
  kind: string;
  reasons: { id: string; label: string; mode: Mode }[];
  variants: { id: string; size: string; color: string; inStock: boolean; price: number }[];
  alternatives: { productId: string; name: string; image: string | null; variants: { id: string; size: string; color: string; price: number }[] }[];
}
interface ExRequest {
  id: string;
  status: 'requested' | 'approved' | 'declined' | 'done';
  items: { name: string; size: string; wantSize?: string | null; wantName?: string | null; reason?: string }[];
  staffNote: string | null;
  resolution: string | null;
  replacement: { orderNumber: string; status: string; total: number } | null;
  returnStatus: string;
  damage: { status: 'due' | 'submitted' | 'paid' | 'waived'; fee: number; note: string | null; payMethod: string | null } | null;
}
interface ExInfo {
  canRequest: boolean;
  deadline: string | null;
  items: ExItemInfo[];
  payMethods: { id: string; name: string; accountName: string; accountNumber: string }[];
  requests: ExRequest[];
}
type Pick = { reason: string; wantVariantId: string | null; productId?: string };

const variantLabel = (v: { size: string; color: string }) => [v.size, v.color].filter(Boolean).join(' · ') || '—';

/** Damage charge: pay digitally (the amount is checked against the charge). */
function PayDamage({ request, methods, orderNumber }: { request: ExRequest; methods: ExInfo['payMethods']; orderNumber: string }) {
  const { t } = useT();
  const qc = useQueryClient();
  const [method, setMethod] = useState(methods[0]?.id ?? '');
  const [ref, setRef] = useState('');
  const [busy, setBusy] = useState(false);
  const m = methods.find((x) => x.id === method);
  const send = async () => {
    setBusy(true);
    try {
      const r = await api<{ status: string }>(`/exchanges/${request.id}/damage-payment`, { body: { methodId: method, ref: ref.trim() } });
      haptic.success();
      toast.ok(r.status === 'paid' ? t('ex.paid') : t('ex.checking'));
      void qc.invalidateQueries({ queryKey: ['exchange', orderNumber] });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t('common.loadError'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-3 rounded-xl bg-ink/40 p-3">
      <p className="mb-2 text-xs text-steel">{t('ex.payWith')}</p>
      <div className="flex flex-wrap gap-1.5">
        {methods.map((x) => (
          <button key={x.id} type="button" onClick={() => setMethod(x.id)} className={cn('h-9 rounded-full border px-3 text-sm', method === x.id ? 'border-camel bg-camel text-ink' : 'border-seam text-steel')}>
            {x.name}
          </button>
        ))}
      </div>
      {m && (
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(m.accountNumber);
            toast.ok(t('common.copied'));
          }}
          className="mt-3 flex w-full items-center justify-between rounded-xl border border-seam px-3 py-2.5 text-left"
        >
          <span>
            <span className="block font-mono">{m.accountNumber}</span>
            <span className="block text-xs text-steel">{m.accountName}</span>
          </span>
          <Copy className="size-4 text-steel" />
        </button>
      )}
      <input
        value={ref}
        onChange={(e) => setRef(e.target.value)}
        placeholder={t('ex.ref')}
        className="mt-3 h-11 w-full rounded-xl border border-seam bg-transparent px-3 font-mono text-sm uppercase placeholder:normal-case placeholder:text-steel focus:border-camel focus:outline-none"
      />
      <Button variant="accent" block className="mt-3" loading={busy} disabled={!method || ref.trim().length < 4} onClick={send}>
        {t('ex.payNow', { amount: birr(request.damage!.fee) })}
      </Button>
    </div>
  );
}

function Progress({ r, info, orderNumber }: { r: ExRequest; info: ExInfo; orderNumber: string }) {
  const { t } = useT();
  const tone = r.status === 'declined' ? 'border-seam text-steel' : r.status === 'done' ? 'border-ok/40' : 'border-camel/40';
  return (
    <div className={cn('mb-3 rounded-2xl border px-4 py-3.5 text-sm', tone)}>
      <p className={cn('flex items-center gap-2 font-medium', r.status === 'done' ? 'text-ok' : r.status === 'declined' ? 'text-steel' : 'text-camel')}>
        {r.status === 'done' ? <Check className="size-4" /> : <RefreshCw className="size-4" />} {t(`ex.${r.status}` as TKey)}
      </p>
      <p className="mt-1 text-xs text-steel">
        {r.items.map((i) => `${i.name}${i.size ? ` ${i.size}` : ''}${i.wantName && i.wantName !== i.name ? ` → ${i.wantName}${i.wantSize ? ` ${i.wantSize}` : ''}` : i.wantSize ? ` → ${i.wantSize}` : ''}`).join(', ')}
      </p>
      {r.staffNote && <p className="mt-1.5 text-xs text-chalk/80">“{r.staffNote}”</p>}
      {r.replacement && (
        <Link to={`/orders/${r.replacement.orderNumber}`} className="mt-3 flex items-center justify-between rounded-xl bg-ink/40 px-3 py-2.5">
          <span className="flex items-center gap-2">
            <Package className="size-4 text-camel" /> <span className="font-mono text-xs">{r.replacement.orderNumber}</span>
          </span>
          <span className="text-xs text-steel">{t(`status.${r.replacement.status}` as TKey)} ›</span>
        </Link>
      )}
      {r.status === 'approved' && r.returnStatus === 'pending' && <p className="mt-2 text-xs text-steel">{t('ex.haveReady')}</p>}
      {r.damage && (
        <div className="mt-3 border-t border-seam/60 pt-3">
          <p className="flex items-center justify-between">
            <span>{t('ex.damageDue')}</span>
            <b className="font-mono">{birr(r.damage.fee)}</b>
          </p>
          {r.damage.note && <p className="mt-0.5 text-xs text-steel">{r.damage.note}</p>}
          {r.damage.status === 'due' && <PayDamage request={r} methods={info.payMethods} orderNumber={orderNumber} />}
          {r.damage.status === 'submitted' && <p className="mt-2 text-xs text-camel">{t('ex.checking')}</p>}
          {r.damage.status === 'paid' && <p className="mt-2 text-xs text-ok">✓ {t('ex.paid')}</p>}
          {r.damage.status === 'waived' && <p className="mt-2 text-xs text-ok">✓ {t('ex.waived')}</p>}
        </div>
      )}
    </div>
  );
}

export function ExchangeBlock({ order }: { order: Order }) {
  const { t, lang } = useT();
  const qc = useQueryClient();
  const received = order.status === 'DELIVERED' || order.status === 'PICKED_UP';
  const q = useQuery({ queryKey: ['exchange', order.orderNumber], queryFn: () => api<ExInfo>(`/exchanges/order/${order.orderNumber}`), enabled: received });
  const [open, setOpen] = useState(false);
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const info = q.data;
  if (!received || !info) return null;
  const last = info.requests[0];
  const chosen = Object.entries(picks);
  // Every selected item needs a reason; size / product choices need a pick when something is available
  const ready =
    chosen.length > 0 &&
    chosen.every(([id, p]) => {
      const it = info.items.find((i) => i.orderItemId === id)!;
      const mode = it.reasons.find((r) => r.id === p.reason)?.mode;
      if (mode === 'variant') return Boolean(p.wantVariantId) || !it.variants.some((v) => v.inStock);
      if (mode === 'product') return Boolean(p.wantVariantId) || !it.alternatives.length;
      return true;
    });

  const send = async () => {
    setBusy(true);
    try {
      await api('/exchanges', {
        body: { orderNumber: order.orderNumber, items: chosen.map(([orderItemId, p]) => ({ orderItemId, reason: p.reason, wantVariantId: p.wantVariantId })), note: note.trim() || undefined },
      });
      haptic.success();
      toast.ok(t('ex.sent'));
      setOpen(false);
      setPicks({});
      void qc.invalidateQueries({ queryKey: ['exchange', order.orderNumber] });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t('common.loadError'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-6">
      {last && <Progress r={last} info={info} orderNumber={order.orderNumber} />}
      {info.canRequest && (
        <button onClick={() => setOpen(true)} className="flex w-full items-center gap-3 rounded-2xl border border-seam px-4 py-3.5 text-left text-sm transition-colors hover:border-steel">
          <RefreshCw className="size-4 text-camel" />
          <span className="flex-1">{t('ex.button')}</span>
          {info.deadline && <span className="text-xs text-steel">{t('ex.until', { date: formatDate(info.deadline, lang) })}</span>}
        </button>
      )}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={t('ex.title')}
        footer={
          <Button variant="accent" size="lg" block loading={busy} disabled={!ready} onClick={send}>
            {t('ex.send')}
          </Button>
        }
      >
        <p className="label mb-2">{t('ex.which')}</p>
        <div className="space-y-3">
          {info.items.map((i) => {
            const p = picks[i.orderItemId];
            const mode = p ? i.reasons.find((r) => r.id === p.reason)?.mode : undefined;
            const set = (patch: Partial<Pick> | null) =>
              setPicks((all) => {
                const next = { ...all };
                if (patch === null) delete next[i.orderItemId];
                else next[i.orderItemId] = { ...(all[i.orderItemId] ?? { reason: i.reasons[0]!.id, wantVariantId: null }), ...patch };
                return next;
              });
            const alt = p?.productId ? i.alternatives.find((a) => a.productId === p.productId) : undefined;
            return (
              <div key={i.orderItemId} className={cn('rounded-2xl border p-3 transition-colors', p ? 'border-camel' : 'border-seam')}>
                <button className="flex w-full items-center gap-3 text-left text-sm" onClick={() => set(p ? null : {})}>
                  {i.image ? <img src={i.image} alt="" className="aspect-[4/5] w-11 rounded-lg object-cover" /> : <span className="aspect-[4/5] w-11 rounded-lg bg-wool-2" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{i.name}</span>
                    <span className="font-mono text-xs text-steel">{variantLabel(i)}</span>
                  </span>
                  <span className={cn('grid size-6 place-items-center rounded-full border-2', p ? 'border-camel bg-camel text-ink' : 'border-seam')}>{p && <Check className="size-3.5" strokeWidth={3} />}</span>
                </button>

                {p && (
                  <>
                    <p className="mb-1.5 mt-4 text-xs text-steel">{t('ex.reason')}</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {i.reasons.map((r) => (
                        <button
                          key={r.id}
                          onClick={() => set({ reason: r.id, wantVariantId: null, productId: undefined })}
                          className={cn('h-10 rounded-xl border text-sm transition-colors', p.reason === r.id ? 'border-chalk bg-chalk text-ink' : 'border-seam text-steel')}
                        >
                          {t(`ex.${r.id}` as TKey)}
                        </button>
                      ))}
                    </div>

                    {mode === 'variant' && (
                      <div className="mt-4">
                        <p className="mb-1.5 text-xs text-steel">{t('ex.wantSize')}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {i.variants.map((v) => (
                            <button
                              key={v.id}
                              disabled={!v.inStock}
                              onClick={() => set({ wantVariantId: v.id })}
                              className={cn('h-10 min-w-12 rounded-lg border px-3 font-mono text-sm', p.wantVariantId === v.id ? 'border-camel bg-camel text-ink' : 'border-seam', !v.inStock && 'opacity-35 line-through')}
                            >
                              {variantLabel(v)}
                            </button>
                          ))}
                        </div>
                        {!i.variants.some((v) => v.inStock) && <p className="mt-2 text-xs text-camel">{t('ex.noneInStock')}</p>}
                      </div>
                    )}

                    {mode === 'product' && (
                      <div className="mt-4">
                        <p className="mb-1.5 text-xs text-steel">{t('ex.wantProduct')}</p>
                        <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3 pb-1">
                          {i.alternatives.map((a) => (
                            <button key={a.productId} onClick={() => set({ productId: a.productId, wantVariantId: a.variants.length === 1 ? a.variants[0]!.id : null })} className={cn('w-24 shrink-0 text-left', p.productId === a.productId ? 'opacity-100' : 'opacity-70')}>
                              {a.image ? <img src={a.image} alt="" className={cn('aspect-[4/5] w-full rounded-xl object-cover ring-2', p.productId === a.productId ? 'ring-camel' : 'ring-transparent')} /> : <span className="block aspect-[4/5] w-full rounded-xl bg-wool-2" />}
                              <span className="mt-1 line-clamp-2 block text-xs">{a.name}</span>
                            </button>
                          ))}
                        </div>
                        {alt && alt.variants.length > 1 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {alt.variants.map((v) => (
                              <button key={v.id} onClick={() => set({ wantVariantId: v.id })} className={cn('h-10 rounded-lg border px-3 font-mono text-sm', p.wantVariantId === v.id ? 'border-camel bg-camel text-ink' : 'border-seam')}>
                                {variantLabel(v)}
                              </button>
                            ))}
                          </div>
                        )}
                        {alt && p.wantVariantId && (() => {
                          const v = alt.variants.find((x) => x.id === p.wantVariantId)!;
                          const diff = (v.price - i.unitPrice) * i.quantity;
                          return diff > 0 ? <p className="mt-2 text-xs text-camel">{t('ex.diff', { amount: birr(diff) })}</p> : null;
                        })()}
                        {!i.alternatives.length && <p className="mt-2 text-xs text-camel">{t('ex.noneInStock')}</p>}
                      </div>
                    )}
                    {mode === 'same' && <p className="mt-3 text-xs text-steel">{t('ex.same')}</p>}
                    {mode === 'manual' && <p className="mt-3 text-xs text-steel">{t('ex.manual')}</p>}
                  </>
                )}
              </div>
            );
          })}
        </div>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value.slice(0, 500))}
          placeholder={t('ex.note')}
          rows={2}
          className="mt-4 w-full rounded-xl border border-seam bg-ink/40 px-4 py-3 text-sm focus:border-camel focus:outline-none"
        />
      </Sheet>
    </div>
  );
}
