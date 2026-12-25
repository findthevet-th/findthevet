import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createServerSupabaseClient } from '@/lib/supabaseServer'

// ส่ง Telegram ฝั่งเซิร์ฟเวอร์ — token และ chat id ของผู้รับไม่เคยถึง browser
//
// body รับได้ 3 แบบ:
//   { user_id, message }  → ส่งหาผู้ใช้คนนั้น (หา telegram_chat_id ด้วย service role)
//                           ผู้ส่งต้องเป็นแอดมิน หรือมีห้องแชท / การนัดหมายร่วมกับผู้รับ
//   { to: 'admin', message } → ส่งเข้ากลุ่มแอดมิน
//   { test_chat_id }      → ปุ่ม "ทดสอบ" ในหน้าตั้งค่า ส่งข้อความทดสอบตายตัวเท่านั้น
// ไม่รับ chat_id + ข้อความอิสระอีกแล้ว (เคยเป็นช่องให้ยิงสแปมผ่านบอทไปหาใครก็ได้)

const TEST_MESSAGE = '✅ <b>FindTheVet</b>\nเชื่อมต่อ Telegram สำเร็จแล้ว! คุณจะได้รับการแจ้งเตือนที่นี่'

async function send(chatId: string, text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN
  if (!token) return false
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 2000), parse_mode: 'HTML' }),
    })
    const data = await res.json()
    return !!data.ok
  } catch {
    return false
  }
}

export async function POST(req: NextRequest) {
  let userId: string
  try {
    const supabase = createServerSupabaseClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ ok: false, reason: 'unauthorized' }, { status: 401 })
    userId = user.id
  } catch {
    return NextResponse.json({ ok: false, reason: 'unauthorized' }, { status: 401 })
  }

  const body = await req.json().catch(() => ({}))

  if (body.test_chat_id) {
    return NextResponse.json({ ok: await send(String(body.test_chat_id).trim(), TEST_MESSAGE) })
  }

  const message = body.message ? String(body.message) : ''
  if (!message) return NextResponse.json({ ok: false, reason: 'missing params' })

  if (body.to === 'admin') {
    const adminChat = process.env.ADMIN_TELEGRAM_CHAT_ID || process.env.NEXT_PUBLIC_ADMIN_TELEGRAM_CHAT_ID
    if (!adminChat) return NextResponse.json({ ok: false, reason: 'admin chat not configured' })
    return NextResponse.json({ ok: await send(adminChat, message) })
  }

  const targetId = body.user_id ? String(body.user_id) : ''
  if (!targetId || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ ok: false, reason: 'missing params' })
  }

  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  // ผู้ส่งต้องเป็นแอดมิน หรือรู้จักผู้รับจริง (ห้องแชท หรือ การนัดหมายในระบบจองเดิม)
  const [a, b] = userId < targetId ? [userId, targetId] : [targetId, userId]
  const [{ data: me }, { data: convo }, { data: target }] = await Promise.all([
    admin.from('profiles').select('role').eq('id', userId).single(),
    admin.from('conversations').select('id').eq('user_a', a).eq('user_b', b).maybeSingle(),
    admin.from('profiles').select('telegram_chat_id').eq('id', targetId).single(),
  ])
  let allowed = ['admin', 'super_admin'].includes(me?.role ?? '') || !!convo
  if (!allowed) {
    const shared = (vetId: string, ownerId: string) => admin
      .from('bookings')
      .select('id, appointments!inner(owner_id)')
      .eq('vet_id', vetId)
      .eq('appointments.owner_id', ownerId)
      .limit(1)
    // คำขอนัดตามบ้านที่ยังไม่มี booking (เพิ่งส่ง / หมอไม่รับ) ก็นับว่ารู้จักกัน
    const requested = (vetId: string, ownerId: string) => admin
      .from('appointments')
      .select('id')
      .eq('preferred_vet_id', vetId)
      .eq('owner_id', ownerId)
      .limit(1)
    const found = await Promise.all([
      shared(userId, targetId), shared(targetId, userId),
      requested(userId, targetId), requested(targetId, userId),
    ])
    allowed = found.some(r => !!r.data?.length)
  }
  if (!allowed) return NextResponse.json({ ok: false, reason: 'forbidden' }, { status: 403 })

  const chatId = target?.telegram_chat_id
  if (!chatId) return NextResponse.json({ ok: false, reason: 'no telegram' })
  return NextResponse.json({ ok: await send(String(chatId), message) })
}
