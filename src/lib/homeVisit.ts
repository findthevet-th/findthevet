// ระบบนัดฝังเข็มตามบ้าน — กติกาจริง (ราคาขั้นต่ำ, สถานะ, สิทธิ์) อยู่ใน DB
// ดู supabase/migration_home_visit.sql ค่าคงที่ตรงนี้ใช้แสดงผล/เตือนก่อนส่งเท่านั้น
import { compressImage } from '@/lib/compressImage'

export const MIN_HOME_VISIT_FEE = 2000
export const MIN_FIXED_TRAVEL_FEE = 500
export const PRIVATE_BUCKET = 'private-docs'

export type DocStatus = 'none' | 'pending' | 'approved' | 'rejected'

export interface HomeVisitSettings {
  vet_id: string
  fee: number
  travel_mode: 'distance' | 'fixed'
  travel_fixed_fee: number | null
  is_accepting: boolean
  bank_name: string | null
  bank_account_no: string | null
  bank_account_name: string | null
  bank_doc_path: string | null
  bank_status: DocStatus
  bank_reject_reason: string | null
  cert_doc_path: string | null
  cert_status: DocStatus
  cert_reject_reason: string | null
}

export interface HomeVisitVet {
  vet_id: string
  title: string | null
  full_name: string
  avatar_url: string | null
  location_name: string | null
  fee: number
  travel_mode: 'distance' | 'fixed'
  travel_fixed_fee: number | null
  distance_km: number | null
  travel_fee: number | null
}

export const THAI_BANKS = [
  'กสิกรไทย', 'ไทยพาณิชย์', 'กรุงเทพ', 'กรุงไทย', 'กรุงศรีอยุธยา', 'ทหารไทยธนชาต (ttb)',
  'ออมสิน', 'ธ.ก.ส.', 'อาคารสงเคราะห์', 'ยูโอบี', 'ซีไอเอ็มบี ไทย', 'แลนด์ แอนด์ เฮ้าส์',
  'เกียรตินาคินภัทร', 'ทิสโก้', 'ไอซีบีซี (ไทย)', 'อิสลามแห่งประเทศไทย',
]

export const baht = (n: number | null | undefined) => `${Number(n ?? 0).toLocaleString()} บาท`

export const formatVisitDate = (iso: string) =>
  new Date(iso).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })

/** ค่า min ของ <input type="datetime-local"> ตามเวลาเครื่องผู้ใช้ (toISOString เป็น UTC ใช้ตรงๆ ไม่ได้) */
export function minVisitDatetime(): string {
  const d = new Date(Date.now() + 60 * 60 * 1000)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

/** ข้อความจากผู้ใช้ที่จะแทรกใน Telegram (parse_mode HTML) */
export const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** อัปโหลดเอกสารส่วนตัว คืน path (ไม่ใช่ URL) — bucket นี้ไม่ public */
export async function uploadPrivateDoc(supabase: any, userId: string, kind: 'bank' | 'cert' | 'slip' | 'license' | 'clinic-license' | 'clinic-claim', file: File): Promise<string> {
  const isPdf = file.type === 'application/pdf'
  if (!isPdf && !file.type.startsWith('image/')) throw new Error('แนบได้เฉพาะรูปภาพหรือ PDF')
  const out = isPdf ? file : await compressImage(file, { maxWidthPx: 1600, qualityJpeg: 0.8, maxSizeKB: 500 })
  if (out.size > 10 * 1024 * 1024) throw new Error('ไฟล์ใหญ่เกิน 10MB')
  const ext = isPdf ? 'pdf' : out.type === 'image/jpeg' ? 'jpg' : (file.name.split('.').pop() || 'jpg').toLowerCase()
  const path = `${userId}/${kind}-${Date.now()}.${ext}`
  const { error } = await supabase.storage.from(PRIVATE_BUCKET).upload(path, out, { contentType: out.type })
  if (error) throw new Error('อัปโหลดไฟล์ไม่สำเร็จ กรุณาลองใหม่')
  return path
}
