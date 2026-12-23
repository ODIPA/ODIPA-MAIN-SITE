import type { Metadata } from 'next'
import VolunteersAdminDashboard from '@/components/VolunteersAdminDashboard'
import AdminGate from '@/components/AdminGate'

export const metadata: Metadata = {
  title: 'Volunteers Dashboard',
  robots: { index: false, follow: false },
}

export default function AdminVolunteersPage() {
  return <AdminGate><VolunteersAdminDashboard /></AdminGate>
}
