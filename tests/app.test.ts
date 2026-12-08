import { afterAll, beforeAll, expect, test } from 'bun:test'
import { Miniflare } from 'miniflare'
import { createApp } from '../src/worker/app'
import { currentUser, type Env } from '../src/worker/auth'
import type { Order, Product } from '../src/shared/types'

const runtime = new Miniflare({
  workers: [
    {
      config: {
        name: 'test-db',
        compatibilityDate: '2026-11-11',
        manifest: {
          mainModule: 'index.js',
          modules: {
            'index.js': {
              type: 'esm',
              contents:
                'export default { fetch() { return new Response("test") } }',
            },
          },
        },
        env: { DB: { type: 'd1', name: 'store-test' } },
      },
    },
  ],
  port: 0,
})
let env: Env
beforeAll(async () => {
  const db = await runtime.getD1Database('DB')
  env = {
    DB: db as unknown as D1Database,
    APP_ORIGIN: 'https://shop.example.test',
    ASSETS: {
      fetch: async () => new Response('public page'),
    } as unknown as Fetcher,
  }
}, 20_000)
afterAll(() => runtime.dispose())

// Test identities are injected only into the app factory; the shipped Worker
// always authenticates through the Freebuff SDK.
const app = createApp(async (request) => {
  const sub = request.headers.get('test-user')
  return sub ? { sub, name: `User ${sub}`, email: `${sub}@example.test` } : null
})

