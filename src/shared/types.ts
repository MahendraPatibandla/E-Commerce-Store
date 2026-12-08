export type Role = 'customer' | 'admin'

export type Session = {
  user: { sub: string; name?: string; email?: string } | null
  role: Role | null
  mode: 'local' | 'freebuff' | 'setup'
  database: boolean
  payments: 'stripe' | 'demo'
}

export type Product = {
  id: string
  slug: string
  name: string
  tagline: string
  description: string
  priceCents: number
  category: string
  image: string
  stock: number
  active: boolean
  createdAt: number
  updatedAt: number
}

export type CartLine = { productId: string; quantity: number }

export type Address = {
  name: string
  email: string
  line1: string
  line2: string
  city: string
  postalCode: string
  country: string
}

export type OrderStatus =
  | 'pending'
  | 'paid'
  | 'packed'
  | 'shipped'
  | 'delivered'
  | 'cancelled'

export type OrderItem = {
  productId: string
  name: string
  priceCents: number
  quantity: number
  image: string
}

export type OrderEvent = {
  status: OrderStatus | 'note'
  note: string
  createdAt: number
}

export type Order = {
  id: string
  number: string
  status: OrderStatus
  paymentStatus: 'unpaid' | 'paid' | 'demo' | 'refunded'
  subtotalCents: number
  shippingCents: number
  totalCents: number
  currency: string
  email: string
  name: string
  address: Omit<Address, 'name' | 'email'>
  items: OrderItem[]
  events: OrderEvent[]
  createdAt: number
  updatedAt: number
}

export type CheckoutResult = {
  order: Order
  checkoutUrl: string
  demo: boolean
}

export type AdminStats = {
  revenueCents: number
  orderCount: number
  openOrders: number
  unitsSold: number
  averageOrderCents: number
  lowStock: Product[]
  recentOrders: Order[]
  topProducts: { name: string; units: number; revenueCents: number }[]
}

export type CustomerRow = {
  sub: string
  name: string
  email: string
  role: Role
  orderCount: number
  spentCents: number
  createdAt: number
}

export type InventoryMovement = {
  id: string
  productId: string
  productName: string
  delta: number
  reason: string
  orderNumber: string | null
  createdAt: number
}

export type StoreSettings = {
  payments: 'stripe' | 'demo'
  currency: string
  freeShippingOverCents: number
  shippingCents: number
}
