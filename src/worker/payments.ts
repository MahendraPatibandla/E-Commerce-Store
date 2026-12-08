import type { Order } from '../shared/types'

export type PaymentEnv = {
  STRIPE_SECRET_KEY?: string
  STRIPE_WEBHOOK_SECRET?: string
}

export function stripeConfigured(env: PaymentEnv): boolean {
  return Boolean(env.STRIPE_SECRET_KEY)
}

const encode = (value: string) => new TextEncoder().encode(value)
const hex = (buffer: ArrayBuffer) =>
  [...new Uint8Array(buffer)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')

/**
 * Creates a Stripe Checkout session through the REST API so the Worker has no
 * Node-only SDK dependency. Prices always come from the database, never the client.
 */
export async function createCheckoutSession(
  env: PaymentEnv,
  order: Order,
  origin: string,
): Promise<string> {
  const form = new URLSearchParams()
  form.set('mode', 'payment')
  form.set('client_reference_id', order.id)
  form.set('customer_email', order.email)
  form.set('metadata[order_id]', order.id)
  form.set('metadata[order_number]', order.number)
  form.set(
    'success_url',
    `${origin}/orders/${order.id}?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
  )
  form.set('cancel_url', `${origin}/checkout?checkout=cancelled&order=${order.id}`)
  order.items.forEach((item, index) => {
    form.set(`line_items[${index}][quantity]`, String(item.quantity))
    form.set(`line_items[${index}][price_data][currency]`, order.currency)
    form.set(`line_items[${index}][price_data][unit_amount]`, String(item.priceCents))
    form.set(
      `line_items[${index}][price_data][product_data][name]`,
      `${item.name} · ${order.number}`,
    )
  })
  if (order.shippingCents > 0) {
    const index = order.items.length
    form.set(`line_items[${index}][quantity]`, '1')
    form.set(`line_items[${index}][price_data][currency]`, order.currency)
    form.set(`line_items[${index}][price_data][unit_amount]`, String(order.shippingCents))
    form.set(`line_items[${index}][price_data][product_data][name]`, 'Shipping')
  }

  const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  })
  const body = (await response.json()) as { url?: string; error?: { message?: string } }
  if (!response.ok || !body.url) {
    throw new Error(body.error?.message || 'Stripe could not start this payment.')
  }
  return body.url
}

/** Verifies Stripe's `t=...,v1=...` signature over the raw webhook payload. */
export async function verifyStripeSignature(
  payload: string,
  header: string | null,
  secret: string,
  toleranceSeconds = 300,
): Promise<boolean> {
  if (!header) return false
  const parts = header.split(',').map((part) => part.trim())
  const timestamp = parts.find((part) => part.startsWith('t='))?.slice(2)
  const signatures = parts
    .filter((part) => part.startsWith('v1='))
    .map((part) => part.slice(3))
  if (!timestamp || !signatures.length) return false
  const seconds = Number(timestamp)
  if (!Number.isFinite(seconds)) return false
  if (Math.abs(Date.now() / 1000 - seconds) > toleranceSeconds) return false
  const key = await crypto.subtle.importKey(
    'raw',
    encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const expected = hex(
    await crypto.subtle.sign('HMAC', key, encode(`${timestamp}.${payload}`)),
  )
  return signatures.some((signature) => {
    if (signature.length !== expected.length) return false
    let mismatch = 0
    for (let i = 0; i < expected.length; i += 1)
      mismatch |= expected.charCodeAt(i) ^ signature.charCodeAt(i)
    return mismatch === 0
  })
}
