import { useEffect, useState } from 'react'
import type {
  AdminStats,
  CustomerRow,
  InventoryMovement,
  Order,
  OrderStatus,
  Product,
  Role,
  Session,
} from '../../shared/types'
import { StatusPill } from '../components'
import {
  formatDateTime,
  money,
  navigate,
  ORDER_STATUSES,
  request,
  STATUS_LABEL,
} from '../lib'

const LINKS: { path: string; label: string }[] = [
  { path: '/admin', label: 'Overview' },
  { path: '/admin/orders', label: 'Orders' },
  { path: '/admin/products', label: 'Products' },
  { path: '/admin/inventory', label: 'Inventory' },
  { path: '/admin/customers', label: 'Customers' },
]

export function AdminShell({
  session,
  path,
  children,
}: {
  session: Session
  path: string
  children: React.ReactNode
}) {
  return (
    <div className="admin">
      <aside className="admin-side">
        <a className="admin-brand" href="/" onClick={(e) => { e.preventDefault(); navigate('/') }}>
          Meridian<span>Supply</span>
        </a>
        <nav>
          {LINKS.map((link) => (
            <a
              key={link.path}
              href={link.path}
              className={path === link.path ? 'active' : ''}
              onClick={(e) => { e.preventDefault(); navigate(link.path) }}
            >
              {link.label}
            </a>
          ))}
        </nav>
        <div className="admin-side-foot">
          <span className="admin-badge">{session.payments === 'stripe' ? 'Stripe live' : 'Demo payments'}</span>
          <span className="small">{session.user?.email || session.user?.name}</span>
          <form method="post" action="/auth/freebuff/signout">
            <button className="quiet small">Sign out</button>
          </form>
          <a className="small" href="/shop" onClick={(e) => { e.preventDefault(); navigate('/shop') }}>View store →</a>
        </div>
      </aside>
      <div className="admin-main">{children}</div>
    </div>
  )
}

export function AdminGuard({ session, path, children }: { session: Session | null; path: string; children: React.ReactNode }) {
  if (!session)
    return <section className="section page narrow"><p className="muted">Loading…</p></section>
  if (!session.user)
    return (
      <section className="section page narrow">
        <h1>Staff sign in</h1>
        <p>The admin panel uses the same account as the store.</p>
        <a className="btn" href={`/auth/freebuff/signin?returnTo=${encodeURIComponent(path)}`}>Sign in</a>
      </section>
    )
  if (session.role !== 'admin')
    return (
      <section className="section page narrow">
        <h1>Not your shop</h1>
        <p>This account does not have admin access. Ask the owner to upgrade it from the customers table.</p>
        <button className="btn" onClick={() => navigate('/')}>Back to the store</button>
      </section>
    )
  return <AdminShell session={session} path={path}>{children}</AdminShell>
}

function useAdminData<T>(path: string, key: string) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let live = true
    setError('')
    void request<Record<string, T>>(path)
      .then((result) => live && setData(result[key] as T))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : 'Could not load data.'))
    return () => { live = false }
  }, [path, key, version])
  return { data, error, refresh: () => setVersion((value) => value + 1), setData }
}

