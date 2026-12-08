import { createClient } from '@supabase/supabase-js'

// client แบบไม่มี cookie — ใช้ฝั่งเซิร์ฟเวอร์สำหรับข้อมูลสาธารณะ (metadata, sitemap)
// สิทธิ์เท่ากับคนที่ยังไม่ล็อกอิน จึงเห็นเฉพาะสิ่งที่ anon เห็นได้
export function createPublicSupabaseClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  )
}
