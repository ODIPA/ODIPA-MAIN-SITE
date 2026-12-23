import type { Metadata } from 'next'
import InquiriesAdminDashboard from '@/components/InquiriesAdminDashboard'
import AdminGate from '@/components/AdminGate'

export const metadata: Metadata = {
  title: 'Inquiry Inbox',
  robots: { index: false, follow: false },
}

export default function AdminInquiriesPage() {
  return <AdminGate><InquiriesAdminDashboard /></AdminGate>
}
