import type { FreebuffUser } from '@freebuff/auth'
import type { OrderStatus, Product, Role } from '../shared/types'

export type Env = {
  ASSETS: Fetcher
  DB?: D1Database
  FREEBUFF_CLIENT_ID?: string
  FREEBUFF_ISSUER?: string
  APP_ORIGIN?: string
  STRIPE_SECRET_KEY?: string
  STRIPE_WEBHOOK_SECRET?: string
  ADMIN_EMAILS?: string
  /** Development only: the chat's cloud preview hostname, never set on Sites. */
  LOCAL_PREVIEW_HOST?: string
}

export type AppContext = {
  Bindings: Env
  Variables: { user: FreebuffUser; db: D1Database }
}

export type ProductInput = Partial<
  Pick<
    Product,
    'name' | 'slug' | 'tagline' | 'description' | 'category' | 'image'
  >
> & { priceCents?: number; stock?: number; active?: boolean }

export type OrderStatusInput = { status: OrderStatus; note?: string }
export type RoleInput = { role: Role }
