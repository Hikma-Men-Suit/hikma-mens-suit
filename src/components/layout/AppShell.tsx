import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { motion } from 'motion/react';
import { Heart, Home, LayoutGrid, Moon, ReceiptText, Search, ShoppingBag, Sun, UserRound } from 'lucide-react';
import { Wordmark } from '../brand/Mark';
import { useTelegramBackButton } from './PrimaryAction';
import { useConfig } from '../../hooks/queries';
import { useT, useLang } from '../../lib/i18n';
import { cn } from '../../lib/format';
import { isMiniApp } from '../../lib/telegram';
import { cartCount, useCart } from '../../store/cart';
import { useCampaignBanner } from '../checkout/Offers';
import { useCustomer } from '../../store/auth';
import { useTheme } from '../../store/theme';
import { useWishlist } from '../../store/wishlist';
import { Avatar } from './Avatar';

/**
 * Language + light/dark in one pill (one item in the top bar instead of two), on phones and desktop.
 * The account page keeps the full theme choice too.
 */
function DisplayPill() {
  const { lang, setLang } = useLang();
  const { theme, toggle } = useTheme();
  return (
    <div className="flex h-9 items-center rounded-full border border-seam text-steel">
      <button
        onClick={() => setLang(lang === 'am' ? 'en' : 'am')}
        className="h-full rounded-l-full pl-2.5 pr-2 font-mono text-[0.7rem] tracking-widest transition-colors hover:text-chalk"
        aria-label={lang === 'am' ? 'Switch to English' : 'ወደ አማርኛ ቀይር'}
      >
        {lang === 'am' ? 'EN' : 'አማ'}
      </button>
      <span className="h-4 w-px bg-seam" aria-hidden />
      <button
        onClick={toggle}
        className="grid h-full place-items-center rounded-r-full pl-1.5 pr-2.5 transition-colors hover:text-chalk"
        aria-label={theme === 'dark' ? 'Light mode' : 'Dark mode'}
      >
        {theme === 'dark' ? <Sun className="size-4" strokeWidth={1.7} /> : <Moon className="size-4" strokeWidth={1.7} />}
      </button>
    </div>
  );
}

/** Signed in: Telegram photo (or initial) → account page. Signed out: person icon → sign in. */
function AccountButton() {
  const user = useCustomer((s) => (s.token ? s.user : null));
  const { t } = useT();
  return (
    <Link to="/account" className="grid size-10 place-items-center rounded-full hover:bg-wool-2" aria-label={t('acc.title')}>
      {user ? <Avatar user={user} className="size-8 text-sm ring-1 ring-seam" /> : <UserRound className="size-[1.3rem]" strokeWidth={1.6} />}
    </Link>
  );
}

function BagLink({ className }: { className?: string }) {
  const count = useCart((s) => cartCount(s.lines));
  const { t } = useT();
  return (
    <Link to="/bag" className={cn('relative grid size-10 place-items-center rounded-full hover:bg-wool-2', className)} aria-label={t('nav.bag')}>
      <ShoppingBag className="size-[1.35rem]" strokeWidth={1.6} />
      {count > 0 && (
        <motion.span
          key={count}
          initial={{ scale: 1.7 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 500, damping: 15 }}
          className="absolute right-0.5 top-0.5 grid min-w-[1.1rem] place-items-center rounded-full bg-camel px-1 font-mono text-[0.6rem] font-medium leading-[1.1rem] text-ink"
        >
          {count}
        </motion.span>
      )}
    </Link>
  );
}

/** ♡ Saved — always one tap away (filled heart + count once something is saved). */
function SavedLink() {
  const count = useWishlist((s) => s.ids.length);
  const { t } = useT();
  return (
    <NavLink
      to="/saved"
      className={({ isActive }) => cn('relative grid size-10 place-items-center rounded-full hover:bg-wool-2', isActive && 'text-camel')}
      aria-label={t('saved.title') + (count ? ` (${count})` : '')}
    >
      <Heart className={cn('size-[1.3rem]', count > 0 && 'fill-camel text-camel')} strokeWidth={1.6} />
      {count > 0 && (
        <motion.span
          key={count}
          initial={{ scale: 1.7 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 500, damping: 15 }}
          className="absolute right-0.5 top-0.5 grid min-w-[1.1rem] place-items-center rounded-full bg-chalk px-1 font-mono text-[0.6rem] font-medium leading-[1.1rem] text-ink"
        >
          {count}
        </motion.span>
      )}
    </NavLink>
  );
}

