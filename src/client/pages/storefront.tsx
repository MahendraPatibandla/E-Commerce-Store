import { useEffect, useMemo, useState } from 'react'
import type {
  CartLine,
  Order,
  Product,
  Session,
} from '../../shared/types'
import { ProductCard, SignInLink, StatusPill } from '../components'
import {
  formatDate,
  formatDateTime,
  money,
  navigate,
  request,
  STATUS_LABEL,
} from '../lib'

export function Home({ products }: { products: Product[] }) {
  const categories = [...new Set(products.map((product) => product.category))]
  const featured = products.filter((product) => product.stock > 0).slice(0, 4)
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow">Considered goods · Est. 2026</span>
          <h1>Objects that earn their place.</h1>
          <p>
            A small catalogue of lamps, linens and stoneware, made in short runs by
            people we know. Nothing here needs to be replaced next year.
          </p>
          <div className="hero-actions">
            <button className="btn" onClick={() => navigate('/shop')}>Shop everything</button>
            <a className="text-link" href="#/shop" onClick={(e) => { e.preventDefault(); navigate('/shop') }}>
              Browse by category →
            </a>
          </div>
          <dl className="hero-facts">
            <div><dt>Made in</dt><dd>Short runs</dd></div>
            <div><dt>Delivery</dt><dd>3–5 days</dd></div>
            <div><dt>Returns</dt><dd>30 days</dd></div>
          </dl>
        </div>
        <div className="hero-media">
          <img src="/images/hero.jpg" alt="A sunlit desk with a brass lamp and stoneware mug" />
          <p className="hero-caption">The desk set — from $74</p>
        </div>
      </section>

      <section className="category-strip" aria-label="Categories">
        {categories.map((category) => (
          <button key={category} className="category-chip" onClick={() => navigate(`/shop?category=${encodeURIComponent(category)}`)}>
            <span>{category}</span>
            <span aria-hidden="true">→</span>
          </button>
        ))}
      </section>

      <section className="section">
        <header className="section-head">
          <div>
            <span className="eyebrow">The shelf</span>
            <h2>Most reached for</h2>
          </div>
          <button className="text-link" onClick={() => navigate('/shop')}>All products →</button>
        </header>
        <div className="grid">
          {featured.map((product) => <ProductCard key={product.id} product={product} />)}
        </div>
      </section>

      <section className="story">
        <div className="story-copy">
          <span className="eyebrow">Why a small shop</span>
          <h2>We would rather stock eight things properly than eight hundred badly.</h2>
          <p>
            Each piece is chosen for how it wears, not how it photographs. We buy in
            small quantities, keep the rest of the range honest and tell you when
            something is nearly gone.
          </p>
          <ul className="story-list">
            <li><strong>Small batches.</strong> Stock is counted to the piece and shown live on every product.</li>
            <li><strong>Tracked orders.</strong> Every order has a timeline from payment to delivery.</li>
            <li><strong>Real people.</strong> Questions go to the shop, not a queue.</li>
          </ul>
        </div>
        <div className="story-media">
          <img src="/images/kiln-mugs.jpg" alt="Speckled stoneware mugs" />
          <img src="/images/meridian-throw.jpg" alt="Undyed lambswool throw" />
        </div>
      </section>
    </>
  )
}

