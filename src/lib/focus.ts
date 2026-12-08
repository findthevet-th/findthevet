// โฟกัสของ FindTheVet (ตั้งแต่ 2026-12-08): หมอฝังเข็ม + กายภาพบำบัด
// ไฟล์นี้ต้องไม่มี 'use client' — server component (sitemap / metadata) ก็ใช้ค่าเหล่านี้

export const ACUPUNCTURE_ID = '7c849c2e-8518-4210-82c4-7978055a6347'
export const REHAB_ID = 'b262056e-a8d6-41ff-ba31-27edfd9927cd'
export const FOCUS_IDS = [ACUPUNCTURE_ID, REHAB_ID]

export const SITE_URL = 'https://www.findthevet.com'

/** focus = ฝังเข็มหรือกายภาพ, acu / rehab = อย่างใดอย่างหนึ่ง, all = ทุกคน */
export type FocusFilter = 'focus' | 'acu' | 'rehab' | 'all'

export const FOCUS_OPTIONS: { key: FocusFilter; th: string; en: string }[] = [
  { key: 'focus', th: 'ฝังเข็ม + กายภาพ', en: 'Acupuncture + Rehab' },
  { key: 'acu', th: 'ฝังเข็ม', en: 'Acupuncture' },
  { key: 'rehab', th: 'กายภาพบำบัด', en: 'Rehabilitation' },
  { key: 'all', th: 'ทั้งหมด', en: 'All' },
]

export function matchesFocus(specialtyIds: string[], filter: FocusFilter): boolean {
  switch (filter) {
    case 'acu': return specialtyIds.includes(ACUPUNCTURE_ID)
    case 'rehab': return specialtyIds.includes(REHAB_ID)
    case 'focus': return specialtyIds.some(id => FOCUS_IDS.includes(id))
    default: return true
  }
}

export function parseFocus(value: string | null | undefined, fallback: FocusFilter = 'focus'): FocusFilter {
  return value === 'focus' || value === 'acu' || value === 'rehab' || value === 'all' ? value : fallback
}

/** อ่าน ?s=acu&p=จังหวัด จาก URL (เรียกใน useEffect เท่านั้น)
 *  defaultFocus = ค่าที่ใช้เมื่อไม่มี ?s= (หน้าหมอ = focus, หน้าคลินิก = all) */
export function readSearchParams(defaultFocus: FocusFilter = 'focus'): { focus: FocusFilter; province: string } {
  const sp = new URLSearchParams(window.location.search)
  return { focus: parseFocus(sp.get('s'), defaultFocus), province: sp.get('p') || '' }
}

/** เขียนตัวกรองกลับลง URL แบบไม่ reload เพื่อให้แชร์ลิงก์ / กด back ได้ */
export function writeSearchParams(focus: FocusFilter, province: string, defaultFocus: FocusFilter = 'focus') {
  const sp = new URLSearchParams(window.location.search)
  if (focus === defaultFocus) sp.delete('s'); else sp.set('s', focus)
  if (province) sp.set('p', province); else sp.delete('p')
  const qs = sp.toString()
  window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`)
}
