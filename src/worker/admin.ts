import { isSameOriginRequest } from '@freebuff/auth'
import { Hono } from 'hono'
import type {
  AdminStats,
  InventoryMovement,
  OrderStatus,
  Product,
} from '../shared/types'
import { appOrigin } from './auth'
import {
  addEvent,
  loadCustomers,
  loadMovements,
  loadOrders,
  mapProduct,
  moveStock,
  restockOrder,
  roleOf,
  type OrderRow,
  type ProductRow,
  type UserRow,
} from './db'
import type { AppContext } from './context'
import { stripeConfigured } from './payments'

const STATUSES: OrderStatus[] = [
  'pending',
  'paid',
  'packed',
  'shipped',
  'delivered',
  'cancelled',
]

const CLEARANCE: Record<OrderStatus, OrderStatus[]> = {
  pending: ['paid', 'cancelled'],
  paid: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
}

const LABELS: Record<OrderStatus, string> = {
  pending: 'Awaiting payment',
  paid: 'Payment received',
  packed: 'Packed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
}

const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)

export const admin = new Hono<AppContext>()

admin.use('*', async (c, next) => {
  const user = c.get('user')
  if ((await roleOf(c.env.DB!, user.sub)) !== 'admin')
    return c.json(
      { error: 'Admin access only. Ask an owner to upgrade your account.' },
      403,
    )
  if (!['GET', 'HEAD'].includes(c.req.method)) {
    const origin = appOrigin(c.req.raw, c.env)
    if (!origin || !isSameOriginRequest(c.req.raw, origin))
      return c.json({ error: 'Cross-origin request refused.' }, 403)
  }
  await next()
})

admin.get('/stats', async (c) => {
  const db = c.env.DB!
  const totals = await db
    .prepare(
      `SELECT
        COALESCE(SUM(CASE WHEN payment_status IN ('paid','demo') THEN total_cents ELSE 0 END), 0) AS revenue,
        COUNT(*) AS orders,
        SUM(CASE WHEN status IN ('pending','paid','packed') THEN 1 ELSE 0 END) AS open,
        COALESCE(SUM(CASE WHEN payment_status IN ('paid','demo') THEN 1 ELSE 0 END), 0) AS paid_orders
       FROM orders`,
    )
    .first<{ revenue: number; orders: number; open: number | null; paid_orders: number }>()
  const units = await db
    .prepare(
      `SELECT COALESCE(SUM(i.quantity), 0) AS units FROM order_items i
       JOIN orders o ON o.id = i.order_id
       WHERE o.payment_status IN ('paid','demo')`,
    )
    .first<{ units: number }>()
  const lowStock = await db
    .prepare(
      'SELECT * FROM products WHERE active = 1 AND stock <= 6 ORDER BY stock ASC LIMIT 8',
    )
    .all<ProductRow>()
  const recent = await db
    .prepare('SELECT * FROM orders ORDER BY created_at DESC LIMIT 6')
    .all<OrderRow>()
  const top = await db
    .prepare(
      `SELECT i.name, SUM(i.quantity) AS units, SUM(i.quantity * i.price_cents) AS revenue
       FROM order_items i JOIN orders o ON o.id = i.order_id
       WHERE o.payment_status IN ('paid','demo')
       GROUP BY i.name ORDER BY units DESC LIMIT 5`,
    )
    .all<{ name: string; units: number; revenue: number }>()
  const paidOrders = totals?.paid_orders ?? 0
  const stats: AdminStats = {
    revenueCents: totals?.revenue ?? 0,
    orderCount: totals?.orders ?? 0,
    openOrders: totals?.open ?? 0,
    unitsSold: units?.units ?? 0,
    averageOrderCents: paidOrders
      ? Math.round((totals?.revenue ?? 0) / paidOrders)
      : 0,
    lowStock: lowStock.results.map(mapProduct),
    recentOrders: await loadOrders(db, recent.results),
    topProducts: top.results.map((row) => ({
      name: row.name,
      units: row.units,
      revenueCents: row.revenue,
    })),
  }
  return c.json({ stats })
})

admin.get('/products', async (c) => {
  const rows = await c.env.DB!.prepare(
    'SELECT * FROM products ORDER BY active DESC, created_at ASC',
  ).all<ProductRow>()
  return c.json({ products: rows.results.map(mapProduct) })
})

