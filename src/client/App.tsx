import { useEffect, useMemo, useState } from 'react'
import type { Session } from '../shared/types'
import { BagDrawer, Footer, Header } from './components'
import { request, useCart, useRoute, useStorefront } from './lib'
import {
  AdminCustomers,
  AdminDashboard,
  AdminGuard,
  AdminInventory,
  AdminOrders,
  AdminProducts,
} from './pages/admin'
import {
  Checkout,
  Home,
  OrderDetail,
  Orders,
  ProductPage,
  Shop,
} from './pages/storefront'

export function App() {
  const path = useRoute()
  const [session, setSession] = useState<Session | null>(null)
  const [bagOpen, setBagOpen] = useState(false)
  const { products, loading, error } = useStorefront()
  const cart = useCart()

  useEffect(() => {
    let live = true
    void request<Session>('/api/session')
      .then((result) => live && setSession(result))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [path === '/checkout' ? 'checkout' : 'other'])

  const route = useMemo(() => {
    const segments = path.replace(/\/+$/, '').split('/').filter(Boolean)
    return segments
  }, [path])

  const isAdmin = route[0] === 'admin'

  let page: React.ReactNode
  if (!route.length) page = <Home products={products} />
  else if (route[0] === 'shop') page = <Shop products={products} loading={loading} />
  else if (route[0] === 'product' && route[1])
    page = (
      <ProductPage
        slug={route[1]}
        products={products}
        onAdd={cart.add}
        onOpenBag={() => setBagOpen(true)}
      />
    )
  else if (route[0] === 'checkout')
    page = (
      <Checkout
        session={session}
        products={products}
        lines={cart.lines}
        clear={cart.clear}
      />
    )
  else if (route[0] === 'orders' && route[1])
    page = <OrderDetail id={route[1]} session={session} />
  else if (route[0] === 'orders') page = <Orders session={session} />
  else if (isAdmin) {
    const inner =
      route[1] === 'orders' ? <AdminOrders /> :
      route[1] === 'products' ? <AdminProducts /> :
      route[1] === 'inventory' ? <AdminInventory /> :
      route[1] === 'customers' ? <AdminCustomers /> :
      <AdminDashboard />
    page = (
      <AdminGuard session={session} path={path}>
        {inner}
      </AdminGuard>
    )
  } else
    page = (
      <section className="section page narrow">
        <h1>This page moved on</h1>
        <p>The link you followed does not exist in this shop.</p>
        <button className="btn" onClick={() => { window.history.pushState({}, '', '/'); window.dispatchEvent(new PopStateEvent('popstate')) }}>
          Back to the shop
        </button>
      </section>
    )

  return (
    <>
      {session?.mode === 'setup' && !isAdmin && (
        <p className="setup-bar">Sign-in is not configured yet for this deployment.</p>
      )}
      <Header
        session={session}
        lines={cart.lines}
        products={products}
        onOpenBag={() => setBagOpen(true)}
      />
      {error && <p className="setup-bar">{error}</p>}
      <main className={isAdmin ? 'admin-main-wrap' : ''}>{page}</main>
      {!isAdmin && <Footer />}
      <BagDrawer
        open={bagOpen}
        onClose={() => setBagOpen(false)}
        lines={cart.lines}
        products={products}
        setQuantity={cart.setQuantity}
        remove={cart.remove}
      />
    </>
  )
}
