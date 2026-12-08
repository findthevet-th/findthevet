import type { MetadataRoute } from 'next'
import { createPublicSupabaseClient } from '@/lib/supabasePublic'
import { SITE_URL } from '@/lib/focus'
import { CONDITIONS, provinceSlug } from '@/lib/conditions'
import { loadPublicVets, provincesWithVets } from '@/lib/publicVets'

export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, changeFrequency: 'weekly', priority: 1 },
    { url: `${SITE_URL}/vets`, changeFrequency: 'daily', priority: 0.9 },
    { url: `${SITE_URL}/vets?s=acu`, changeFrequency: 'daily', priority: 0.8 },
    { url: `${SITE_URL}/vets?s=rehab`, changeFrequency: 'daily', priority: 0.8 },
    { url: `${SITE_URL}/clinics`, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${SITE_URL}/conditions`, changeFrequency: 'monthly', priority: 0.8 },
    ...CONDITIONS.map(c => ({ url: `${SITE_URL}/conditions/${c.slug}`, changeFrequency: 'weekly' as const, priority: 0.8 })),
  ]
  try {
    const supabase = createPublicSupabaseClient()
    const [{ data: vets }, { data: clinics }, cards] = await Promise.all([
      supabase.rpc('get_public_vets'),
      supabase.from('clinics').select('id').eq('status', 'approved'),
      loadPublicVets(),
    ])
    // หน้า อาการ × จังหวัด เฉพาะจังหวัดที่มีหมอจริง (ที่ว่างตั้ง noindex ไว้)
    const conditionProvince = CONDITIONS.flatMap(c =>
      provincesWithVets(cards, c.focus).map(p => ({
        url: `${SITE_URL}/conditions/${c.slug}/${provinceSlug(p.province)}`,
        changeFrequency: 'weekly' as const,
        priority: 0.7,
      })))
    return [
      ...base,
      ...conditionProvince,
      ...((vets as any[]) || []).map(v => ({ url: `${SITE_URL}/vets/${v.user_id}`, changeFrequency: 'weekly' as const, priority: 0.7 })),
      ...((clinics as any[]) || []).map(c => ({ url: `${SITE_URL}/clinics/${c.id}`, changeFrequency: 'monthly' as const, priority: 0.4 })),
    ]
  } catch {
    return base
  }
}
