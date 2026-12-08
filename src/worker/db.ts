import type {
  CustomerRow,
  InventoryMovement,
  Order,
  OrderEvent,
  OrderItem,
  OrderStatus,
  Product,
  Role,
} from '../shared/types'

export const FREE_SHIPPING_OVER = 15_000
export const SHIPPING_CENTS = 800

const schema = [
  `CREATE TABLE IF NOT EXISTS users (
    sub TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'customer',
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    tagline TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    price_cents INTEGER NOT NULL,
    category TEXT NOT NULL,
    image TEXT NOT NULL DEFAULT '',
    stock INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    number TEXT NOT NULL UNIQUE,
    user_sub TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    payment_status TEXT NOT NULL DEFAULT 'unpaid',
    subtotal_cents INTEGER NOT NULL,
    shipping_cents INTEGER NOT NULL,
    total_cents INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'usd',
    line1 TEXT NOT NULL DEFAULT '',
    line2 TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '',
    postal_code TEXT NOT NULL DEFAULT '',
    country TEXT NOT NULL DEFAULT '',
    stripe_session_id TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS orders_user_created ON orders(user_sub, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS orders_created ON orders(created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS order_items (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    name TEXT NOT NULL,
    price_cents INTEGER NOT NULL,
    quantity INTEGER NOT NULL,
    image TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE INDEX IF NOT EXISTS order_items_order ON order_items(order_id)`,
  `CREATE TABLE IF NOT EXISTS order_events (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    status TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS order_events_order ON order_events(order_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS inventory_movements (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL,
    delta INTEGER NOT NULL,
    reason TEXT NOT NULL,
    order_id TEXT,
    actor_sub TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS inventory_movements_created ON inventory_movements(created_at DESC)`,
]

const seedProducts = [
  {
    slug: 'aurora-desk-lamp',
    name: 'Aurora Desk Lamp',
    tagline: 'Warm, dimmable light with a turned brass stem.',
    description:
      'A compact task lamp with a solid brass stem, powder-coated steel shade and a stepless dimmer built into the base. The 2700K bulb casts a soft, even pool of light that is easy on the eyes for late work. Designed to sit on a shelf or a narrow desk without taking over the room.',
    price: 18_900,
    category: 'Lighting',
    image: '/images/aurora-lamp.jpg',
    stock: 14,
  },
  {
    slug: 'meridian-wool-throw',
    name: 'Meridian Wool Throw',
    tagline: 'Undyed lambswool, woven in a small mill.',
    description:
      'A generous 130 × 180 cm throw woven from undyed lambswool, with a hand-knotted fringe and a weight that holds its shape. Softens with every wash and stays warm without feeling heavy. Made in small runs, so colours vary slightly from piece to piece.',
    price: 12_800,
    category: 'Home',
    image: '/images/meridian-throw.jpg',
    stock: 22,
  },
  {
    slug: 'kiln-mug-set',
    name: 'Kiln Mug Set',
    tagline: 'Four stoneware mugs, glazed inside and out.',
    description:
      'Four 300 ml mugs thrown in stoneware and finished with a speckled oatmeal glaze. Thick walls hold heat, the handle is shaped for a full grip, and each mug is dishwasher and microwave safe. Small variations in glaze are part of the finish.',
    price: 6_400,
    category: 'Kitchen',
    image: '/images/kiln-mugs.jpg',
    stock: 40,
  },
  {
    slug: 'atlas-field-notebook',
    name: 'Atlas Field Notebook',
    tagline: 'Pocket notes that survive a wet afternoon.',
    description:
      'A 96-page notebook with weather-resistant paper, a stitched spine that opens flat and a cover board that does not curl. Ruled in a light grey grid that stays out of the way. At 9 × 14 cm it fits a jacket pocket, a glovebox or a back pocket.',
    price: 2_800,
    category: 'Paper',
    image: '/images/atlas-notebook.jpg',
    stock: 120,
  },
  {
    slug: 'drift-linen-apron',
    name: 'Drift Linen Apron',
    tagline: 'Heavy linen, cross-back straps, deep pockets.',
    description:
      'Washed European linen with cross-back straps that keep weight off the neck, a doubled front panel and two deep pockets for a towel and a thermometer. Long enough for tall cooks, soft enough to wear all day. Machine washable; it only gets better.',
    price: 7_800,
    category: 'Kitchen',
    image: '/images/drift-apron.jpg',
    stock: 18,
  },
  {
    slug: 'harbor-canvas-tote',
    name: 'Harbor Canvas Tote',
    tagline: 'Waxed canvas, riveted handles, honest wear.',
    description:
      'A 20 litre tote in 18 oz waxed canvas with bridle leather handles fixed by solid brass rivets. Holds a laptop, a market shop or a beach day, and the base is reinforced so it stands up on its own. The wax finish marks and patinas as it is used.',
    price: 11_200,
    category: 'Carry',
    image: '/images/harbor-tote.jpg',
    stock: 26,
  },
  {
    slug: 'stoneware-vase',
    name: 'Stoneware Vase',
    tagline: 'A quiet shape for a few stems.',
    description:
      'A hand-thrown vase in matte stoneware with a narrow neck that holds a small bunch upright without a frog. Watertight glaze inside, raw clay outside. Around 24 cm tall, which suits a few branches or a single stem.',
    price: 9_600,
    category: 'Home',
    image: '/images/stoneware-vase.jpg',
    stock: 9,
  },
  {
    slug: 'brass-desk-tray',
    name: 'Brass Desk Tray',
    tagline: 'A landing place for the small things.',
    description:
      'A shallow tray pressed from a single sheet of brass, with a soft rolled edge and a felt base that will not scratch a desk. Holds keys, a watch, a pen and a pair of glasses. Left unlacquered so it darkens into its own finish.',
    price: 7_400,
    category: 'Workspace',
    image: '/images/brass-tray.jpg',
    stock: 5,
  },
]

