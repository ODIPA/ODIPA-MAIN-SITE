import type { Metadata } from 'next'
import LibraryReader from '@/components/LibraryReader'

export const metadata: Metadata = {
  title: 'ODIPA Library',
  robots: { index: false, follow: false },
}

export default function LibraryPage() {
  return <LibraryReader />
}
