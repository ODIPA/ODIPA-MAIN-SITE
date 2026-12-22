import type { Metadata } from 'next'
import VolunteerSubmitPage from '@/components/VolunteerSubmitPage'

export const metadata: Metadata = {
  title: 'Submit an Article',
  robots: { index: false, follow: false },
}

export default function AdminSubmitPage() {
  return <VolunteerSubmitPage />
}
