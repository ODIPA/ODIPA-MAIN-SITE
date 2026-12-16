import type { Metadata } from 'next'
import SubmissionsPipelineDashboard from '@/components/SubmissionsPipelineDashboard'

export const metadata: Metadata = {
  title: 'Submissions Pipeline',
  robots: { index: false, follow: false },
}

export default function AdminSubmissionsPage() {
  return <SubmissionsPipelineDashboard />
}
