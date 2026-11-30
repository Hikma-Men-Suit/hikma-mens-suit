/** After the purchase: save ♡, exchange request. (Receipt: ./Receipt.tsx) */
import { Heart } from 'lucide-react';
import { useT } from '../../lib/i18n';
import { cn } from '../../lib/format';
import { haptic } from '../../lib/telegram';
import { useWishlist } from '../../store/wishlist';

// ─── Save ♡ ──────────────────────────────────────────────

export function HeartButton({ productId, className, label }: { productId: string; className?: string; label?: boolean }) {
  const { t } = useT();
  const saved = useWishlist((s) => s.ids.includes(productId));
  const toggle = useWishlist((s) => s.toggle);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        haptic.select();
        void toggle(productId);
      }}
      aria-pressed={saved}
      aria-label={saved ? t('saved.remove') : t('saved.add')}
      className={cn('inline-flex items-center justify-center gap-1.5 transition-transform active:scale-90', className)}
    >
      <Heart className={cn('size-[1.15rem] transition-colors', saved ? 'fill-camel text-camel' : '')} strokeWidth={1.7} />
      {label && <span className="text-sm">{saved ? t('saved.remove') : t('saved.add')}</span>}
    </button>
  );
}

// ─── Exchange ────────────────────────────────────────────

// Exchanges live in Exchange.tsx (reasons per product type, replacement choices, damage payment)
export { ExchangeBlock } from './Exchange';