function Header() {
  const { t } = useT();
  const desktopLink = ({ isActive }: { isActive: boolean }) =>
    cn('text-sm transition-colors', isActive ? 'text-chalk' : 'text-steel hover:text-chalk');
  return (
    <header className="sticky top-0 z-40 border-b border-seam/60 bg-ink/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 md:px-8">
        <Link to="/" aria-label="Hikma Men’s Fashion — home">
          <Wordmark />
        </Link>
        <nav className="hidden items-center gap-8 md:flex">
          <NavLink to="/shop" className={desktopLink}>
            {t('nav.shop')}
          </NavLink>
          <NavLink to="/shop/suits" className={desktopLink}>
            {t('nav.suits')}
          </NavLink>
          <NavLink to="/shop/perfumes" className={desktopLink}>
            {t('home.perfume')}
          </NavLink>
          <NavLink to="/orders" className={desktopLink}>
            {t('nav.orders')}
          </NavLink>
        </nav>
        <div className="flex items-center gap-1">
          <Link to="/search" className="grid size-10 place-items-center rounded-full hover:bg-wool-2" aria-label="Search">
            <Search className="size-[1.3rem]" strokeWidth={1.6} />
          </Link>
          <SavedLink />
          <BagLink className="hidden md:grid" />
          <DisplayPill />
          <AccountButton />
        </div>
      </div>
    </header>
  );
}

function Announcement() {
  const { data } = useConfig();
  const { pick } = useT();
  const campaign = useCampaignBanner(); // a running campaign (e.g. Eid offer) takes the banner
  const text = campaign ?? pick(data?.store.announcementEn, data?.store.announcementAm);
  if (!text) return null;
  return (
    <div className="border-b border-seam/60 bg-wool px-4 py-2 text-center font-mono text-[0.68rem] uppercase tracking-[0.14em] text-camel">
      {text}
    </div>
  );
}

function TabBar() {
  const { t } = useT();
  const count = useCart((s) => cartCount(s.lines));
  const tabs = [
    { to: '/', label: t('nav.home'), icon: Home, end: true },
    { to: '/shop', label: t('nav.shop'), icon: LayoutGrid },
    { to: '/bag', label: t('nav.bag'), icon: ShoppingBag, badge: count },
    { to: '/orders', label: t('nav.orders'), icon: ReceiptText },
  ];
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-seam bg-ink/95 backdrop-blur-md md:hidden" aria-label="Main">
      <ul className="grid h-16 grid-cols-4">
        {tabs.map(({ to, label, icon: Icon, end, badge }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                cn('relative flex h-full flex-col items-center justify-center gap-1 text-[0.68rem] transition-colors', isActive ? 'text-chalk' : 'text-steel')
              }
            >
              {({ isActive }) => (
                <>
                  <span className={cn('absolute top-0 h-[2px] w-8 rounded-full transition-colors', isActive ? 'bg-camel' : 'bg-transparent')} />
                  <span className="relative">
                    <Icon className="size-[1.3rem]" strokeWidth={isActive ? 2 : 1.6} />
                    {badge ? (
                      <motion.span
                        key={badge}
                        initial={{ scale: 1.8 }}
                        animate={{ scale: 1 }}
                        transition={{ type: 'spring', stiffness: 500, damping: 15 }}
                        className="absolute -right-2.5 -top-1.5 grid min-w-[1rem] place-items-center rounded-full bg-camel px-1 font-mono text-[0.58rem] leading-4 text-ink"
                      >
                        {badge}
                      </motion.span>
                    ) : null}
                  </span>
                  {label}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
    document.getElementById('root')?.scrollTo(0, 0); // the scroller inside Telegram
  }, [pathname]);
  return null;
}

export function AppShell() {
  useTelegramBackButton();
  return (
    <div className="min-h-dvh">
      <ScrollToTop />
      {!isMiniApp && <Announcement />}
      <Header />
      {isMiniApp && <Announcement />}
      <main className="pb-[calc(88px+env(safe-area-inset-bottom))] md:pb-16">
        <Outlet />
      </main>
      <TabBar />
    </div>
  );
}
