import { isSameOriginRequest } from '@freebuff/auth'
import type { FreebuffUser } from '@freebuff/auth'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { admin } from './admin'
import { appOrigin, currentUser, isLocalPreview } from './auth'
import type { AppContext, Env } from './context'
import { ensureSchema, ensureUser, FREE_SHIPPING_OVER, SHIPPING_CENTS } from './db'
import { handleStripeWebhook, store } from './store'
import { stripeConfigured } from './payments'

type Authenticate = (request: Request, env: Env) => Promise<FreebuffUser | null>

export const CURRENCY = 'usd'

export function createApp(authenticate: Authenticate = currentUser) {
  const app = new Hono<AppContext>()

  app.get('/api/health', (c) => c.json({ ok: true, service: 'meridian-store' }))

  app.post('/api/stripe/webhook', (c) => handleStripeWebhook(c.req.raw, c.env))

  app.use('/api/*', async (c, next) => {
    c.header('Cache-Control', 'private, no-store')
    await next()
  })

  app.use(
    '/api/*',
    bodyLimit({
      maxSize: 64 * 1024,
      onError: (c) => c.json({ error: 'Request is too large.' }, 413),
    }),
  )

  // Schema setup is memoised per database, so public catalogue reads are cheap.
  app.use('/api/*', async (c, next) => {
    if (c.env.DB) await ensureSchema(c.env.DB)
    await next()
  })

  app.get('/api/session', async (c) => {
    const user = await authenticate(c.req.raw, c.env)
    let role: 'admin' | 'customer' | null = null
    if (user && c.env.DB) {
      await ensureSchema(c.env.DB)
      const row = await ensureUser(c.env.DB, user, c.env.ADMIN_EMAILS ?? '')
      role = row.role
    }
    return c.json({
      user: user ? { sub: user.sub, name: user.name, email: user.email } : null,
      role,
      mode: isLocalPreview(c.req.raw, c.env)
        ? 'local'
        : c.env.FREEBUFF_CLIENT_ID && c.env.APP_ORIGIN
          ? 'freebuff'
          : 'setup',
      database: Boolean(c.env.DB),
      payments: stripeConfigured(c.env) ? 'stripe' : 'demo',
    })
  })

  app.get('/api/store', (c) =>
    c.json({
      currency: CURRENCY,
      shippingCents: SHIPPING_CENTS,
      freeShippingOverCents: FREE_SHIPPING_OVER,
      payments: stripeConfigured(c.env) ? 'stripe' : 'demo',
    }),
  )

  const requireSession = async (
    c: Context<AppContext>,
    next: () => Promise<void>,
  ) => {
    const user = await authenticate(c.req.raw, c.env)
    if (!user) return c.json({ error: 'Sign in required.' }, 401)
    if (!['GET', 'HEAD'].includes(c.req.method)) {
      const origin = appOrigin(c.req.raw, c.env)
      if (!origin || !isSameOriginRequest(c.req.raw, origin))
        return c.json({ error: 'Cross-origin request refused.' }, 403)
    }
    if (!c.env.DB)
      return c.json(
        { error: 'This store is still being set up. Please try again later.' },
        503,
      )
    await ensureSchema(c.env.DB)
    await ensureUser(c.env.DB, user, c.env.ADMIN_EMAILS ?? '')
    c.set('user', user)
    c.set('db', c.env.DB)
    await next()
  }

  app.use('/api/orders/*', requireSession)
  app.use('/api/checkout', requireSession)
  app.use('/api/admin/*', requireSession)

  app.route('/api', store)
  app.route('/api/admin', admin)

  app.notFound((c) => {
    if (c.req.path === '/api' || c.req.path.startsWith('/api/'))
      return c.json({ error: 'Endpoint not found.' }, 404)
    return c.env.ASSETS.fetch(c.req.raw).then(async (response) => {
      // Deep links fall back to the single-page app shell outside /api.
      if (response.status === 404 && c.req.method === 'GET') {
        const shell = await c.env.ASSETS.fetch(
          new Request(new URL('/', c.req.url), c.req.raw),
        )
        if (shell.ok)
          return new Response(shell.body, {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          })
      }
      return response
    })
  })
  app.onError((error, c) => {
    console.error('store error', error)
    return c.json({ error: 'Something went wrong. Please try again.' }, 500)
  })
  return app
}
