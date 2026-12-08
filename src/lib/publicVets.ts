// โหลดรายชื่อหมอฝั่งเซิร์ฟเวอร์ (สิทธิ์เท่าคนที่ยังไม่ล็อกอิน) สำหรับหน้าที่ต้องให้ Google อ่านได้
import { createPublicSupabaseClient } from '@/lib/supabasePublic'
import { ACUPUNCTURE_ID, REHAB_ID, matchesFocus, type FocusFilter } from '@/lib/focus'

export interface PublicVetCard {
  user_id: string
  name: string
  avatar_url: string | null
  license_number: string | null
  provinces: string[]
  acu: boolean
  rehab: boolean
  specialty_ids: string[]
}

export async function loadPublicVets(): Promise<PublicVetCard[]> {
  try {
    const supabase = createPublicSupabaseClient()
    const [{ data: vets }, { data: schedules }] = await Promise.all([
      supabase.rpc('get_public_vets'),
      supabase.from('vet_schedules').select('vet_id, province'),
    ])
    const provincesByVet = new Map<string, Set<string>>()
    for (const s of (schedules as any[]) || []) {
      if (!s.province) continue
      if (!provincesByVet.has(s.vet_id)) provincesByVet.set(s.vet_id, new Set())
      provincesByVet.get(s.vet_id)!.add(s.province)
    }
    return ((vets as any[]) || []).map(v => {
      const ids: string[] = v.specialty_ids || []
      return {
        user_id: v.user_id,
        name: `${v.title || ''}${v.full_name || ''}`.trim() || 'สัตวแพทย์',
        avatar_url: v.avatar_url,
        license_number: v.license_number,
        provinces: Array.from(provincesByVet.get(v.user_id) || []).sort(),
        acu: ids.includes(ACUPUNCTURE_ID),
        rehab: ids.includes(REHAB_ID),
        specialty_ids: ids,
      }
    })
  } catch {
    return []
  }
}

export function filterVets(vets: PublicVetCard[], focus: FocusFilter, province?: string | null) {
  return vets.filter(v => matchesFocus(v.specialty_ids, focus) && (!province || v.provinces.includes(province)))
}

/** จังหวัดที่มีหมอในหมวดนี้ เรียงตามจำนวนหมอมากไปน้อย */
export function provincesWithVets(vets: PublicVetCard[], focus: FocusFilter): { province: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const v of filterVets(vets, focus)) for (const p of v.provinces) counts.set(p, (counts.get(p) || 0) + 1)
  return Array.from(counts, ([province, count]) => ({ province, count })).sort((a, b) => b.count - a.count || a.province.localeCompare(b.province, 'th'))
}