export function Shop({ products, loading }: { products: Product[]; loading: boolean }) {
  const params = new URLSearchParams(window.location.search)
  const [category, setCategory] = useState(params.get('category') ?? 'All')
  const [sort, setSort] = useState('featured')
  const [query, setQuery] = useState('')
  const categories = ['All', ...new Set(products.map((product) => product.category))]
  const visible = useMemo(() => {
    const filtered = products.filter(
      (product) =>
        (category === 'All' || product.category === category) &&
        (!query.trim() ||
          `${product.name} ${product.tagline} ${product.category}`
            .toLowerCase()
            .includes(query.trim().toLowerCase())),
    )
    if (sort === 'price-asc') return [...filtered].sort((a, b) => a.priceCents - b.priceCents)
    if (sort === 'price-desc') return [...filtered].sort((a, b) => b.priceCents - a.priceCents)
    if (sort === 'name') return [...filtered].sort((a, b) => a.name.localeCompare(b.name))
    return filtered
  }, [products, category, sort, query])

  return (
    <section className="section page">
      <header className="page-head">
        <div>
          <span className="eyebrow">The catalogue</span>
          <h1>Everything in the shop</h1>
        </div>
        <p className="page-lede">
          {products.length} pieces, each in stock until it is not. Live counts, no
          backorders.
        </p>
      </header>
      <div className="shop-tools">
        <div className="chips">
          {categories.map((entry) => (
            <button
              key={entry}
              className={`chip ${category === entry ? 'active' : ''}`}
              onClick={() => setCategory(entry)}
            >
              {entry}
            </button>
          ))}
        </div>
        <div className="shop-controls">
          <label className="search">
            <span className="sr-only">Search products</span>
            <input
              type="search"
              placeholder="Search the shop"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <label className="select">
            <span className="sr-only">Sort products</span>
            <select value={sort} onChange={(event) => setSort(event.target.value)}>
              <option value="featured">Featured</option>
              <option value="price-asc">Price, low to high</option>
              <option value="price-desc">Price, high to low</option>
              <option value="name">Name</option>
            </select>
          </label>
        </div>
      </div>
      {loading ? (
        <p className="muted">Loading the shelf…</p>
      ) : !visible.length ? (
        <p className="empty-state">Nothing matches that yet. Try another category.</p>
      ) : (
        <div className="grid">
          {visible.map((product) => <ProductCard key={product.id} product={product} />)}
        </div>
      )}
    </section>
  )
}

export function ProductPage({
  slug,
  products,
  onAdd,
  onOpenBag,
}: {
  slug: string
  products: Product[]
  onAdd: (product: Product, quantity: number) => void
  onOpenBag: () => void
}) {
  const product = products.find((entry) => entry.slug === slug)
  const [quantity, setQuantity] = useState(1)
  const [added, setAdded] = useState(false)
  useEffect(() => {
    setQuantity(1)
    setAdded(false)
  }, [slug])

  if (!product)
    return (
      <section className="section page narrow">
        <h1>Not in the shop</h1>
        <p>This piece may have sold out for good.</p>
        <button className="btn" onClick={() => navigate('/shop')}>Back to the shop</button>
      </section>
    )

  const max = Math.min(product.stock, 10)
  return (
    <section className="section page product-page">
      <button className="text-link back" onClick={() => navigate('/shop')}>← All products</button>
      <div className="product-detail">
        <div className="product-media">
          <img src={product.image} alt={product.name} />
        </div>
        <div className="product-info">
          <span className="eyebrow">{product.category}</span>
          <h1>{product.name}</h1>
          <p className="tagline">{product.tagline}</p>
          <p className="price large">{money(product.priceCents)}</p>
          <p className="muted small">
            {product.stock > 0
              ? `${product.stock} in stock · ships in 1–2 days`
              : 'Sold out — check back soon'}
          </p>
          <div className="buy-row">
            <div className="qty large">
              <button onClick={() => setQuantity((value) => Math.max(1, value - 1))} disabled={quantity <= 1} aria-label="Decrease quantity">−</button>
              <span>{quantity}</span>
              <button onClick={() => setQuantity((value) => Math.min(max || 1, value + 1))} disabled={quantity >= max} aria-label="Increase quantity">+</button>
            </div>
            <button
              className="btn"
              disabled={product.stock <= 0}
              onClick={() => {
                onAdd(product, quantity)
                setAdded(true)
                onOpenBag()
              }}
            >
              {product.stock <= 0 ? 'Sold out' : added ? 'Added to bag' : 'Add to bag'}
            </button>
          </div>
          <div className="product-notes">
            <p>{product.description}</p>
            <dl className="detail-list">
              <div><dt>Delivery</dt><dd>Free over {money(15000)}, otherwise {money(800)}</dd></div>
              <div><dt>Returns</dt><dd>30 days, unused and in original packaging</dd></div>
              <div><dt>Support</dt><dd>Reply to your order email and a person answers</dd></div>
            </dl>
          </div>
        </div>
      </div>
      <div className="section more-from">
        <header className="section-head"><h2>More from the shelf</h2></header>
        <div className="grid">
          {products
            .filter((entry) => entry.id !== product.id)
            .slice(0, 3)
            .map((entry) => <ProductCard key={entry.id} product={entry} />)}
        </div>
      </div>
    </section>
  )
}