function readProduct(body: unknown): {
  name: string
  slug: string
  tagline: string
  description: string
  priceCents: number
  category: string
  image: string
  stock: number
  active: boolean
} | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const input = body as Record<string, unknown>
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  const priceCents = input.priceCents
  const stock = input.stock
  if (name.length < 2 || name.length > 120) return null
  if (typeof priceCents !== 'number' || !Number.isInteger(priceCents)) return null
  if (priceCents < 100 || priceCents > 5_000_000) return null
  if (typeof stock !== 'number' || !Number.isInteger(stock)) return null
  if (stock < 0 || stock > 100_000) return null
  const image = typeof input.image === 'string' ? input.image.trim().slice(0, 400) : ''
  return {
    name,
    slug:
      typeof input.slug === 'string' && slugify(input.slug)
        ? slugify(input.slug)
        : slugify(name),
    tagline:
      typeof input.tagline === 'string' ? input.tagline.trim().slice(0, 160) : '',
    description:
      typeof input.description === 'string'
        ? input.description.trim().slice(0, 4000)
        : '',
    priceCents,
    category:
      typeof input.category === 'string' && input.category.trim()
        ? input.category.trim().slice(0, 60)
        : 'Goods',
    image,
    stock,
    active: input.active !== false,
  }
}

admin.post('/products', async (c) => {
  const input = readProduct(await c.req.json().catch(() => null))
  if (!input)
    return c.json(
      {
        error:
          'Provide a name, a price of at least $1.00 and a whole-number stock level.',
      },
      400,
    )
  const existing = await c.env.DB!.prepare('SELECT id FROM products WHERE slug = ?')
    .bind(input.slug)
    .first()
  if (existing) return c.json({ error: 'That URL slug is already used.' }, 409)
  const now = Date.now()
  const id = crypto.randomUUID()
  await c.env.DB!.prepare(
    `INSERT INTO products (id, slug, name, tagline, description, price_cents, category, image, stock, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      input.slug,
      input.name,
      input.tagline,
      input.description,
      input.priceCents,
      input.category,
      input.image,
      input.stock,
      input.active ? 1 : 0,
      now,
      now,
    )
    .run()
  if (input.stock > 0)
    await moveStock(c.env.DB!, id, input.stock, 'Initial stock', null, c.get('user').sub)
  const row = await c.env.DB!.prepare('SELECT * FROM products WHERE id = ?')
    .bind(id)
    .first<ProductRow>()
  return c.json({ product: mapProduct(row!) }, 201)
})

admin.patch('/products/:id', async (c) => {
  const db = c.env.DB!
  const current = await db
    .prepare('SELECT * FROM products WHERE id = ?')
    .bind(c.req.param('id'))
    .first<ProductRow>()
  if (!current) return c.json({ error: 'Product not found.' }, 404)
  const body = await c.req.json().catch(() => null)
  const input = readProduct({ ...mapProduct(current), ...(body as object) })
  if (!input) return c.json({ error: 'Those product details are not valid.' }, 400)
  const clash = await db
    .prepare('SELECT id FROM products WHERE slug = ? AND id <> ?')
    .bind(input.slug, current.id)
    .first()
  if (clash) return c.json({ error: 'That URL slug is already used.' }, 409)
  const delta = input.stock - current.stock
  await db
    .prepare(
      `UPDATE products SET slug = ?, name = ?, tagline = ?, description = ?, price_cents = ?, category = ?, image = ?, stock = ?, active = ?, updated_at = ? WHERE id = ?`,
    )
    .bind(
      input.slug,
      input.name,
      input.tagline,
      input.description,
      input.priceCents,
      input.category,
      input.image,
      input.stock,
      input.active ? 1 : 0,
      Date.now(),
      current.id,
    )
    .run()
  if (delta !== 0)
    await moveStock(
      db,
      current.id,
      delta,
      'Manual correction',
      null,
      c.get('user').sub,
    )
  const row = await db.prepare('SELECT * FROM products WHERE id = ?')
    .bind(current.id)
    .first<ProductRow>()
  return c.json({ product: mapProduct(row!) })
})

admin.delete('/products/:id', async (c) => {
  const row = await c.env.DB!.prepare(
    'UPDATE products SET active = 0, updated_at = ? WHERE id = ? RETURNING *',
  )
    .bind(Date.now(), c.req.param('id'))
    .first<ProductRow>()
  if (!row) return c.json({ error: 'Product not found.' }, 404)
  return c.json({ product: mapProduct(row) })
})

admin.post('/products/:id/stock', async (c) => {
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
  const delta = body?.delta
  const reason =
    typeof body?.reason === 'string' && body.reason.trim()
      ? body.reason.trim().slice(0, 120)
      : 'Manual adjustment'
  if (typeof delta !== 'number' || !Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 10_000)
    return c.json({ error: 'Enter a whole-number change to stock.' }, 400)
  const db = c.env.DB!
  const current = await db
    .prepare('SELECT * FROM products WHERE id = ?')
    .bind(c.req.param('id'))
    .first<ProductRow>()
  if (!current) return c.json({ error: 'Product not found.' }, 404)
  if (current.stock + delta < 0)
    return c.json({ error: 'Stock cannot go below zero.' }, 409)
  await db
    .prepare('UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ?')
    .bind(delta, Date.now(), current.id)
    .run()
  await moveStock(db, current.id, delta, reason, null, c.get('user').sub)
  const row = await db.prepare('SELECT * FROM products WHERE id = ?')
    .bind(current.id)
    .first<ProductRow>()
  return c.json({ product: mapProduct(row!) })
})

admin.get('/orders', async (c) => {
  const status = c.req.query('status')
  const rows = STATUSES.includes(status as OrderStatus)
    ? await c.env.DB!.prepare(
        'SELECT * FROM orders WHERE status = ? ORDER BY created_at DESC LIMIT 200',
      )
        .bind(status!)
        .all<OrderRow>()
    : await c.env.DB!.prepare(
        'SELECT * FROM orders ORDER BY created_at DESC LIMIT 200',
      ).all<OrderRow>()
  return c.json({ orders: await loadOrders(c.env.DB!, rows.results) })
})

admin.patch('/orders/:id/status', async (c) => {
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
  const status = body?.status as OrderStatus
  if (!STATUSES.includes(status))
    return c.json({ error: 'Choose a valid order status.' }, 400)
  const db = c.env.DB!
  const row = await db
    .prepare('SELECT * FROM orders WHERE id = ?')
    .bind(c.req.param('id'))
    .first<OrderRow>()
  if (!row) return c.json({ error: 'Order not found.' }, 404)
  if (row.status === status) return c.json({ error: 'That is already the status.' }, 409)
  if (!CLEARANCE[row.status].includes(status))
    return c.json(
      {
        error: `An order that is ${LABELS[row.status].toLowerCase()} cannot move to ${LABELS[status].toLowerCase()}.`,
      },
      409,
    )
  if (status === 'shipped' && row.payment_status === 'unpaid')
    return c.json({ error: 'This order has not been paid yet.' }, 409)
  const note =
    typeof body?.note === 'string' && body.note.trim()
      ? body.note.trim().slice(0, 300)
      : ''
  await db
    .prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?')
    .bind(status, Date.now(), row.id)
    .run()
  if (status === 'cancelled') await restockOrder(db, row.id, 'Order cancelled — stock returned')
  await addEvent(db, row.id, status, note || LABELS[status])
  const [order] = await loadOrders(db, [
    (await db.prepare('SELECT * FROM orders WHERE id = ?').bind(row.id).first<OrderRow>())!,
  ])
  return c.json({ order })
})

admin.get('/customers', async (c) => {
  return c.json({ customers: await loadCustomers(c.env.DB!) })
})

admin.patch('/customers/:sub/role', async (c) => {
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
  const role = body?.role
  if (role !== 'admin' && role !== 'customer')
    return c.json({ error: 'Choose either admin or customer.' }, 400)
  const db = c.env.DB!
  const target = await db
    .prepare('SELECT * FROM users WHERE sub = ?')
    .bind(c.req.param('sub'))
    .first<UserRow>()
  if (!target) return c.json({ error: 'Customer not found.' }, 404)
  if (target.sub === c.get('user').sub && role === 'customer')
    return c.json({ error: 'You cannot remove your own admin access.' }, 409)
  await db.prepare('UPDATE users SET role = ? WHERE sub = ?').bind(role, target.sub).run()
  return c.json({ ok: true, role })
})

admin.get('/inventory', async (c) => {
  const movements: InventoryMovement[] = await loadMovements(c.env.DB!)
  return c.json({ movements })
})

admin.get('/settings', (c) =>
  c.json({
    payments: stripeConfigured(c.env) ? 'stripe' : 'demo',
    webhookReady: Boolean(c.env.STRIPE_WEBHOOK_SECRET),
  }),
)

export type { Product }
