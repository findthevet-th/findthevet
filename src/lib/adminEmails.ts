// email ของผู้ใช้คนอื่นอ่านตรงจาก profiles ไม่ได้แล้ว — แอดมินดึงผ่าน rpc('admin_get_emails')
// (ฟังก์ชันใน DB คืนค่าว่างถ้าผู้เรียกไม่ใช่แอดมิน)
export async function fetchEmails(
  supabase: any,
  ids: (string | null | undefined)[],
): Promise<Map<string, string | null>> {
  const uniq = Array.from(new Set(ids.filter(Boolean))) as string[]
  if (uniq.length === 0) return new Map()
  const { data } = await supabase.rpc('admin_get_emails', { p_ids: uniq })
  return new Map(((data as any[]) || []).map(r => [r.id, r.email ?? null]))
}
