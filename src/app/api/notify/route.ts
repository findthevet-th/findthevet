import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createServerSupabaseClient } from '@/lib/supabaseServer'
import { escapeHtml } from '@/lib/homeVisit'

// ส่ง Telegram ฝั่งเซิร์ฟเวอร์ — token และ chat id ของผู้รับไม่เคยถึง browser
//
// body รับได้ 4 แบบ:
//   { user_id }           → ส่งต่อแจ้งเตือนที่ฐานข้อมูลเพิ่งสร้างให้ผู้ใช้คนนั้น (แต่ละอันส่งครั้งเดียว)
//   { user_id, message }  → ข้อความอิสระ เฉพาะแอดมิน (คนอื่นส่งมา = ทำเหมือนแบบแรก ไม่ใช้ข้อความนั้น)
//   { to: 'admin', message } → ส่งเข้ากลุ่มแอดมิน พร้อมระบุผู้ส่งจริง
//   { test_chat_id }      → ปุ่ม "ทดสอบ" ในหน้าตั้งค่า ส่งข้อความทดสอบตายตัวเท่านั้น

const TEST_MESSAGE = '✅ <b>FindTheVet</b>\nเชื่อมต่อ Telegram สำเร็จแล้ว! คุณจะได้รับการแจ้งเตือนที่นี่'
const SITE = 'https://www.findthevet.com'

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

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ ok: false, reason: 'not configured' })
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: me } = await admin.from('profiles').select('role, full_name').eq('id', userId).single()
  const isAdmin = ['admin', 'super_admin'].includes(me?.role ?? '')
  const message = body.message ? String(body.message) : ''

  if (body.to === 'admin') {
    const adminChat = process.env.ADMIN_TELEGRAM_CHAT_ID || process.env.NEXT_PUBLIC_ADMIN_TELEGRAM_CHAT_ID
    if (!message || !adminChat) return NextResponse.json({ ok: false, reason: 'missing params' })
    // เหลือแค่ <b> — กันแทรกลิงก์ปลอมในข้อความถึงแอดมิน
    const safe = message.slice(0, 1800).replace(/<(?!\/?b>)/g, '&lt;')
    return NextResponse.json({ ok: await send(adminChat, `${safe}\n\nส่งโดย: ${escapeHtml(me?.full_name || userId)}`) })
  }

  const targetId = body.user_id ? String(body.user_id) : ''
  if (!targetId) return NextResponse.json({ ok: false, reason: 'missing params' })
  const { data: target } = await admin.from('profiles').select('telegram_chat_id').eq('id', targetId).single()
  const chatId = target?.telegram_chat_id
  if (!chatId) return NextResponse.json({ ok: false, reason: 'no telegram' })

  if (isAdmin && message) return NextResponse.json({ ok: await send(String(chatId), message) })

  // จองแถวก่อนส่ง (telegram_sent_at) — เรียกซ้ำกี่ครั้งก็ไม่ส่งซ้ำ
  const { data: pending } = await admin.from('notifications')
    .update({ telegram_sent_at: new Date().toISOString() })
    .eq('user_id', targetId).is('telegram_sent_at', null)
    .gte('created_at', new Date(Date.now() - 2 * 60 * 1000).toISOString())
    .select('title, body, link, created_at')
  if (!pending?.length) return NextResponse.json({ ok: false, reason: 'nothing to send' })

  const text = pending
    .sort((x, y) => x.created_at.localeCompare(y.created_at)).slice(-5)
    .map(n => `<b>${escapeHtml(n.title)}</b>${n.body ? `\n${escapeHtml(n.body)}` : ''}${n.link?.startsWith('/') ? `\n${SITE}${n.link}` : ''}`)
    .join('\n\n')
  return NextResponse.json({ ok: await send(String(chatId), `FindTheVet\n\n${text}`) })
}
