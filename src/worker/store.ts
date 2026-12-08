import { isSameOriginRequest } from '@freebuff/auth'
import { Hono } from 'hono'
import type { Address, CartLine, Order } from '../shared/types'
import { appOrigin } from './auth'
import {
  addEvent,
  ensureSchema,
  FREE_SHIPPING_OVER,
  loadOrders,
  mapOrderItem,
  mapProduct,
  moveStock,
  restockOrder,
  SHIPPING_CENTS,
  type OrderRow,
  type ProductRow,
} from './db'
import type { AppContext } from './context'
import {
  createCheckoutSession,
  stripeConfigured,
  verifyStripeSignature,
} from './payments'

const MAX_LINES = 20
const MAX_QUANTITY = 10

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function parseAddress(value: unknown): Address | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const input = value as Record<string, unknown>
  const address: Address = {
    name: text(input.name, 120),
    email: text(input.email, 200),
    line1: text(input.line1, 200),
    line2: text(input.line2, 200),
    city: text(input.city, 120),
    postalCode: text(input.postalCode, 40),
    country: text(input.country, 80),
  }
  if (
    address.name.length < 2 ||
    !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address.email) ||
    address.line1.length < 3 ||
    address.city.length < 2 ||
    !address.country
  )
    return null
  return address
}

function parseLines(value: unknown): CartLine[] | null {
  if (!Array.isArray(value) || !value.length || value.length > MAX_LINES) return null
  const lines: CartLine[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null
    const item = entry as Record<string, unknown>
    if (typeof item.productId !== 'string' || !item.productId) return null
    if (!Number.isInteger(item.quantity)) return null
    const quantity = item.quantity as number
    if (quantity < 1 || quantity > MAX_QUANTITY) return null
    lines.push({ productId: item.productId, quantity })
  }
  return lines
}

export const store = new Hono<AppContext>()

store.get('/products', async (c) => {
  const rows = await c.env.DB!.prepare(
    'SELECT * FROM products WHERE active = 1 ORDER BY created_at ASC',
  ).all<ProductRow>()
  return c.json({ products: rows.results.map(mapProduct) })
})

store.get('/products/:slug', async (c) => {
  const row = await c.env.DB!.prepare(
    'SELECT * FROM products WHERE slug = ? AND active = 1',
  )
    .bind(c.req.param('slug'))
    .first<ProductRow>()
  if (!row) return c.json({ error: 'That product is no longer available.' }, 404)
  return c.json({ product: mapProduct(row) })
})

store.get('/orders', async (c) => {
  const rows = await c.env.DB!.prepare(
    'SELECT * FROM orders WHERE user_sub = ? ORDER BY created_at DESC LIMIT 50',
  )
    .bind(c.get('user').sub)
    .all<OrderRow>()
  return c.json({ orders: await loadOrders(c.env.DB!, rows.results) })
})

store.get('/orders/:id', async (c) => {
  const row = await c.env.DB!.prepare(
    'SELECT * FROM orders WHERE id = ? AND user_sub = ?',
  )
    .bind(c.req.param('id'), c.get('user').sub)
    .first<OrderRow>()
  if (!row) return c.json({ error: 'Order not found.' }, 404)
  const [order] = await loadOrders(c.env.DB!, [row])
  return c.json({ order })
})

