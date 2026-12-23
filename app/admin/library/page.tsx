import type { Metadata } from 'next'
import LibraryAdminDashboard from '@/components/LibraryAdminDashboard'
import AdminGate from '@/components/AdminGate'

export const metadata: Metadata = {
  title: 'Library',
  robots: { index: false, follow: false },
}

export default function AdminLibraryPage() {
  return <AdminGate><LibraryAdminDashboard /></AdminGate>
}