export function Checkout({
  session,
  products,
  lines,
  clear,
}: {
  session: Session | null
  products: Product[]
  lines: CartLine[]
  clear: () => void
}) {
  const cancelled = new URLSearchParams(window.location.search).get('checkout') === 'cancelled'
  const items = lines
    .map((line) => ({ line, product: products.find((entry) => entry.id === line.productId) }))
    .filter((entry): entry is { line: CartLine; product: Product } => Boolean(entry.product))
  const subtotal = items.reduce((sum, entry) => sum + entry.product.priceCents * entry.line.quantity, 0)
  const shipping = subtotal >= 15000 ? 0 : 800
  const [form, setForm] = useState({
    name: session?.user?.name ?? '',
    email: session?.user?.email ?? '',
    line1: '',
    line2: '',
    city: '',
    postalCode: '',
    country: 'United States',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await request<{ order: Order; checkoutUrl: string; demo: boolean }>(
        '/api/checkout',
        {
          method: 'POST',
          body: JSON.stringify({
            items: items.map((entry) => ({
              productId: entry.product.id,
              quantity: entry.line.quantity,
            })),
            customer: form,
          }),
        },
      )
      clear()
      if (result.demo) navigate(`/orders/${result.order.id}?checkout=demo`)
      else window.location.href = result.checkoutUrl
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Checkout could not be completed.')
      setBusy(false)
    }
  }

  if (!items.length)
    return (
      <section className="section page narrow">
        <h1>Your bag is empty</h1>
        <p>Add something from the shelf to check out.</p>
        <button className="btn" onClick={() => navigate('/shop')}>Go to the shop</button>
      </section>
    )

  if (!session?.user)
    return (
      <section className="section page narrow">
        <span className="eyebrow">Checkout</span>
        <h1>Sign in to place an order</h1>
        <p>
          Orders are tied to your account so you can follow every step from payment to
          delivery. Your bag is saved.
        </p>
        <div className="hero-actions">
          <SignInLink returnTo="/checkout" />
          <button className="btn ghost" onClick={() => navigate('/shop')}>Keep shopping</button>
        </div>
      </section>
    )

  return (
    <section className="section page checkout-page">
      <div className="checkout-form">
        <span className="eyebrow">Checkout</span>
        <h1>Delivery details</h1>
        {cancelled && (
          <p className="notice">
            Payment was cancelled. Your order was saved as awaiting payment — you can
            cancel it from your orders page to release the stock.
          </p>
        )}
        <form onSubmit={submit}>
          <fieldset>
            <legend>Who is it for</legend>
            <label>Full name<input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label>Email<input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
          </fieldset>
          <fieldset>
            <legend>Where it goes</legend>
            <label>Address<input required minLength={3} value={form.line1} onChange={(e) => setForm({ ...form, line1: e.target.value })} /></label>
            <label>Apartment, floor <span className="optional">(optional)</span><input value={form.line2} onChange={(e) => setForm({ ...form, line2: e.target.value })} /></label>
            <div className="two-up">
              <label>City<input required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></label>
              <label>Postal code<input value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} /></label>
            </div>
            <label>Country<input required value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} /></label>
          </fieldset>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn wide" disabled={busy}>
            {busy ? 'Placing order…' : `Place order · ${money(subtotal + shipping)}`}
          </button>
          <p className="muted small">
            {session.payments === 'stripe'
              ? 'You will be sent to Stripe to pay by card. Stock is reserved when the order is placed.'
              : 'Demo checkout: no card is charged. Add STRIPE_SECRET_KEY in Sites secrets to take real payments.'}
          </p>
        </form>
      </div>
      <aside className="summary">
        <h2>Order summary</h2>
        <ul>
          {items.map(({ product, line }) => (
            <li key={product.id}>
              <img src={product.image} alt="" />
              <div>
                <strong>{product.name}</strong>
                <span className="muted small">× {line.quantity}</span>
              </div>
              <span>{money(product.priceCents * line.quantity)}</span>
            </li>
          ))}
        </ul>
        <div className="row"><span>Subtotal</span><span>{money(subtotal)}</span></div>
        <div className="row"><span>Delivery</span><span>{shipping ? money(shipping) : 'Free'}</span></div>
        <div className="row total"><span>Total</span><strong>{money(subtotal + shipping)}</strong></div>
      </aside>
    </section>
  )
}