const call = (
  path: string,
  user?: string,
  method = 'GET',
  body?: unknown,
  origin = env.APP_ORIGIN!,
) =>
  app.request(
    `https://shop.example.test${path}`,
    {
      method,
      headers: {
        ...(user ? { 'test-user': user } : {}),
        Origin: origin,
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    env,
  )

const customer = {
  name: 'Ada Lovelace',
  email: 'ada@example.test',
  line1: '12 Analytical Way',
  line2: '',
  city: 'London',
  postalCode: 'N1 9GU',
  country: 'United Kingdom',
}

async function catalogue(): Promise<Product[]> {
  const response = await call('/api/products')
  expect(response.status).toBe(200)
  return ((await response.json()) as { products: Product[] }).products
}

test('public catalogue is readable and private routes refuse signed-out callers', async () => {
  const products = await catalogue()
  expect(products.length).toBeGreaterThanOrEqual(8)
  expect(products[0]).toMatchObject({
    name: expect.any(String),
    priceCents: expect.any(Number),
  })
  expect(products.every((product) => product.image.startsWith('/images/'))).toBe(true)

  for (const [path, method] of [
    ['/api/orders', 'GET'],
    ['/api/checkout', 'POST'],
    ['/api/admin/stats', 'GET'],
    ['/api/admin/products', 'GET'],
  ]) {
    const response = await call(path!, undefined, method)
    expect(response.status).toBe(401)
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
  }
  expect((await call('/api/health')).status).toBe(200)
})

test('the first account owns the shop and later accounts are customers', async () => {
  const owner = (await (await call('/api/session', 'owner')).json()) as {
    role: string
  }
  expect(owner.role).toBe('admin')
  const shopper = (await (await call('/api/session', 'ada')).json()) as {
    role: string
  }
  expect(shopper.role).toBe('customer')
  expect((await call('/api/admin/stats', 'ada')).status).toBe(403)
  expect((await call('/api/admin/stats', 'owner')).status).toBe(200)
})

test('checkout validates input, prices server-side, reserves stock and creates a tracked order', async () => {
  const [product] = await catalogue()
  expect((await call('/api/checkout', 'ada', 'POST', { items: [] })).status).toBe(400)
  expect(
    (
      await call(
        '/api/checkout',
        'ada',
        'POST',
        {
          items: [{ productId: product!.id, quantity: 1 }],
          customer: { ...customer, email: 'not-an-email' },
        },
        'https://foreign.example',
      )
    ).status,
  ).toBe(403)
  expect(
    (
      await call('/api/checkout', 'ada', 'POST', {
        items: [{ productId: product!.id, quantity: 99 }],
        customer,
      })
    ).status,
  ).toBe(400)
  const scarce = (await catalogue()).find((entry) => entry.stock < 10)!
  expect(
    (
      await call('/api/checkout', 'ada', 'POST', {
        items: [{ productId: scarce.id, quantity: 10 }],
        customer,
      })
    ).status,
  ).toBe(409)
  expect(
    (
      await call('/api/checkout', 'ada', 'POST', {
        items: [{ productId: 'does-not-exist', quantity: 1 }],
        customer,
      })
    ).status,
  ).toBe(409)

  const response = await call('/api/checkout', 'ada', 'POST', {
    items: [{ productId: product!.id, quantity: 2 }],
    customer,
  })
  expect(response.status).toBe(201)
  const body = (await response.json()) as { order: Order; demo: boolean }
  expect(body.demo).toBe(true)
  expect(body.order.items[0]?.quantity).toBe(2)
  const subtotal = product!.priceCents * 2
  expect(body.order.totalCents).toBe(subtotal + (subtotal >= 15_000 ? 0 : 800))
  expect(body.order.paymentStatus).toBe('demo')
  expect(body.order.events.map((event) => event.status)).toContain('paid')

  const after = (await catalogue()).find((entry) => entry.id === product!.id)!
  expect(after.stock).toBe(product!.stock - 2)

  const own = await call(`/api/orders/${body.order.id}`, 'ada')
  expect(own.status).toBe(200)
  expect((await call(`/api/orders/${body.order.id}`, 'owner')).status).toBe(404)
  const list = (await (await call('/api/orders', 'ada')).json()) as { orders: Order[] }
  expect(list.orders).toHaveLength(1)
})

test('admin product and inventory management writes an audited movement', async () => {
  const created = await call('/api/admin/products', 'owner', 'POST', {
    name: 'Test Vessel',
    priceCents: 4200,
    stock: 7,
    category: 'Home',
    tagline: 'A test piece',
    description: 'Created by the test suite.',
    image: '/images/stoneware-vase.jpg',
  })
  expect(created.status).toBe(201)
  const { product } = (await created.json()) as { product: Product }
  expect(product.slug).toBe('test-vessel')

  const adjust = await call(`/api/admin/products/${product.id}/stock`, 'owner', 'POST', {
    delta: -3,
    reason: 'Breakage',
  })
  expect(adjust.status).toBe(200)
  expect(((await adjust.json()) as { product: Product }).product.stock).toBe(4)

  expect(
    (
      await call(`/api/admin/products/${product.id}/stock`, 'ada', 'POST', {
        delta: 1,
      })
    ).status,
  ).toBe(403)
  expect(
    (
      await call(`/api/admin/products/${product.id}`, 'owner', 'PATCH', {
        priceCents: -5,
      })
    ).status,
  ).toBe(400)

  const movements = (await (
    await call('/api/admin/inventory', 'owner')
  ).json()) as { movements: { delta: number; reason: string }[] }
  expect(movements.movements[0]).toMatchObject({ delta: -3, reason: 'Breakage' })
  expect(movements.movements.some((entry) => entry.delta === 7)).toBe(true)
})

test('orders follow the fulfilment path and cancellation returns stock', async () => {
  const [first, second] = await catalogue()
  const placed = (await (
    await call('/api/checkout', 'ada', 'POST', {
      items: [{ productId: first!.id, quantity: 1 }],
      customer,
    })
  ).json()) as { order: Order }
  const pending = (await (
    await call('/api/checkout', 'ada', 'POST', {
      items: [{ productId: second!.id, quantity: 2 }],
      customer,
    })
  ).json()) as { order: Order }

  const skip = await call(
    `/api/admin/orders/${placed.order.id}/status`,
    'owner',
    'PATCH',
    { status: 'delivered' },
  )
  expect(skip.status).toBe(409)

  for (const status of ['packed', 'shipped', 'delivered'] as const) {
    const response = await call(
      `/api/admin/orders/${placed.order.id}/status`,
      'owner',
      'PATCH',
      { status, note: 'Test update' },
    )
    expect(response.status).toBe(200)
  }
  const finished = (await (
    await call(`/api/orders/${placed.order.id}`, 'ada')
  ).json()) as { order: Order }
  expect(finished.order.status).toBe('delivered')
  expect(finished.order.events.map((event) => event.status)).toEqual([
    'pending',
    'paid',
    'packed',
    'shipped',
    'delivered',
  ])

  const stockBefore = (await catalogue()).find((entry) => entry.id === second!.id)!.stock
  const cancelled = await call(
    `/api/admin/orders/${pending.order.id}/status`,
    'owner',
    'PATCH',
    { status: 'cancelled', note: 'Customer changed their mind' },
  )
  expect(cancelled.status).toBe(200)
  expect(
    (await catalogue()).find((entry) => entry.id === second!.id)!.stock,
  ).toBe(stockBefore + 2)
})

test('role changes are admin-only and cannot remove the last guard rails', async () => {
  const customers = (await (
    await call('/api/admin/customers', 'owner')
  ).json()) as { customers: { sub: string; role: string }[] }
  const ada = customers.customers.find((entry) => entry.sub === 'ada')!
  expect(ada.role).toBe('customer')
  expect(
    (
      await call(`/api/admin/customers/ada/role`, 'ada', 'PATCH', {
        role: 'admin',
      })
    ).status,
  ).toBe(403)
  expect(
    (
      await call('/api/admin/customers/ada/role', 'owner', 'PATCH', {
        role: 'admin',
      })
    ).status,
  ).toBe(200)
  expect((await call('/api/admin/stats', 'ada')).status).toBe(200)
  expect(
    (
      await call('/api/admin/customers/owner/role', 'owner', 'PATCH', {
        role: 'customer',
      })
    ).status,
  ).toBe(409)
  expect(
    (
      await call('/api/admin/customers/owner/role', 'owner', 'PATCH', {
        role: 'bogus',
      })
    ).status,
  ).toBe(400)
})

test('missing database reports setup and local preview identity stays off hosted origins', async () => {
  const noDb = await app.request(
    'https://shop.example.test/api/products',
    {},
    { ...env, DB: undefined },
  )
  expect(noDb.status).toBe(500)
  expect(
    await currentUser(new Request('https://shop.example.test/'), {} as Env),
  ).toBeNull()
  expect(
    await currentUser(new Request('http://localhost:5000/'), {
      APP_ORIGIN: 'https://shop.example.test',
    } as Env),
  ).toBeNull()
  expect(
    await currentUser(new Request('http://localhost:5000/'), {} as Env),
  ).toMatchObject({ sub: 'local-preview' })
})
