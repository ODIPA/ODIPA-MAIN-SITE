import type { Metadata } from 'next'
import SubscriberAdminDashboard from '@/components/SubscriberAdminDashboard'
import AdminGate from '@/components/AdminGate'

export const metadata: Metadata = {
  title: 'Subscribers and Members',
  robots: { index: false, follow: false },
}

export default function AdminSubscribersPage() {
  return <AdminGate><SubscriberAdminDashboard /></AdminGate>
}
