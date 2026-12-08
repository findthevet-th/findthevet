import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import ConditionView from '@/components/ConditionView'
import { findCondition, provinceFromSlug, provinceSlug } from '@/lib/conditions'
import { filterVets, loadPublicVets } from '@/lib/publicVets'
import { SITE_URL } from '@/lib/focus'

type Params = { params: { slug: string; province: string } }

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const c = findCondition(params.slug)
  const province = provinceFromSlug(params.province)
  if (!c || !province) return {}
  const count = filterVets(await loadPublicVets(), c.focus, province).length
  const title = `${c.short} ${province} — หมอฝังเข็ม กายภาพบำบัดสัตว์ | FindTheVet`
  const description = `หาหมอฝังเข็มและกายภาพบำบัดสำหรับ${c.short}ใน${province}${count ? ` ${count} คน` : ''} ดูตารางออกตรวจ ช่องทางติดต่อ และอาการที่ต้องรีบพบหมอ`
  const url = `${SITE_URL}/conditions/${c.slug}/${provinceSlug(province)}`
  return {
    title, description,
    alternates: { canonical: url },
    // จังหวัดที่ยังไม่มีหมอ = หน้าบาง ไม่ให้ Google เก็บ
    ...(count === 0 ? { robots: { index: false, follow: true } } : {}),
    openGraph: { title, description, url, siteName: 'FindTheVet', locale: 'th_TH', type: 'article' },
  }
}

export default async function ConditionProvincePage({ params }: Params) {
  const c = findCondition(params.slug)
  const province = provinceFromSlug(params.province)
  if (!c || !province) notFound()
  const vets = await loadPublicVets()
  return <ConditionView condition={c} vets={vets} province={province} />
}
