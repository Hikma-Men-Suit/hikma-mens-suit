/**
 * Care → Exchanges. Not approve/decline buttons — the real flow:
 *  new request → the replacement picker is ready (customer's choice, live stock, price difference),
 *  delivery (driver / shop pickup) and fee (Settings default, editable) → "Send replacement" = approved.
 *  Then: replacement order → return check → restock, or damage charge (set / waive / confirm payment) → done.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, Package, RefreshCw, Store, Truck, X } from 'lucide-react';
import { Button, Empty, ErrorState, PageLoader } from '../../components/ui';
import { toast } from '../../components/ui/toast';
import { ApiError } from '../../lib/api';
import { birr, cn, formatDateTime } from '../../lib/format';
import { adminApi, PageHeader, StatusBadge, Tabs } from '../ui';
import type { OrderStatus } from '../../lib/types';

type Mode = 'variant' | 'same' | 'product' | 'manual';
interface Choice { id: string; label: string; productName: string; stock: number; price: number; same: boolean }
interface Item {
  orderItemId: string;
  name: string;
  size: string;
  color?: string;
  reason: string;
  reasonLabel: string;
  mode: Mode;
  wantVariantId?: string | null;
  wantName?: string | null;
  wantSize?: string | null;
  quantity: number;
  paidUnit: number;
  originalVariantId: string | null;
  image: string | null;
  choices: Choice[];
}
interface Ex {
  id: string;
  status: 'requested' | 'approved' | 'declined' | 'done';
  resolution: string | null;
  note: string | null;
  staffNote: string | null;
  createdAt: string;
  items: Item[];
  order: { id: string; orderNumber: string; customerName: string; customerPhone: string; delivery: string; canDeliver: boolean };
  defaultFee: number;
  replacement: { id: string; orderNumber: string; status: OrderStatus; total: number } | null;
  deliveryFee: number | null;
  priceDifference: number;
  returnStatus: 'pending' | 'returned_good' | 'returned_damaged' | 'not_returned' | 'restocked';
  returnCheckedBy: string | null;
  returnCheckedAt: string | null;
  damage: { status: 'none' | 'due' | 'submitted' | 'paid' | 'waived'; fee: number; note: string | null; setBy: string | null; payMethod: string | null; ref: string | null; photoUrl: string | null; collectedBy: string | null };
  suggestedDamage: number;
}

const STATUS = {
  requested: { label: 'New', tone: 'bg-camel text-ink' },
  approved: { label: 'In progress', tone: 'bg-[#2AABEE]/20 text-[#2AABEE]' },
  done: { label: 'Done', tone: 'bg-ok/15 text-ok' },
  declined: { label: 'Declined', tone: 'bg-wool-2 text-steel' },
} as const;
const RETURN = {
  pending: 'Waiting for the old item',
  returned_good: 'Returned · good condition',
  returned_damaged: 'Returned · damaged',
  not_returned: 'Not returned',
  restocked: 'Back in stock',
} as const;

const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : 'Failed');

function useAct(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) => adminApi(`/exchanges/${id}${path}`, { body: body ?? {} }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin', 'exchanges'] }),
    onError: (e) => toast.error(errMsg(e)),
  });
}

/** New request: pick replacements, delivery and fee → send. */
function Prepare({ e }: { e: Ex }) {
  const qc = useQueryClient();
  const act = useAct(e.id);
  const initial = useMemo(() => {
    const m: Record<string, string | null> = {};
    for (const it of e.items) {
      const want = it.mode === 'same' ? it.originalVariantId : it.wantVariantId;
      const c = it.choices.find((x) => x.id === want && x.stock > 0);
      m[it.orderItemId] = c ? c.id : null;
    }
    return m;
  }, [e.items]);
  const [picks, setPicks] = useState(initial);
  const [delivery, setDelivery] = useState<'driver' | 'pickup'>(e.order.canDeliver ? 'driver' : 'pickup');
  const [fee, setFee] = useState(String(e.defaultFee));
  const [note, setNote] = useState('');
  const [panel, setPanel] = useState<null | 'decline' | 'resolve'>(null);
  const [why, setWhy] = useState('');
  useEffect(() => setFee(delivery === 'pickup' ? '0' : String(e.defaultFee)), [delivery, e.defaultFee]);

  const chosen = e.items.filter((it) => picks[it.orderItemId]);
  const diff = chosen.reduce((n, it) => {
    const c = it.choices.find((x) => x.id === picks[it.orderItemId]);
    return n + (c ? Math.max(0, c.price - it.paidUnit) * it.quantity : 0);
  }, 0);
  const feeN = Math.max(0, Number(fee) || 0);

  const send = useMutation({
    mutationFn: () =>
      adminApi<{ replacementOrderNumber: string }>(`/exchanges/${e.id}/prepare`, {
        body: { items: chosen.map((it) => ({ orderItemId: it.orderItemId, variantId: picks[it.orderItemId] })), delivery, deliveryFee: delivery === 'pickup' ? 0 : feeN, note: note.trim() || undefined },
      }),
    onSuccess: (r) => {
      toast.ok(`${r.replacementOrderNumber} created — ${delivery === 'driver' ? 'choose a driver on the order' : 'ready for pickup'}`);
      void qc.invalidateQueries({ queryKey: ['admin', 'exchanges'] });
    },
    onError: (err) => toast.error(errMsg(err)),
  });

  return (
    <div className="space-y-4">
      {e.items.map((it) => {
        const pick = picks[it.orderItemId];
        const options = it.choices;
        return (
          <div key={it.orderItemId} className="rounded-2xl border border-seam/70 p-3">
            <div className="flex items-center gap-3">
              {it.image ? <img src={it.image} alt="" className="aspect-[4/5] w-11 rounded-lg object-cover" /> : <span className="aspect-[4/5] w-11 rounded-lg bg-wool-2" />}
              <div className="min-w-0 flex-1 text-sm">
                <p className="truncate">{it.name}</p>
                <p className="flex flex-wrap items-center gap-1.5 text-xs text-steel">
                  <span className="font-mono">{[it.size, it.color].filter(Boolean).join(' · ') || 'One size'}</span>
                  <span className="rounded-full bg-camel/15 px-2 py-px text-camel">{it.reasonLabel}</span>
                  {it.quantity > 1 && <span>×{it.quantity}</span>}
                </p>
              </div>
            </div>
            {it.mode === 'manual' && <p className="mt-3 text-xs text-steel">“Other” — choose a replacement if it helps, or resolve / decline below.</p>}
            {it.mode === 'same' && <p className="mt-3 text-xs text-steel">Shop’s fault — the same item again.</p>}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {options.length === 0 && <span className="text-xs text-camel">Nothing in stock to send</span>}
              {options.map((c) => {
                const d = Math.max(0, c.price - it.paidUnit) * it.quantity;
                const showProduct = it.mode === 'product' || (it.mode === 'manual' && c.productName !== it.name);
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={c.stock < it.quantity}
                    onClick={() => setPicks((p) => ({ ...p, [it.orderItemId]: p[it.orderItemId] === c.id ? null : c.id }))}
                    className={cn(
                      'rounded-xl border px-3 py-2 text-left text-xs transition-colors',
                      pick === c.id ? 'border-camel bg-camel text-ink' : 'border-seam hover:border-steel',
                      c.stock < it.quantity && 'cursor-not-allowed opacity-35',
                    )}
                  >
                    {showProduct && <span className="block max-w-[10rem] truncate font-medium">{c.productName}</span>}
                    <span className="font-mono">{c.label}</span>
                    <span className={cn('ml-1.5', pick === c.id ? 'text-ink/70' : 'text-steel')}>· {c.stock} left</span>
                    {d > 0 && <span className={cn('ml-1.5', pick === c.id ? 'text-ink' : 'text-camel')}>+{birr(d)}</span>}
                    {it.wantVariantId === c.id && <span className={cn('ml-1.5', pick === c.id ? 'text-ink/70' : 'text-ok')}>★ asked</span>}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}

      {e.note && <p className="rounded-xl bg-ink/40 px-3 py-2 text-sm text-chalk/80">“{e.note}”</p>}

      {/* Delivery + fee */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex rounded-full border border-seam p-1">
          {(['driver', 'pickup'] as const).map((d) => (
            <button
              key={d}
              type="button"
              disabled={d === 'driver' && !e.order.canDeliver}
              onClick={() => setDelivery(d)}
              className={cn('inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full text-sm transition-colors', delivery === d ? 'bg-chalk text-ink' : 'text-steel', d === 'driver' && !e.order.canDeliver && 'opacity-40')}
              title={d === 'driver' && !e.order.canDeliver ? 'The original order has no address' : undefined}
            >
              {d === 'driver' ? <Truck className="size-4" /> : <Store className="size-4" />} {d === 'driver' ? 'Driver' : 'Shop pickup'}
            </button>
          ))}
        </div>
        {delivery === 'driver' && (
          <label className="flex h-11 items-center gap-2 rounded-full border border-seam px-4 text-sm">
            <span className="text-steel">Re-delivery fee</span>
            <input value={fee} onChange={(ev) => setFee(ev.target.value.replace(/[^\d]/g, ''))} inputMode="numeric" className="min-w-0 flex-1 bg-transparent text-right font-mono focus:outline-none" />
            <span className="text-xs text-steel">ETB</span>
          </label>
        )}
      </div>
      <input value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="Note to the customer (optional)" className="h-11 w-full rounded-full border border-seam bg-transparent px-4 text-sm placeholder:text-steel focus:border-camel focus:outline-none" />
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ink/40 px-4 py-3 text-sm">
        <span className="text-steel">
          Customer pays {delivery === 'driver' ? 'on delivery' : 'at pickup'}
          {diff > 0 && <span className="block text-xs">incl. {birr(diff)} price difference</span>}
        </span>
        <b className="font-mono text-lg">{birr((delivery === 'driver' ? feeN : 0) + diff)}</b>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="accent" className="flex-1" loading={send.isPending} disabled={!chosen.length} onClick={() => send.mutate()}>
          <RefreshCw className="size-4" /> Send replacement
        </Button>
        <button type="button" onClick={() => setPanel(panel === 'decline' ? null : 'decline')} className="h-11 rounded-full border border-seam px-4 text-sm text-steel hover:text-danger">
          Decline…
        </button>
        <button type="button" onClick={() => setPanel(panel === 'resolve' ? null : 'resolve')} className="h-11 rounded-full px-3 text-sm text-steel hover:text-chalk">
          Resolve without replacement…
        </button>
      </div>
      {panel && (
        <div className="flex gap-2">
          <input
            autoFocus
            value={why}
            onChange={(ev) => setWhy(ev.target.value)}
            placeholder={panel === 'decline' ? 'Reason (the customer sees it)' : 'What was done (e.g. repaired, credit given)'}
            className="h-11 min-w-0 flex-1 rounded-full border border-seam bg-transparent px-4 text-sm focus:border-camel focus:outline-none"
          />
          <Button
            variant={panel === 'decline' ? 'danger' : 'primary'}
            loading={act.isPending}
            disabled={why.trim().length < 3}
            onClick={() => act.mutate({ path: panel === 'decline' ? '/decline' : '/resolve', body: panel === 'decline' ? { reason: why.trim() } : { note: why.trim() } })}
          >
            {panel === 'decline' ? 'Decline' : 'Resolve'}
          </Button>
        </div>
      )}
    </div>
  );
}

/** After the replacement is sent: return check, restock, damage. */
function Follow({ e }: { e: Ex }) {
  const act = useAct(e.id);
  const [amount, setAmount] = useState(String(e.damage.fee || e.suggestedDamage || ''));
  const dmg = e.damage;
  const needsCharge = e.returnStatus === 'returned_damaged' || e.returnStatus === 'not_returned';
  const received = e.replacement && ['DELIVERED', 'PICKED_UP'].includes(e.replacement.status);
  return (
    <div className="space-y-3">
      {e.replacement && (
        <Link to={`/admin/orders/${e.replacement.id}`} className="flex items-center justify-between rounded-2xl bg-ink/40 px-4 py-3 hover:bg-ink/60">
          <span className="flex items-center gap-2 text-sm">
            <Package className="size-4 text-camel" /> <span className="font-mono">{e.replacement.orderNumber}</span>
            {e.replacement.total > 0 && <span className="text-xs text-steel">· collects {birr(e.replacement.total)}</span>}
          </span>
          <StatusBadge status={e.replacement.status} />
        </Link>
      )}

      <div className="rounded-2xl border border-seam/70 p-3 text-sm">
        <p className="flex items-center justify-between gap-2">
          <span className="text-steel">Old item</span>
          <span className={cn(e.returnStatus === 'restocked' || e.returnStatus === 'returned_good' ? 'text-ok' : needsCharge ? 'text-danger' : 'text-camel')}>{RETURN[e.returnStatus]}</span>
        </p>
        {e.returnCheckedBy && <p className="mt-0.5 text-right text-xs text-steel">checked by {e.returnCheckedBy}{e.returnCheckedAt ? ` · ${formatDateTime(e.returnCheckedAt)}` : ''}</p>}
        {e.returnStatus === 'pending' && (
          <div className="mt-3">
            <p className="mb-2 text-xs text-steel">{received ? 'No answer from the driver yet — or the customer came to the shop? Record it:' : 'The driver records this at the door. If the customer brings it to the shop:'}</p>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => act.mutate({ path: '/return', body: { status: 'returned_good' } })} className="h-9 rounded-full border border-ok/40 px-3 text-xs text-ok">✓ Good</button>
              <button type="button" onClick={() => act.mutate({ path: '/return', body: { status: 'returned_damaged' } })} className="h-9 rounded-full border border-danger/40 px-3 text-xs text-danger">⚠ Damaged</button>
              <button type="button" onClick={() => act.mutate({ path: '/return', body: { status: 'not_returned' } })} className="h-9 rounded-full border border-seam px-3 text-xs text-steel">✕ Not returned</button>
            </div>
          </div>
        )}
        {e.returnStatus === 'returned_good' && (
          <Button variant="accent" block className="mt-3" loading={act.isPending} onClick={() => act.mutate({ path: '/restock' })}>
            <Check className="size-4" /> Restock (+1)
          </Button>
        )}
      </div>

      {needsCharge && (
        <div className="rounded-2xl border border-danger/30 bg-danger/[0.05] p-3 text-sm">
          <div className="flex gap-3">
            {dmg.photoUrl && (
              <a href={dmg.photoUrl} target="_blank" rel="noreferrer" className="shrink-0">
                <img src={dmg.photoUrl} alt="Damage" className="size-20 rounded-xl object-cover" />
              </a>
            )}
            <div className="min-w-0 flex-1">
              <p className="font-medium">Charge</p>
              <p className="text-xs text-steel">
                {dmg.status === 'none' && 'Not set yet'}
                {dmg.status === 'due' && `${birr(dmg.fee)} to pay (set by ${dmg.setBy ?? 'owner'})`}
                {dmg.status === 'submitted' && `Customer sent ${birr(dmg.fee)} — ${dmg.payMethod ?? ''} · ${dmg.ref ?? ''}`}
                {dmg.status === 'paid' && `✓ ${birr(dmg.fee)} paid${dmg.payMethod === 'cash' ? ` · cash with ${dmg.collectedBy ?? 'driver'}` : dmg.payMethod ? ` · ${dmg.payMethod}` : ''}`}
                {dmg.status === 'waived' && '✓ No charge'}
              </p>
              {dmg.note && <p className="mt-1 text-xs">“{dmg.note}”</p>}
            </div>
          </div>
          {dmg.status === 'submitted' && (
            <div className="mt-3 flex gap-2">
              <Button variant="accent" className="flex-1" loading={act.isPending} onClick={() => act.mutate({ path: '/damage/confirm' })}>
                <Check className="size-4" /> Payment received
              </Button>
              <button type="button" onClick={() => act.mutate({ path: '/damage/reject' })} className="h-11 rounded-full border border-seam px-4 text-sm text-steel hover:text-danger">
                Not found
              </button>
            </div>
          )}
          {(dmg.status === 'none' || dmg.status === 'due') && (
            <div className="mt-3 flex flex-wrap gap-2">
              <label className="flex h-11 min-w-[9rem] flex-1 items-center gap-2 rounded-full border border-seam px-4">
                <input value={amount} onChange={(ev) => setAmount(ev.target.value.replace(/[^\d]/g, ''))} inputMode="numeric" placeholder="Amount" className="min-w-0 flex-1 bg-transparent font-mono focus:outline-none" />
                <span className="text-xs text-steel">ETB</span>
              </label>
              <Button variant="primary" loading={act.isPending} disabled={!Number(amount)} onClick={() => act.mutate({ path: '/damage', body: { amount: Number(amount) } })}>
                {dmg.status === 'due' ? 'Change' : 'Set charge'}
              </Button>
              {dmg.status === 'due' && (
                <button type="button" onClick={() => act.mutate({ path: '/damage/confirm' })} className="h-11 rounded-full border border-seam px-4 text-sm">
                  Paid at shop
                </button>
              )}
              <button type="button" onClick={() => act.mutate({ path: '/damage/waive' })} className="h-11 rounded-full px-3 text-sm text-steel hover:text-chalk">
                No charge
              </button>
            </div>
          )}
          {e.suggestedDamage > 0 && dmg.status === 'none' && <p className="mt-2 text-xs text-steel">Shop rate suggests {birr(e.suggestedDamage)}.</p>}
        </div>
      )}
    </div>
  );
}

function ExchangeCard({ e }: { e: Ex }) {
  const st = STATUS[e.status];
  return (
    <article className="overflow-hidden rounded-3xl border border-seam/80 bg-gradient-to-br from-wool-2/60 via-wool to-wool">
      <header className="flex items-start gap-3 border-b border-seam/50 p-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-camel/15 text-camel">
          <RefreshCw className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2">
            <Link to={`/admin/orders/${e.order.id}`} className="font-mono text-sm hover:text-camel">
              {e.order.orderNumber}
            </Link>
            <span className={cn('rounded-full px-2 py-px text-[0.65rem] font-semibold', st.tone)}>{st.label}</span>
          </p>
          <p className="truncate text-xs text-steel">
            {e.order.customerName} ·{' '}
            <a href={`tel:${e.order.customerPhone}`} className="text-camel">
              {e.order.customerPhone}
            </a>{' '}
            · {formatDateTime(e.createdAt)}
          </p>
        </div>
      </header>
      <div className="p-4">
        {e.status === 'requested' && <Prepare e={e} />}
        {e.status === 'approved' && <Follow e={e} />}
        {(e.status === 'done' || e.status === 'declined') && (
          <div className="space-y-2 text-sm">
            {e.items.map((it) => (
              <p key={it.orderItemId} className="flex items-center gap-2 text-steel">
                <span className="truncate text-chalk">{it.name}</span> <span className="font-mono text-xs">{it.size}</span>
                {it.wantName || it.wantSize ? (
                  <>
                    <ArrowRight className="size-3.5" /> <span className="truncate text-xs">{[it.wantName !== it.name ? it.wantName : null, it.wantSize].filter(Boolean).join(' · ')}</span>
                  </>
                ) : null}
                <span className="ml-auto shrink-0 text-xs">{it.reasonLabel}</span>
              </p>
            ))}
            {e.staffNote && (
              <p className="flex items-center gap-2 rounded-xl bg-ink/40 px-3 py-2 text-xs">
                {e.status === 'declined' ? <X className="size-3.5 text-danger" /> : <Check className="size-3.5 text-ok" />} {e.staffNote}
              </p>
            )}
            {e.replacement && <Follow e={e} />}
          </div>
        )}
      </div>
    </article>
  );
}

export default function Exchanges({ embedded }: { embedded?: boolean } = {}) {
  const [tab, setTab] = useState<'open' | 'done' | 'declined'>('open');
  const q = useQuery({
    queryKey: ['admin', 'exchanges', tab],
    queryFn: () => adminApi<{ requests: Ex[] }>('/exchanges', tab === 'open' ? {} : { query: { status: tab } }).then((r) => (tab === 'open' ? r.requests.filter((x) => x.status === 'requested' || x.status === 'approved') : r.requests)),
    refetchInterval: 20_000,
  });
  return (
    <div className="mx-auto max-w-3xl">
      {!embedded && <PageHeader title="Exchanges" />}
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'open', label: 'Open' },
          { value: 'done', label: 'Done' },
          { value: 'declined', label: 'Declined' },
        ]}
      />
      <div className="mt-5 space-y-4">
        {q.isLoading ? (
          <PageLoader />
        ) : q.error ? (
          <ErrorState message="Couldn’t load exchanges." onRetry={() => q.refetch()} />
        ) : !q.data?.length ? (
          <Empty title={tab === 'open' ? 'No open exchanges.' : 'Nothing here yet.'} />
        ) : (
          q.data.map((e) => <ExchangeCard key={e.id} e={e} />)
        )}
      </div>
    </div>
  );
}
