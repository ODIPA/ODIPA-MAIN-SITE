import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Admin',
  robots: { index: false, follow: false },
}

/**
 * ODIPA Admin landing page. One place that lists every admin tool so none
 * of the URLs need remembering. Each tool still checks the signed-in admin
 * itself, this page is links only and holds no data.
 *
 * When a new admin tool ships, add a card here in the same commit.
 */

const TOOLS = [
  {
    href: '/admin/inquiries',
    name: 'Inquiry Pipeline',
    desc: 'Kanban board for contact inquiries, from received through meeting scheduled. AI reply drafts await approval here, volunteer prep sheets generate from the cards, board applications get a review before any call is booked, and nothing emails without an explicit approve.',
    tag: 'Daily',
  },
  {
    href: '/admin/subscribers',
    name: 'Subscribers and Members',
    desc: 'Look up a newsletter subscriber or community member, and permanently delete a person who asks. Deletions are logged without keeping any name or address.',
    tag: 'As needed',
  },
  {
    href: '/admin/newsletter',
    name: 'Newsletter Dashboard',
    desc: 'Compose, schedule, and send the newsletter. Subscriber stats, archive, and the monthly generator live here.',
    tag: 'Monthly',
  },
  {
    href: '/admin/volunteers',
    name: 'Volunteers Dashboard',
    desc: 'Everyone who has applied to volunteer, with a status from Applied through Alumni and private notes. People are added automatically when they apply.',
    tag: 'Weekly',
  },
  {
    href: '/admin/articles',
    name: 'Articles Dashboard',
    desc: 'Draft, preview, publish and email ad hoc articles. Separate from the Monthly Digest and the Research Releases. Nothing goes public or out by email until you press the button.',
    tag: 'As needed',
  },
  {
    href: '/admin/submissions',
    name: 'Submissions Pipeline',
    desc: 'Kanban board for everything volunteers submit: articles, research briefs, privacy digests and more. The automatic review follows the research intake rules, you can draft a clarification email or share a revised draft with the author, and nothing is published or emailed without your button press.',
    tag: 'Weekly',
  },
  {
    href: '/admin/library',
    name: 'Library',
    desc: 'Private documents such as the governance charter. Upload a PDF, share it with everyone who has an odipa.org account and with invited outside readers for a set number of days, and see who opened what. Files are encrypted before they are stored.',
    tag: 'As needed',
  },
  {
    href: '/admin/submit',
    name: 'Submit a Writeup (volunteers)',
    desc: 'Volunteers sign in with their odipa.org Microsoft account to submit a writeup of any type, follow its review status, and send new versions. Second reviewers record their decision here. It gives no access to any other admin tool. Submissions are reviewed in the Submissions Pipeline.',
    tag: 'Volunteers',
  },
]

export default function AdminLandingPage() {
  return (
    <div className="bg-cream min-h-screen">
      <div className="bg-navy">
        <div className="max-w-4xl mx-auto px-4 pt-28 pb-8">
          <h1 className="font-bold text-xl text-white">ODIPA Admin</h1>
          <p className="text-slate-300 text-sm">Every internal tool in one place. Sign in once with your odipa.org account.</p>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {TOOLS.map(t => (
            <Link key={t.href} href={t.href}
              className="block bg-white rounded-xl border border-slate-200 p-5 hover:border-navy/40 hover:shadow-sm transition-all">
              <div className="flex items-center gap-2 mb-2">
                <h2 className="font-bold text-navy">{t.name}</h2>
                <span className="text-[10px] font-mono uppercase tracking-widest text-slate-400 border border-slate-200 rounded px-1.5 py-0.5 ml-auto">{t.tag}</span>
              </div>
              <p className="text-sm text-slate-500 leading-relaxed">{t.desc}</p>
            </Link>
          ))}
        </div>

        <p className="text-xs text-slate-400 mt-6">
          Bookmark this page. New admin tools get a card here when they ship.
        </p>
      </div>
    </div>
  )
}
