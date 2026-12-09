import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { CookieBanner } from '@/components/cookie-banner'
import { InstalarApp } from '@/components/instalar-app'
import { AuthProvider } from '@/context/auth'
import { BrandProvider } from '@/context/brand'
import CookiesPage from '@/pages/CookiesPage'
import PrivacyPage from '@/pages/PrivacyPage'
import TermsPage from '@/pages/TermsPage'
import NotFoundPage from '@/pages/NotFoundPage'
import OrderPage from '@/pages/order/OrderPage'
import TrackingPage from '@/pages/order/TrackingPage'

// O painel vira um chunk à parte: quem só faz pedidos não baixa o código do /admin.
const AdminLayout = lazy(() => import('@/pages/admin/AdminLayout'))
const DashboardPage = lazy(() => import('@/pages/admin/DashboardPage'))
const DrinksPage = lazy(() => import('@/pages/admin/DrinksPage'))
const FlavorsPage = lazy(() => import('@/pages/admin/FlavorsPage'))
const FuncionamentoPage = lazy(() => import('@/pages/admin/FuncionamentoPage'))
const LoginPage = lazy(() => import('@/pages/admin/LoginPage'))
const OrderDetailPage = lazy(() => import('@/pages/admin/OrderDetailPage'))
const PixPage = lazy(() => import('@/pages/admin/PixPage'))
const PricingPage = lazy(() => import('@/pages/admin/PricingPage'))
const SettingsPage = lazy(() => import('@/pages/admin/SettingsPage'))
const CouponsPage = lazy(() => import('@/pages/admin/CouponsPage'))

export default function App() {
  return (
    <BrowserRouter>
      <BrandProvider>
        <AuthProvider>
          <Suspense fallback={<div role="status" aria-busy="true" aria-label="Carregando" className="min-h-screen" />}>
          <Routes>
            <Route path="/" element={<Navigate to="/pedido" replace />} />
            <Route path="/pedido" element={<OrderPage />} />
            <Route path="/pedido/:codigo" element={<TrackingPage />} />
            <Route path="/politica-de-cookies" element={<CookiesPage />} />
            <Route path="/politica-de-privacidade" element={<PrivacyPage />} />
            <Route path="/termos-de-uso" element={<TermsPage />} />

            <Route path="/admin/login" element={<LoginPage />} />
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="pedidos/:codigo" element={<OrderDetailPage />} />
              <Route path="sabores" element={<FlavorsPage />} />
              <Route path="bebidas" element={<DrinksPage />} />
              <Route path="cupons" element={<CouponsPage />} />
              <Route path="precos" element={<PricingPage />} />
              <Route path="funcionamento" element={<FuncionamentoPage />} />
              <Route path="pix" element={<PixPage />} />
              <Route path="configuracoes" element={<SettingsPage />} />
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
          </Suspense>
          <CookieBanner />
          <InstalarApp />
        </AuthProvider>
      </BrandProvider>
    </BrowserRouter>
  )
}