export function AdminDashboard() {
  const { data, error } = useAdminData<AdminStats>('/api/admin/stats', 'stats')
  if (error) return <p className="error">{error}</p>
  if (!data) return <p className="muted">Loading the numbers…</p>
  const max = Math.max(1, ...data.topProducts.map((product) => product.units))
  return (
    <>
      <header className="admin-head">
        <div><span className="eyebrow">Overview</span><h1>The shop at a glance</h1></div>
        <span className="muted small">Updated {formatDateTime(Date.now())}</span>
      </header>
      <div className="kpis">
        <div className="kpi"><span>Revenue</span><strong>{money(data.revenueCents)}</strong><small>paid orders only</small></div>
        <div className="kpi"><span>Orders</span><strong>{data.orderCount}</strong><small>{data.openOrders} still open</small></div>
        <div className="kpi"><span>Average order</span><strong>{money(data.averageOrderCents)}</strong><small>across paid orders</small></div>
        <div className="kpi"><span>Units sold</span><strong>{data.unitsSold}</strong><small>{data.lowStock.length} lines low on stock</small></div>
      </div>
      <div className="admin-columns">
        <section className="panel">
          <header className="panel-head"><h2>Best sellers</h2><a className="small" href="/shop" onClick={(e) => { e.preventDefault(); navigate('/shop') }}>View shop</a></header>
          {!data.topProducts.length ? <p className="muted">No sales yet — place a test order to see this fill in.</p> : (
            <ul className="bars">
              {data.topProducts.map((product) => (
                <li key={product.name}>
                  <div className="bar-label"><span>{product.name}</span><span className="muted small">{product.units} sold</span></div>
                  <div className="bar"><span style={{ width: `${(product.units / max) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel">
          <header className="panel-head"><h2>Low stock</h2><a className="small" href="/admin/inventory" onClick={(e) => { e.preventDefault(); navigate('/admin/inventory') }}>Inventory</a></header>
          {!data.lowStock.length ? <p className="muted">Every line is healthy.</p> : (
            <ul className="mini-list">
              {data.lowStock.map((product) => (
                <li key={product.id}>
                  <img src={product.image} alt="" />
                  <div><strong>{product.name}</strong><span className="muted small">{product.stock} left</span></div>
                  <a className="small" href="/admin/products" onClick={(e) => { e.preventDefault(); navigate('/admin/products') }}>Restock</a>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <section className="panel">
        <header className="panel-head"><h2>Recent orders</h2><a className="small" href="/admin/orders" onClick={(e) => { e.preventDefault(); navigate('/admin/orders') }}>All orders →</a></header>
        {!data.recentOrders.length ? <p className="muted">No orders yet.</p> : (
          <table className="table">
            <thead><tr><th>Order</th><th>Customer</th><th>Placed</th><th>Total</th><th>Status</th></tr></thead>
            <tbody>
              {data.recentOrders.map((order) => (
                <tr key={order.id} className="clickable" onClick={() => navigate('/admin/orders')}>
                  <td className="mono">{order.number}</td>
                  <td>{order.name}</td>
                  <td>{formatDateTime(order.createdAt)}</td>
                  <td>{money(order.totalCents)}</td>
                  <td><StatusPill status={order.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  )
}

export function AdminOrders() {
  const [status, setStatus] = useState('all')
  const { data, error, refresh } = useAdminData<Order[]>(
    `/api/admin/orders${status === 'all' ? '' : `?status=${status}`}`,
    'orders',
  )
  const [open, setOpen] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')

  async function update(order: Order, next: OrderStatus) {
    setBusy(true)
    setActionError('')
    try {
      await request(`/api/admin/orders/${order.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next, note }),
      })
      setNote('')
      refresh()
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not update the order.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <header className="admin-head">
        <div><span className="eyebrow">Fulfilment</span><h1>Orders</h1></div>
      </header>
      <div className="chips admin-chips">
        {['all', ...ORDER_STATUSES].map((entry) => (
          <button key={entry} className={`chip ${status === entry ? 'active' : ''}`} onClick={() => setStatus(entry)}>
            {entry === 'all' ? 'All' : STATUS_LABEL[entry]}
          </button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      {actionError && <p className="error">{actionError}</p>}
      {!data ? <p className="muted">Loading orders…</p> : !data.length ? <p className="empty-state">No orders in this view.</p> : (
        <div className="stack">
          {data.map((order) => (
            <article key={order.id} className="order-card">
              <button className="order-card-head" onClick={() => setOpen(open === order.id ? null : order.id)}>
                <span className="mono">{order.number}</span>
                <span>{order.name}</span>
                <span className="muted small">{formatDateTime(order.createdAt)}</span>
                <span>{money(order.totalCents)}</span>
                <StatusPill status={order.status} />
                <span aria-hidden="true">{open === order.id ? '−' : '+'}</span>
              </button>
              {open === order.id && (
                <div className="order-card-body">
                  <div className="order-card-grid">
                    <div>
                      <h3>Items</h3>
                      <ul className="summary-list compact">
                        {order.items.map((item) => (
                          <li key={item.productId}>
                            <img src={item.image} alt="" />
                            <div><strong>{item.name}</strong><span className="muted small">× {item.quantity}</span></div>
                            <span>{money(item.priceCents * item.quantity)}</span>
                          </li>
                        ))}
                      </ul>
                      <div className="row"><span>Delivery</span><span>{order.shippingCents ? money(order.shippingCents) : 'Free'}</span></div>
                      <div className="row total"><span>Total</span><strong>{money(order.totalCents)}</strong></div>
                    </div>
                    <div>
                      <h3>Deliver to</h3>
                      <address>
                        {order.name}<br />{order.address.line1}<br />
                        {order.address.line2 && <>{order.address.line2}<br /></>}
                        {order.address.city} {order.address.postalCode}<br />
                        {order.address.country}
                      </address>
                      <p className="muted small">{order.email} · payment {order.paymentStatus}</p>
                      <h3>Move this order</h3>
                      <div className="status-form">
                        <select
                          defaultValue=""
                          onChange={(event) => {
                            if (event.target.value) void update(order, event.target.value as OrderStatus)
                            event.target.value = ''
                          }}
                          disabled={busy}
                        >
                          <option value="">Change status…</option>
                          {ORDER_STATUSES.filter((entry) => entry !== order.status).map((entry) => (
                            <option key={entry} value={entry}>{STATUS_LABEL[entry]}</option>
                          ))}
                        </select>
                        <input placeholder="Note for the customer (optional)" value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} />
                      </div>
                      <div className="timeline-mini">
                        {order.events.map((event, index) => (
                          <div key={index}>
                            <span className={`dot ${event.status}`} />
                            <span><strong>{STATUS_LABEL[event.status] ?? event.status}</strong> · {event.note} <span className="muted small">{formatDateTime(event.createdAt)}</span></span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </>
  )
}

const emptyProduct = {
  name: '',
  tagline: '',
  description: '',
  price: '',
  category: 'Home',
  image: '',
  stock: '0',
  active: true,
}

export function AdminProducts() {
  const { data, error, refresh, setData } = useAdminData<Product[]>('/api/admin/products', 'products')
  const [editing, setEditing] = useState<Product | null>(null)
  const [form, setForm] = useState(emptyProduct)
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')
  const [stockEdit, setStockEdit] = useState<{ id: string; delta: string; reason: string } | null>(null)

  function startEdit(product: Product) {
    setEditing(product)
    setCreating(false)
    setFormError('')
    setForm({
      name: product.name,
      tagline: product.tagline,
      description: product.description,
      price: (product.priceCents / 100).toFixed(2),
      category: product.category,
      image: product.image,
      stock: String(product.stock),
      active: product.active,
    })
  }

  function startCreate() {
    setEditing(null)
    setCreating(true)
    setFormError('')
    setForm(emptyProduct)
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setFormError('')
    try {
      const payload = {
        name: form.name,
        tagline: form.tagline,
        description: form.description,
        priceCents: Math.round(Number(form.price) * 100),
        category: form.category,
        image: form.image,
        stock: Number(form.stock),
        active: form.active,
      }
      const result = await request<{ product: Product }>(
        editing ? `/api/admin/products/${editing.id}` : '/api/admin/products',
        { method: editing ? 'PATCH' : 'POST', body: JSON.stringify(payload) },
      )
      setData((current) => {
        if (!current) return [result.product]
        return editing
          ? current.map((product) => (product.id === result.product.id ? result.product : product))
          : [...current, result.product]
      })
      setEditing(null)
      setCreating(false)
      refresh()
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not save the product.')
    } finally {
      setBusy(false)
    }
  }

  async function archive(product: Product) {
    if (!window.confirm(`Archive ${product.name}? It will disappear from the shop.`)) return
    try {
      await request(`/api/admin/products/${product.id}`, { method: 'DELETE' })
      refresh()
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not archive the product.')
    }
  }

  async function adjustStock(product: Product) {
    if (!stockEdit || stockEdit.id !== product.id) return
    setBusy(true)
    try {
      await request(`/api/admin/products/${product.id}/stock`, {
        method: 'POST',
        body: JSON.stringify({ delta: Number(stockEdit.delta), reason: stockEdit.reason }),
      })
      setStockEdit(null)
      refresh()
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not change stock.')
    } finally {
      setBusy(false)
    }
  }

  const showForm = creating || editing
  return (
    <>
      <header className="admin-head">
        <div><span className="eyebrow">Catalogue</span><h1>Products</h1></div>
        <button className="btn" onClick={startCreate}>New product</button>
      </header>
      {error && <p className="error">{error}</p>}
      {formError && <p className="error">{formError}</p>}
      {showForm && (
        <form className="panel product-form" onSubmit={save}>
          <header className="panel-head">
            <h2>{editing ? `Edit ${editing.name}` : 'New product'}</h2>
            <button type="button" className="quiet small" onClick={() => { setCreating(false); setEditing(null) }}>Close</button>
          </header>
          <div className="form-grid">
            <label>Name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label>Category<input required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></label>
            <label className="span-2">Tagline<input value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} maxLength={160} /></label>
            <label className="span-2">Description<textarea rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
            <label>Price (USD)<input required type="number" min="1" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></label>
            <label>Stock<input required type="number" min="0" step="1" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} /></label>
            <label className="span-2">Image URL or path<input value={form.image} onChange={(e) => setForm({ ...form, image: e.target.value })} placeholder="/images/product.jpg" /></label>
            <label className="checkbox"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Visible in the shop</label>
          </div>
          <button className="btn" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Create product'}</button>
        </form>
      )}
      {!data ? <p className="muted">Loading products…</p> : (
        <table className="table">
          <thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th /></tr></thead>
          <tbody>
            {data.map((product) => (
              <tr key={product.id}>
                <td>
                  <div className="table-product">
                    <img src={product.image} alt="" />
                    <div><strong>{product.name}</strong><span className="muted small">/{product.slug}</span></div>
                  </div>
                </td>
                <td>{product.category}</td>
                <td>{money(product.priceCents)}</td>
                <td>
                  <span className={product.stock <= 6 ? 'stock-low' : ''}>{product.stock}</span>
                  <button className="text-link small" onClick={() => setStockEdit(stockEdit?.id === product.id ? null : { id: product.id, delta: '', reason: '' })}>Adjust</button>
                  {stockEdit?.id === product.id && (
                    <div className="stock-form">
                      <input type="number" placeholder="+10 or -2" value={stockEdit.delta} onChange={(e) => setStockEdit((current) => (current ? { ...current, delta: e.target.value } : current))} />
                      <input placeholder="Reason" value={stockEdit.reason} onChange={(e) => setStockEdit((current) => (current ? { ...current, reason: e.target.value } : current))} />
                      <button className="btn small" onClick={() => void adjustStock(product)} disabled={busy}>Apply</button>
                    </div>
                  )}
                </td>
                <td>{product.active ? <span className="pill pill-paid">Live</span> : <span className="pill pill-cancelled">Archived</span>}</td>
                <td className="row-actions">
                  <button className="text-link small" onClick={() => startEdit(product)}>Edit</button>
                  {product.active && <button className="text-link small" onClick={() => void archive(product)}>Archive</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}

export function AdminCustomers() {
  const { data, error, refresh } = useAdminData<CustomerRow[]>('/api/admin/customers', 'customers')
  const [busy, setBusy] = useState('')
  const [actionError, setActionError] = useState('')

  async function setRole(customer: CustomerRow, role: Role) {
    setBusy(customer.sub)
    setActionError('')
    try {
      await request(`/api/admin/customers/${encodeURIComponent(customer.sub)}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      })
      refresh()
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not change that role.')
    } finally {
      setBusy('')
    }
  }

  return (
    <>
      <header className="admin-head">
        <div><span className="eyebrow">People</span><h1>Customers</h1></div>
        <p className="muted small">Admins can see this panel, edit products and move orders.</p>
      </header>
      {error && <p className="error">{error}</p>}
      {actionError && <p className="error">{actionError}</p>}
      {!data ? <p className="muted">Loading customers…</p> : !data.length ? <p className="empty-state">No accounts yet.</p> : (
        <table className="table">
          <thead><tr><th>Customer</th><th>Joined</th><th>Orders</th><th>Spent</th><th>Role</th><th /></tr></thead>
          <tbody>
            {data.map((customer) => (
              <tr key={customer.sub}>
                <td>
                  <strong>{customer.name || 'Signed-in customer'}</strong>
                  <div className="muted small">{customer.email || 'no email on file'}</div>
                </td>
                <td>{new Date(customer.createdAt).toLocaleDateString()}</td>
                <td>{customer.orderCount}</td>
                <td>{money(customer.spentCents)}</td>
                <td><span className={`pill ${customer.role === 'admin' ? 'pill-paid' : 'pill-pending'}`}>{customer.role}</span></td>
                <td className="row-actions">
                  {customer.role === 'admin' ? (
                    <button className="text-link small" disabled={busy === customer.sub} onClick={() => void setRole(customer, 'customer')}>Make customer</button>
                  ) : (
                    <button className="text-link small" disabled={busy === customer.sub} onClick={() => void setRole(customer, 'admin')}>Make admin</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}

export function AdminInventory() {
  const { data, error } = useAdminData<InventoryMovement[]>('/api/admin/inventory', 'movements')
  const { data: products } = useAdminData<Product[]>('/api/admin/products', 'products')
  return (
    <>
      <header className="admin-head">
        <div><span className="eyebrow">Stock</span><h1>Inventory</h1></div>
        <p className="muted small">Every stock change is recorded: sales, cancellations and manual counts.</p>
      </header>
      <section className="panel">
        <header className="panel-head"><h2>Stock on hand</h2></header>
        <table className="table">
          <thead><tr><th>Product</th><th>Stock</th><th>Value at retail</th><th /></tr></thead>
          <tbody>
            {(products ?? []).map((product) => (
              <tr key={product.id}>
                <td>{product.name}</td>
                <td><span className={product.stock <= 6 ? 'stock-low' : ''}>{product.stock}</span></td>
                <td>{money(product.stock * product.priceCents)}</td>
                <td className="row-actions">
                  <button className="text-link small" onClick={() => navigate('/admin/products')}>Adjust</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {error && <p className="error">{error}</p>}
      <section className="panel">
        <header className="panel-head"><h2>Movement log</h2></header>
        {!data ? <p className="muted">Loading movements…</p> : !data.length ? <p className="muted">No stock has moved yet.</p> : (
          <table className="table">
            <thead><tr><th>When</th><th>Product</th><th>Change</th><th>Reason</th><th>Order</th></tr></thead>
            <tbody>
              {data.map((movement) => (
                <tr key={movement.id}>
                  <td>{formatDateTime(movement.createdAt)}</td>
                  <td>{movement.productName}</td>
                  <td className={movement.delta > 0 ? 'positive' : 'negative'}>{movement.delta > 0 ? `+${movement.delta}` : movement.delta}</td>
                  <td>{movement.reason}</td>
                  <td className="mono">{movement.orderNumber ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  )
}