export function Orders({ session }: { session: Session | null }) {
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!session?.user) {
      setLoading(false)
      return
    }
    let live = true
    void request<{ orders: Order[] }>('/api/orders')
      .then((result) => live && setOrders(result.orders))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : 'Could not load orders.'))
      .finally(() => live && setLoading(false))
    return () => { live = false }
  }, [session?.user])

  if (!session?.user)
    return (
      <section className="section page narrow">
        <h1>Your orders</h1>
        <p>Sign in to see every order and follow its progress.</p>
        <SignInLink returnTo="/orders" />
      </section>
    )

  return (
    <section className="section page">
      <header className="page-head">
        <div><span className="eyebrow">Account</span><h1>Your orders</h1></div>
        <p className="page-lede">Each order shows live status, items and delivery details.</p>
      </header>
      {loading ? <p className="muted">Loading orders…</p> : error ? <p className="error">{error}</p> : !orders.length ? (
        <div className="empty-state">
          <p>No orders yet.</p>
          <button className="btn" onClick={() => navigate('/shop')}>Find something to keep</button>
        </div>
      ) : (
        <ul className="order-list">
          {orders.map((order) => (
            <li key={order.id}>
              <div className="order-top">
                <div>
                  <a className="order-number" href={`/orders/${order.id}`} onClick={(e) => { e.preventDefault(); navigate(`/orders/${order.id}`) }}>
                    {order.number}
                  </a>
                  <span className="muted small"> · {formatDate(order.createdAt)}</span>
                </div>
                <StatusPill status={order.status} />
              </div>
              <div className="order-items">
                {order.items.map((item) => (
                  <img key={item.productId} src={item.image} alt={item.name} title={item.name} />
                ))}
                <p className="muted small">
                  {order.items.reduce((sum, item) => sum + item.quantity, 0)} item(s)
                </p>
                <strong className="order-total">{money(order.totalCents)}</strong>
              </div>
              <div className="order-actions">
                <button className="text-link" onClick={() => navigate(`/orders/${order.id}`)}>
                  View tracking →
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function OrderDetail({ id, session }: { id: string; session: Session | null }) {
  const [order, setOrder] = useState<Order | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const demo = new URLSearchParams(window.location.search).get('checkout')
  useEffect(() => {
    if (!session?.user) return
    let live = true
    void request<{ order: Order }>(`/api/orders/${id}`)
      .then((result) => live && setOrder(result.order))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : 'Could not load that order.'))
    return () => { live = false }
  }, [id, session?.user])

  async function cancel() {
    setBusy(true)
    try {
      const result = await request<{ order: Order }>(`/api/orders/${id}/cancel`, { method: 'POST' })
      setOrder(result.order)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not cancel that order.')
    } finally {
      setBusy(false)
    }
  }

  if (!session?.user)
    return (
      <section className="section page narrow">
        <h1>Sign in to view this order</h1>
        <SignInLink returnTo={`/orders/${id}`} />
      </section>
    )
  if (error)
    return (
      <section className="section page narrow">
        <h1>Order unavailable</h1>
        <p>{error}</p>
        <button className="btn" onClick={() => navigate('/orders')}>Back to orders</button>
      </section>
    )
  if (!order)
    return <section className="section page narrow"><p className="muted">Loading order…</p></section>

  const steps = ['paid', 'packed', 'shipped', 'delivered']
  const reached = order.status === 'cancelled' ? -1 : steps.indexOf(order.status)
  return (
    <section className="section page order-page">
      <button className="text-link back" onClick={() => navigate('/orders')}>← All orders</button>
      {demo === 'demo' && (
        <p className="notice">
          Order placed in demo mode. No card was charged. Connect Stripe in Sites
          secrets to accept live payments.
        </p>
      )}
      {demo === 'success' && order.paymentStatus === 'paid' && (
        <p className="notice good">Payment confirmed. We are picking your order now.</p>
      )}
      <div className="order-head">
        <div>
          <span className="eyebrow">Order</span>
          <h1>{order.number}</h1>
          <p className="muted small">Placed {formatDateTime(order.createdAt)} · {money(order.totalCents)}</p>
        </div>
        <div className="order-head-right">
          <StatusPill status={order.status} />
          {order.status === 'pending' && (
            <button className="btn ghost small" onClick={() => void cancel()} disabled={busy}>
              {busy ? 'Cancelling…' : 'Cancel order'}
            </button>
          )}
        </div>
      </div>

      <div className="tracking">
        <div className="tracking-bar">
          {steps.map((step, index) => (
            <div key={step} className={`track-step ${index <= reached ? 'done' : ''}`}>
              <span className="dot" />
              <span>{STATUS_LABEL[step]}</span>
            </div>
          ))}
        </div>
        {order.status === 'cancelled' && (
          <p className="pill pill-cancelled">Cancelled — stock returned to the shelf</p>
        )}
      </div>

      <div className="order-columns">
        <div>
          <h2>Timeline</h2>
          <ol className="timeline">
            {order.events.map((event, index) => (
              <li key={`${event.createdAt}-${index}`}>
                <span className={`dot ${event.status}`} />
                <div>
                  <strong>{STATUS_LABEL[event.status] ?? event.status}</strong>
                  {event.note && <p>{event.note}</p>}
                  <time>{formatDateTime(event.createdAt)}</time>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <div>
          <h2>Items</h2>
          <ul className="summary-list">
            {order.items.map((item) => (
              <li key={item.productId}>
                <img src={item.image} alt="" />
                <div><strong>{item.name}</strong><span className="muted small">× {item.quantity}</span></div>
                <span>{money(item.priceCents * item.quantity)}</span>
              </li>
            ))}
          </ul>
          <div className="row"><span>Subtotal</span><span>{money(order.subtotalCents)}</span></div>
          <div className="row"><span>Delivery</span><span>{order.shippingCents ? money(order.shippingCents) : 'Free'}</span></div>
          <div className="row total"><span>Total</span><strong>{money(order.totalCents)}</strong></div>
          <h2 className="spaced">Delivering to</h2>
          <address>
            {order.name}<br />
            {order.address.line1}<br />
            {order.address.line2 && <>{order.address.line2}<br /></>}
            {order.address.city} {order.address.postalCode}<br />
            {order.address.country}
          </address>
          <p className="muted small">{order.email}</p>
        </div>
      </div>
    </section>
  )
}
