import type { Metadata } from 'next'
import LibraryAdminDashboard from '@/components/LibraryAdminDashboard'

export const metadata: Metadata = {
  title: 'Library',
  robots: { index: false, follow: false },
}

export default function AdminLibraryPage() {
  return <LibraryAdminDashboard />
}
