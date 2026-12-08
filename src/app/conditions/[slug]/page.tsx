import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import ConditionView from '@/components/ConditionView'
import { findCondition } from '@/lib/conditions'
import { loadPublicVets } from '@/lib/publicVets'
import { SITE_URL } from '@/lib/focus'

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const c = findCondition(params.slug)
  if (!c) return {}
  const title = `${c.name} — ฝังเข็ม กายภาพ และหมอใกล้คุณ | FindTheVet`
  const description = `${c.intro.slice(0, 120)}… อาการที่ต้องรีบพบหมอ และรายชื่อหมอฝังเข็ม / กายภาพแยกตามจังหวัด`
  const url = `${SITE_URL}/conditions/${c.slug}`
  return { title, description, alternates: { canonical: url }, openGraph: { title, description, url, siteName: 'FindTheVet', locale: 'th_TH', type: 'article' } }
}

export default async function ConditionPage({ params }: { params: { slug: string } }) {
  const c = findCondition(params.slug)
  if (!c) notFound()
  const vets = await loadPublicVets()
  return <ConditionView condition={c} vets={vets} />
}
