import type { Metadata } from 'next'
import { createPublicSupabaseClient } from '@/lib/supabasePublic'
import { SITE_URL } from '@/lib/focus'

export const revalidate = 3600

export async function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  const fallback: Metadata = { title: 'โปรไฟล์สัตวแพทย์ — FindTheVet' }
  try {
    const supabase = createPublicSupabaseClient()
    const [{ data: vet }, { data: schedules }] = await Promise.all([
      supabase.rpc('get_public_vet', { p_vet_id: params.id }),
      supabase.from('vet_schedules').select('province').eq('vet_id', params.id),
    ])
    const v = vet as any
    if (!v || v.hidden) return { ...fallback, robots: { index: false } }

    const name = `${v.title || ''}${v.full_name || ''}`.trim()
    const specialties: string[] = (v.specialties || []).map((s: any) => s.name_th)
    const provinces = Array.from(new Set(((schedules as any[]) || []).map(s => s.province))).filter(Boolean)

    const what = specialties.length ? specialties.slice(0, 3).join(' · ') : 'สัตวแพทย์'
    const where = provinces.length ? ` ${provinces.slice(0, 3).join(' ')}` : ''
    const title = `${name} — ${what}${where} | FindTheVet`
    const description = (v.bio && String(v.bio).slice(0, 155)) ||
      `${name} สัตวแพทย์${specialties.length ? `ด้าน${specialties.join(' ')}` : ''}${where ? ` ออกตรวจที่${where}` : ''} ดูตารางออกตรวจและช่องทางติดต่อบน FindTheVet`

    return {
      title,
      description,
      alternates: { canonical: `${SITE_URL}/vets/${params.id}` },
      openGraph: {
        title, description, url: `${SITE_URL}/vets/${params.id}`, siteName: 'FindTheVet', locale: 'th_TH', type: 'profile',
        ...(v.avatar_url ? { images: [{ url: v.avatar_url }] } : {}),
      },
    }
  } catch {
    return fallback
  }
}

export default function VetProfileLayout({ children }: { children: React.ReactNode }) {
  return children
}
