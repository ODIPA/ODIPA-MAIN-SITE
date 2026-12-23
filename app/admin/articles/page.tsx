import type { Metadata } from 'next'
import ArticlesAdminDashboard from '@/components/ArticlesAdminDashboard'
import AdminGate from '@/components/AdminGate'

export const metadata: Metadata = {
  title: 'Articles Dashboard',
  robots: { index: false, follow: false },
}

export default function AdminArticlesPage() {
  return <AdminGate><ArticlesAdminDashboard /></AdminGate>
}