store.post('/checkout', async (c) => {
  const origin = appOrigin(c.req.raw, c.env)
  if (!origin || !isSameOriginRequest(c.req.raw, origin))
    return c.json({ error: 'Cross-origin request refused.' }, 403)
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
  const lines = parseLines(body?.items)
  const address = parseAddress(body?.customer)
  if (!lines || !address)
    return c.json(
      { error: 'Choose at least one item and complete the delivery details.' },
      400,
    )

  const db = c.env.DB!
  const user = c.get('user')
  const ids = lines.map((line) => line.productId)
  const placeholders = ids.map(() => '?').join(',')
  const products = await db
    .prepare(
      `SELECT * FROM products WHERE active = 1 AND id IN (${placeholders})`,
    )
    .bind(...ids)
    .all<ProductRow>()

  const priced: { row: ProductRow; quantity: number }[] = []
  for (const line of lines) {
    const row = products.results.find((product) => product.id === line.productId)
    if (!row) return c.json({ error: 'One of these items is no longer sold.' }, 409)
    const existing = priced.find((entry) => entry.row.id === row.id)
    if (existing) existing.quantity += line.quantity
    else priced.push({ row, quantity: line.quantity })
    const quantity = priced.find((entry) => entry.row.id === row.id)!.quantity
    if (row.stock < quantity)
      return c.json(
        {
          error: `Only ${row.stock} × ${row.name} left in stock. Update your bag to continue.`,
        },
        409,
      )
  }

  const subtotal = priced.reduce(
    (sum, entry) => sum + entry.row.price_cents * entry.quantity,
    0,
  )
  const shipping = subtotal >= FREE_SHIPPING_OVER ? 0 : SHIPPING_CENTS
  const now = Date.now()
  const id = crypto.randomUUID()
  const count = await db.prepare('SELECT COUNT(*) AS n FROM orders').first<{ n: number }>()
  const number = `MF-${1001 + (count?.n ?? 0)}`

  await db
    .prepare(
      `INSERT INTO orders (id, number, user_sub, email, name, status, payment_status, subtotal_cents, shipping_cents, total_cents, currency, line1, line2, city, postal_code, country, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'pending', 'unpaid', ?, ?, ?, 'usd', ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      number,
      user.sub,
      address.email,
      address.name,
      subtotal,
      shipping,
      subtotal + shipping,
      address.line1,
      address.line2,
      address.city,
      address.postalCode,
      address.country,
      now,
      now,
    )
    .run()

  for (const entry of priced) {
    await db
      .prepare(
        'INSERT INTO order_items (id, order_id, product_id, name, price_cents, quantity, image) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .bind(
        crypto.randomUUID(),
        id,
        entry.row.id,
        entry.row.name,
        entry.row.price_cents,
        entry.quantity,
        entry.row.image,
      )
      .run()
    const updated = await db
      .prepare(
        'UPDATE products SET stock = stock - ?, updated_at = ? WHERE id = ? AND stock >= ?',
      )
      .bind(entry.quantity, now, entry.row.id, entry.quantity)
      .run()
    if (!updated.meta.changes) {
      await db.prepare('DELETE FROM orders WHERE id = ?').bind(id).run()
      return c.json(
        { error: `“${entry.row.name}” just sold out. Please adjust your bag.` },
        409,
      )
    }
    await moveStock(db, entry.row.id, -entry.quantity, 'Order placed', id, user.sub)
  }
  await addEvent(db, id, 'pending', 'Order placed and stock reserved.')

  const row = await db
    .prepare('SELECT * FROM orders WHERE id = ?')
    .bind(id)
    .first<OrderRow>()
  let [order] = await loadOrders(db, [row!])

  if (!stripeConfigured(c.env)) {
    await db
      .prepare(
        "UPDATE orders SET payment_status = 'demo', status = 'paid', updated_at = ? WHERE id = ?",
      )
      .bind(Date.now(), id)
      .run()
    await addEvent(
      db,
      id,
      'paid',
      'Demo payment captured — connect Stripe to take real cards.',
    )
    ;[order] = await loadOrders(db, [(await db.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first<OrderRow>())!])
    return c.json({ order, checkoutUrl: `/orders/${id}`, demo: true }, 201)
  }

  try {
    const url = await createCheckoutSession(c.env, order!, origin)
    await db
      .prepare('UPDATE orders SET stripe_session_id = ? WHERE id = ?')
      .bind(url.split('/').pop() ?? url, id)
      .run()
    return c.json({ order, checkoutUrl: url, demo: false }, 201)
  } catch (error) {
    await restockOrder(db, id, 'Checkout failed — stock returned')
    await db
      .prepare("UPDATE orders SET status = 'cancelled', payment_status = 'unpaid' WHERE id = ?")
      .bind(id)
      .run()
    await addEvent(db, id, 'cancelled', 'Payment could not be started; stock returned.')
    return c.json(
      {
        error:
          error instanceof Error ? error.message : 'Payment could not be started.',
      },
      502,
    )
  }
})

store.post('/orders/:id/cancel', async (c) => {
  const origin = appOrigin(c.req.raw, c.env)
  if (!origin || !isSameOriginRequest(c.req.raw, origin))
    return c.json({ error: 'Cross-origin request refused.' }, 403)
  const db = c.env.DB!
  const row = await db
    .prepare('SELECT * FROM orders WHERE id = ? AND user_sub = ?')
    .bind(c.req.param('id'), c.get('user').sub)
    .first<OrderRow>()
  if (!row) return c.json({ error: 'Order not found.' }, 404)
  if (row.status !== 'pending')
    return c.json(
      { error: 'Only an unpaid order can be cancelled. Contact us for help.' },
      409,
    )
  await db
    .prepare("UPDATE orders SET status = 'cancelled', updated_at = ? WHERE id = ?")
    .bind(Date.now(), row.id)
    .run()
  await restockOrder(db, row.id, 'Order cancelled — stock returned')
  await addEvent(db, row.id, 'cancelled', 'Cancelled before payment; stock released.')
  const [order] = await loadOrders(db, [
    (await db.prepare('SELECT * FROM orders WHERE id = ?').bind(row.id).first<OrderRow>())!,
  ])
  return c.json({ order })
})

/** Stripe posts here; authenticity comes from the signed payload, not cookies. */
export async function handleStripeWebhook(
  request: Request,
  env: AppContext['Bindings'],
): Promise<Response> {
  if (!env.DB || !env.STRIPE_WEBHOOK_SECRET || !env.STRIPE_SECRET_KEY)
    return Response.json({ error: 'Stripe is not configured.' }, { status: 503 })
  await ensureSchema(env.DB)
  const payload = await request.text()
  const valid = await verifyStripeSignature(
    payload,
    request.headers.get('stripe-signature'),
    env.STRIPE_WEBHOOK_SECRET,
  )
  if (!valid) return Response.json({ error: 'Invalid signature.' }, { status: 400 })

  let event: {
    type?: string
    data?: { object?: { id?: string; metadata?: { order_id?: string } } }
  }
  try {
    event = JSON.parse(payload)
  } catch {
    return Response.json({ error: 'Invalid payload.' }, { status: 400 })
  }
  const sessionId = event.data?.object?.id
  const orderId = event.data?.object?.metadata?.order_id
  if (!sessionId && !orderId) return Response.json({ received: true })

  const db = env.DB
  const row = await db
    .prepare(
      'SELECT * FROM orders WHERE id = ? OR stripe_session_id = ? LIMIT 1',
    )
    .bind(orderId ?? '', sessionId ?? '')
    .first<OrderRow>()
  if (!row) return Response.json({ received: true })

  if (event.type === 'checkout.session.completed') {
    if (row.payment_status === 'unpaid') {
      await db
        .prepare(
          "UPDATE orders SET payment_status = 'paid', status = 'paid', stripe_session_id = ?, updated_at = ? WHERE id = ?",
        )
        .bind(sessionId ?? row.stripe_session_id, Date.now(), row.id)
        .run()
      await addEvent(db, row.id, 'paid', 'Payment received via Stripe.')
    }
  } else if (event.type === 'checkout.session.expired') {
    if (row.status === 'pending' && row.payment_status === 'unpaid') {
      await db
        .prepare(
          "UPDATE orders SET status = 'cancelled', payment_status = 'unpaid', updated_at = ? WHERE id = ?",
        )
        .bind(Date.now(), row.id)
        .run()
      await restockOrder(db, row.id, 'Checkout expired — stock returned')
      await addEvent(db, row.id, 'cancelled', 'Checkout expired; stock released.')
    }
  }
  return Response.json({ received: true })
}

export type { Order }
