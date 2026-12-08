// ส่งแจ้งเตือน Telegram ผ่าน /api/notify — chat id ของผู้รับถูกหาฝั่งเซิร์ฟเวอร์
// (telegram_chat_id ของคนอื่นอ่านจาก browser ไม่ได้แล้วตั้งแต่ล็อกคอลัมน์ profiles)

export async function notifyUser(userId: string, message: string) {
  await fetch('/api/notify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId, message }),
  }).catch(() => {})
}

export async function notifyAdmin(message: string) {
  await fetch('/api/notify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ to: 'admin', message }),
  }).catch(() => {})
}

/** ปุ่ม "ทดสอบ" ในหน้าตั้งค่า — ส่งข้อความทดสอบตายตัวไปยัง chat id ที่ผู้ใช้เพิ่งกรอก */
export async function sendTelegramTest(chatId: string): Promise<boolean> {
  try {
    const res = await fetch('/api/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ test_chat_id: chatId }),
    })
    const data = await res.json()
    return !!data.ok
  } catch {
    return false
  }
}