const ready = new WeakMap<D1Database, Promise<void>>()

export function ensureSchema(db: D1Database): Promise<void> {
  let pending = ready.get(db)
  if (!pending) {
    pending = db
      .batch(schema.map((sql) => db.prepare(sql)))
      .then(async () => {
        const count = await db
          .prepare('SELECT COUNT(*) AS n FROM products')
          .first<{ n: number }>()
        if (!count?.n) {
          const now = Date.now()
          await db.batch(
            seedProducts.map((product) =>
              db
                .prepare(
                  `INSERT INTO products (id, slug, name, tagline, description, price_cents, category, image, stock, active, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
                )
                .bind(
                  crypto.randomUUID(),
                  product.slug,
                  product.name,
                  product.tagline,
                  product.description,
                  product.price,
                  product.category,
                  product.image,
                  product.stock,
                  now,
                  now,
                ),
            ),
          )
        }
      })
      .catch((error) => {
        ready.delete(db)
        throw error
      })
    ready.set(db, pending)
  }
  return pending
}

export type UserRow = {
  sub: string
  name: string
  email: string
  role: Role
  created_at: number
}

/** Registers a user on first sight and bootstraps the first account as owner. */
export async function ensureUser(
  db: D1Database,
  user: { sub: string; name?: string; email?: string },
  adminEmails: string,
): Promise<UserRow> {
  const existing = await db
    .prepare('SELECT sub, name, email, role, created_at FROM users WHERE sub = ?')
    .bind(user.sub)
    .first<UserRow>()
  const email = (user.email || '').trim()
  const allow = adminEmails
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)
  const forcedAdmin = Boolean(email) && allow.includes(email.toLowerCase())
  if (existing) {
    if (forcedAdmin && existing.role !== 'admin') {
      await db
        .prepare("UPDATE users SET role = 'admin' WHERE sub = ?")
        .bind(user.sub)
        .run()
      return { ...existing, role: 'admin' }
    }
    return existing
  }
  const total = await db.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>()
  const role: Role = forcedAdmin || !total?.n ? 'admin' : 'customer'
  const row: UserRow = {
    sub: user.sub,
    name: user.name || '',
    email,
    role,
    created_at: Date.now(),
  }
  await db
    .prepare(
      'INSERT INTO users (sub, name, email, role, created_at) VALUES (?, ?, ?, ?, ?)',
    )
    .bind(row.sub, row.name, row.email, row.role, row.created_at)
    .run()
  return row
}

export async function roleOf(db: D1Database, sub: string): Promise<Role> {
  const row = await db
    .prepare('SELECT role FROM users WHERE sub = ?')
    .bind(sub)
    .first<{ role: Role }>()
  return row?.role === 'admin' ? 'admin' : 'customer'
}

export type ProductRow = {
  id: string
  slug: string
  name: string
  tagline: string
  description: string
  price_cents: number
  category: string
  image: string
  stock: number
  active: number
  created_at: number
  updated_at: number
}

export const mapProduct = (row: ProductRow): Product => ({
  id: row.id,
  slug: row.slug,
  name: row.name,
  tagline: row.tagline,
  description: row.description,
  priceCents: row.price_cents,
  category: row.category,
  image: row.image,
  stock: row.stock,
  active: Boolean(row.active),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
})

export type OrderRow = {
  id: string
  number: string
  user_sub: string
  email: string
  name: string
  status: OrderStatus
  payment_status: Order['paymentStatus']
  subtotal_cents: number
  shipping_cents: number
  total_cents: number
  currency: string
  line1: string
  line2: string
  city: string
  postal_code: string
  country: string
  stripe_session_id: string | null
  created_at: number
  updated_at: number
}

export type OrderItemRow = {
  product_id: string
  name: string
  price_cents: number
  quantity: number
  image: string
}

export const mapOrderItem = (row: OrderItemRow): OrderItem => ({
  productId: row.product_id,
  name: row.name,
  priceCents: row.price_cents,
  quantity: row.quantity,
  image: row.image,
})

export const mapEvent = (row: {
  status: string
  note: string
  created_at: number
}): OrderEvent => ({
  status: row.status as OrderEvent['status'],
  note: row.note,
  createdAt: row.created_at,
})

export async function loadOrders(
  db: D1Database,
  rows: OrderRow[],
): Promise<Order[]> {
  if (!rows.length) return []
  const ids = rows.map((row) => row.id)
  const placeholders = ids.map(() => '?').join(',')
  const [items, events] = await Promise.all([
    db
      .prepare(
        `SELECT order_id, product_id, name, price_cents, quantity, image FROM order_items WHERE order_id IN (${placeholders})`,
      )
      .bind(...ids)
      .all<OrderItemRow & { order_id: string }>(),
    db
      .prepare(
        `SELECT order_id, status, note, created_at FROM order_events WHERE order_id IN (${placeholders}) ORDER BY created_at ASC`,
      )
      .bind(...ids)
      .all<{ order_id: string; status: string; note: string; created_at: number }>(),
  ])
  return rows.map((row) => ({
    id: row.id,
    number: row.number,
    status: row.status,
    paymentStatus: row.payment_status,
    subtotalCents: row.subtotal_cents,
    shippingCents: row.shipping_cents,
    totalCents: row.total_cents,
    currency: row.currency,
    email: row.email,
    name: row.name,
    address: {
      line1: row.line1,
      line2: row.line2,
      city: row.city,
      postalCode: row.postal_code,
      country: row.country,
    },
    items: items.results
      .filter((item) => item.order_id === row.id)
      .map(mapOrderItem),
    events: events.results
      .filter((event) => event.order_id === row.id)
      .map(mapEvent),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }))
}

export async function addEvent(
  db: D1Database,
  orderId: string,
  status: string,
  note: string,
): Promise<void> {
  await db
    .prepare(
      'INSERT INTO order_events (id, order_id, status, note, created_at) VALUES (?, ?, ?, ?, ?)',
    )
    .bind(crypto.randomUUID(), orderId, status, note, Date.now())
    .run()
}

export async function moveStock(
  db: D1Database,
  productId: string,
  delta: number,
  reason: string,
  orderId: string | null,
  actorSub: string | null,
): Promise<void> {
  await db
    .prepare(
      'INSERT INTO inventory_movements (id, product_id, delta, reason, order_id, actor_sub, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
    .bind(
      crypto.randomUUID(),
      productId,
      delta,
      reason,
      orderId,
      actorSub,
      Date.now(),
    )
    .run()
}

/** Returns stock for a cancelled or expired order. */
export async function restockOrder(
  db: D1Database,
  orderId: string,
  reason: string,
): Promise<void> {
  const items = await db
    .prepare('SELECT product_id, quantity FROM order_items WHERE order_id = ?')
    .bind(orderId)
    .all<{ product_id: string; quantity: number }>()
  for (const item of items.results) {
    await db
      .prepare('UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ?')
      .bind(item.quantity, Date.now(), item.product_id)
      .run()
    await moveStock(db, item.product_id, item.quantity, reason, orderId, null)
  }
}

export async function loadCustomers(db: D1Database): Promise<CustomerRow[]> {
  const rows = await db
    .prepare(
      `SELECT u.sub, u.name, u.email, u.role, u.created_at,
        COUNT(o.id) AS order_count,
        COALESCE(SUM(CASE WHEN o.payment_status IN ('paid','demo') THEN o.total_cents ELSE 0 END), 0) AS spent
       FROM users u
       LEFT JOIN orders o ON o.user_sub = u.sub
       GROUP BY u.sub
       ORDER BY spent DESC, u.created_at ASC`,
    )
    .all<{
      sub: string
      name: string
      email: string
      role: Role
      created_at: number
      order_count: number
      spent: number
    }>()
  return rows.results.map((row) => ({
    sub: row.sub,
    name: row.name,
    email: row.email,
    role: row.role,
    orderCount: row.order_count,
    spentCents: row.spent,
    createdAt: row.created_at,
  }))
}

export async function loadMovements(
  db: D1Database,
  limit = 60,
): Promise<InventoryMovement[]> {
  const rows = await db
    .prepare(
      `SELECT m.id, m.product_id, m.delta, m.reason, m.created_at,
        p.name AS product_name, o.number AS order_number
       FROM inventory_movements m
       LEFT JOIN products p ON p.id = m.product_id
       LEFT JOIN orders o ON o.id = m.order_id
       ORDER BY m.created_at DESC LIMIT ?`,
    )
    .bind(limit)
    .all<{
      id: string
      product_id: string
      delta: number
      reason: string
      created_at: number
      product_name: string | null
      order_number: string | null
    }>()
  return rows.results.map((row) => ({
    id: row.id,
    productId: row.product_id,
    productName: row.product_name || 'Deleted product',
    delta: row.delta,
    reason: row.reason,
    orderNumber: row.order_number,
    createdAt: row.created_at,
  }))
}
