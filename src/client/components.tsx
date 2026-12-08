import { useEffect, useState } from 'react'
import type { CartLine, Product, Session } from '../shared/types'
import { money, navigate, STATUS_LABEL } from './lib'

export function SignInLink({ returnTo }: { returnTo: string }) {
  return (
    <a className="btn" href={`/auth/freebuff/signin?returnTo=${encodeURIComponent(returnTo)}`}>
      Sign in
    </a>
  )
}

export function Header({
  session,
  lines,
  products,
  onOpenBag,
}: {
  session: Session | null
  lines: CartLine[]
  products: Product[]
  onOpenBag: () => void
}) {
  const count = lines.reduce((sum, line) => sum + line.quantity, 0)
  const [open, setOpen] = useState(false)
  return (
    <>
      <div className="ticker">
        <span>Free delivery over {money(15000)}</span>
        <span className="ticker-dot">·</span>
        <span>
          {session?.payments === 'stripe'
            ? 'Secure card payment with Stripe'
            : 'Demo checkout — add Stripe keys for live cards'}
        </span>
      </div>
      <header className="site-header">
        <a className="wordmark" href="/" onClick={(e) => { e.preventDefault(); navigate('/') }}>
          Meridian<span>Supply</span>
        </a>
        <nav className="main-nav" aria-label="Main">
          <a href="/shop" onClick={(e) => { e.preventDefault(); navigate('/shop') }}>Shop</a>
          <a href="/orders" onClick={(e) => { e.preventDefault(); navigate('/orders') }}>Orders</a>
          {session?.role === 'admin' && (
            <a href="/admin" onClick={(e) => { e.preventDefault(); navigate('/admin') }}>Admin</a>
          )}
        </nav>
        <div className="header-actions">
          {session?.user ? (
            <span className="who">{session.user.name || session.user.email || 'Signed in'}</span>
          ) : session?.mode === 'freebuff' ? (
            <SignInLink returnTo={window.location.pathname} />
          ) : null}
          <button className="bag" onClick={onOpenBag} aria-label={`Bag, ${count} items`}>
            Bag <span>{count}</span>
          </button>
          <button className="menu" onClick={() => setOpen((value) => !value)} aria-label="Menu">
            ☰
          </button>
        </div>
      </header>
      {open && (
        <nav className="mobile-nav">
          <a href="/shop" onClick={(e) => { e.preventDefault(); setOpen(false); navigate('/shop') }}>Shop</a>
          <a href="/orders" onClick={(e) => { e.preventDefault(); setOpen(false); navigate('/orders') }}>Orders</a>
          {session?.role === 'admin' && (
            <a href="/admin" onClick={(e) => { e.preventDefault(); setOpen(false); navigate('/admin') }}>Admin</a>
          )}
        </nav>
      )}
    </>
  )
}

export function Footer() {
  return (
    <footer className="site-footer">
      <div>
        <span className="wordmark small">Meridian<span>Supply</span></span>
        <p>Everyday objects, chosen carefully and made to be used.</p>
      </div>
      <div className="footer-cols">
        <div>
          <h4>Shop</h4>
          <a href="/shop" onClick={(e) => { e.preventDefault(); navigate('/shop') }}>All products</a>
          <a href="/orders" onClick={(e) => { e.preventDefault(); navigate('/orders') }}>Track an order</a>
        </div>
        <div>
          <h4>Help</h4>
          <p>Delivery in 3–5 working days.</p>
          <p>30-day returns on unused goods.</p>
        </div>
      </div>
      <div className="footer-base">
        <span>© {new Date().getFullYear()} Meridian Supply</span>
        <span>Built with Freebuff</span>
      </div>
    </footer>
  )
}

export function BagDrawer({
  open,
  onClose,
  lines,
  products,
  setQuantity,
  remove,
}: {
  open: boolean
  onClose: () => void
  lines: CartLine[]
  products: Product[]
  setQuantity: (id: string, quantity: number) => void
  remove: (id: string) => void
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  const items = lines
    .map((line) => ({ line, product: products.find((p) => p.id === line.productId) }))
    .filter((entry): entry is { line: CartLine; product: Product } => Boolean(entry.product))
  const subtotal = items.reduce(
    (sum, entry) => sum + entry.product.priceCents * entry.line.quantity,
    0,
  )
  return (
    <div className="drawer-wrap" role="dialog" aria-label="Your bag">
      <button className="scrim" onClick={onClose} aria-label="Close bag" />
      <aside className="drawer">
        <div className="drawer-head">
          <h2>Your bag</h2>
          <button className="icon" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {!items.length ? (
          <div className="empty-bag">
            <p>Nothing in the bag yet.</p>
            <button className="btn" onClick={() => { onClose(); navigate('/shop') }}>Browse the shop</button>
          </div>
        ) : (
          <>
            <ul className="bag-list">
              {items.map(({ product, line }) => (
                <li key={product.id}>
                  <img src={product.image} alt="" />
                  <div className="bag-line">
                    <a href={`/product/${product.slug}`} onClick={(e) => { e.preventDefault(); onClose(); navigate(`/product/${product.slug}`) }}>
                      {product.name}
                    </a>
                    <span className="muted">{money(product.priceCents)}</span>
                    <div className="qty">
                      <button onClick={() => setQuantity(product.id, line.quantity - 1)} aria-label="Decrease">−</button>
                      <span>{line.quantity}</span>
                      <button onClick={() => setQuantity(product.id, line.quantity + 1)} aria-label="Increase">+</button>
                    </div>
                  </div>
                  <button className="icon" onClick={() => remove(product.id)} aria-label={`Remove ${product.name}`}>✕</button>
                </li>
              ))}
            </ul>
            <div className="drawer-foot">
              <div className="row">
                <span>Subtotal</span>
                <strong>{money(subtotal)}</strong>
              </div>
              <p className="muted small">
                {subtotal >= 15000
                  ? 'Free delivery applied.'
                  : `${money(15000 - subtotal)} more for free delivery.`}
              </p>
              <button className="btn wide" onClick={() => { onClose(); navigate('/checkout') }}>
                Checkout
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  )
}

export function StatusPill({ status }: { status: string }) {
  return <span className={`pill pill-${status}`}>{STATUS_LABEL[status] ?? status}</span>
}

export function ProductCard({ product }: { product: Product }) {
  return (
    <article className="card">
      <a
        className="card-media"
        href={`/product/${product.slug}`}
        onClick={(e) => { e.preventDefault(); navigate(`/product/${product.slug}`) }}
      >
        <img src={product.image} alt={product.name} loading="lazy" />
        {product.stock <= 0 && <span className="sold-out">Sold out</span>}
        {product.stock > 0 && product.stock <= 6 && <span className="low-stock">Only {product.stock} left</span>}
      </a>
      <div className="card-body">
        <span className="eyebrow">{product.category}</span>
        <a
          href={`/product/${product.slug}`}
          onClick={(e) => { e.preventDefault(); navigate(`/product/${product.slug}`) }}
          className="card-title"
        >
          {product.name}
        </a>
        <span className="price">{money(product.priceCents)}</span>
      </div>
    </article>
  )
}
