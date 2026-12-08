import { useEffect, useState } from 'react'
import type { CartLine, Product } from '../shared/types'

export async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  })
  const body = (await response.json().catch(() => {
    throw new Error('The store did not answer. Please try again.')
  })) as T & { error?: string }
  if (!response.ok)
    throw new Error(body.error || 'That request failed. Please try again.')
  return body
}

const formatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})
const exact = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
})
export function money(cents: number): string {
  return cents % 100 === 0 ? formatter.format(cents / 100) : exact.format(cents / 100)
}

export function formatDate(value: number): string {
  return new Date(value).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function formatDateTime(value: number): string {
  return new Date(value).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export const ORDER_STATUSES = [
  'pending',
  'paid',
  'packed',
  'shipped',
  'delivered',
  'cancelled',
] as const

export const STATUS_LABEL: Record<string, string> = {
  pending: 'Awaiting payment',
  paid: 'Payment received',
  packed: 'Packed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
}

export function useRoute(): string {
  const [path, setPath] = useState(window.location.pathname)
  useEffect(() => {
    const update = () => setPath(window.location.pathname)
    window.addEventListener('popstate', update)
    return () => window.removeEventListener('popstate', update)
  }, [])
  return path
}

export function navigate(to: string) {
  if (to === window.location.pathname + window.location.search) return
  window.history.pushState({}, '', to)
  window.dispatchEvent(new PopStateEvent('popstate'))
  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
}

export function useCart() {
  const [lines, setLines] = useState<CartLine[]>(() => {
    try {
      const raw = localStorage.getItem('meridian-bag')
      if (!raw) return []
      const parsed: unknown = JSON.parse(raw)
      if (!Array.isArray(parsed)) return []
      return parsed.filter(
        (line): line is CartLine =>
          Boolean(line) &&
          typeof line === 'object' &&
          typeof (line as CartLine).productId === 'string' &&
          Number.isInteger((line as CartLine).quantity),
      )
    } catch {
      return []
    }
  })
  useEffect(() => {
    localStorage.setItem('meridian-bag', JSON.stringify(lines))
  }, [lines])
  return {
    lines,
    add(product: Product, quantity = 1) {
      setLines((current) => {
        const found = current.find((line) => line.productId === product.id)
        const next = found
          ? current.map((line) =>
              line.productId === product.id
                ? {
                    ...line,
                    quantity: Math.min(line.quantity + quantity, product.stock, 10),
                  }
                : line,
            )
          : [...current, { productId: product.id, quantity: Math.min(quantity, 10) }]
        return next
      })
    },
    setQuantity(productId: string, quantity: number) {
      setLines((current) =>
        quantity <= 0
          ? current.filter((line) => line.productId !== productId)
          : current.map((line) =>
              line.productId === productId
                ? { ...line, quantity: Math.min(quantity, 10) }
                : line,
            ),
      )
    },
    remove(productId: string) {
      setLines((current) => current.filter((line) => line.productId !== productId))
    },
    clear() {
      setLines([])
    },
  }
}

export function useStorefront() {
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    void request<{ products: Product[] }>('/api/products')
      .then((result) => {
        if (live) setProducts(result.products)
      })
      .catch((e: unknown) => {
        if (live) setError(e instanceof Error ? e.message : 'Could not load the shop.')
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [])
  return { products, loading, error }
}
