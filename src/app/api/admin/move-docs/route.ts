import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createServerSupabaseClient } from '@/lib/supabaseServer'
import { writeAudit } from '@/lib/audit'
import { PRIVATE_BUCKET } from '@/lib/homeVisit'

// ย้ายเอกสารจาก bucket สาธารณะ (clinic-docs) ไป bucket ส่วนตัว — super_admin กดจากหน้า dashboard
// ลำดับต่อไฟล์: คัดลอก → เช็คขนาดปลายทางตรงกัน → อัปเดต DB → ลบต้นฉบับ (ล้มกลางทางกดซ้ำได้)
export const dynamic = 'force-dynamic'
export const maxDuration = 30

const PUBLIC_BUCKET = 'clinic-docs'
const BATCH = 6
const FOLDERS = [
  { folder: 'vet-licenses', kind: 'license', table: 'vet_profiles', column: 'license_doc_url' },
  { folder: 'clinic-licenses', kind: 'clinic-license', table: 'clinics', column: 'license_doc_url' },
  { folder: 'clinic-claims', kind: 'clinic-claim', table: 'clinic_ownership_requests', column: 'proof_url' },
] as const

const fail = (error: string, status: number) => ({ res: NextResponse.json({ error }, { status }) })

// แยกสาเหตุให้ชัด — การ์ดบน dashboard เอาข้อความนี้ไปแสดง
async function authorize() {
  const { data: { user } } = await createServerSupabaseClient().auth.getUser()
  if (!user) return fail('Forbidden', 403)
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return fail('เซิร์ฟเวอร์ยังไม่ได้ตั้งค่า SUPABASE_SERVICE_ROLE_KEY', 500)
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: me, error } = await admin.from('profiles').select('role').eq('id', user.id).single()
  if (error) return fail(`อ่านสิทธิ์ผู้ใช้ไม่ได้: ${error.message}`, 500)
  if (me?.role !== 'super_admin') return fail('Forbidden', 403)
  return { admin, userId: user.id }
}

type Admin = Extract<Awaited<ReturnType<typeof authorize>>, { userId: string }>['admin']

async function listPending(admin: Admin) {
  const lists = await Promise.all(FOLDERS.map(async f => {
    const { data, error } = await admin.storage.from(PUBLIC_BUCKET).list(f.folder, { limit: 1000 })
    if (error) throw new Error(error.message)
    return (data || []).filter(o => o.id && !o.name.startsWith('.')).map(o => ({ ...f, name: o.name, size: Number(o.metadata?.size ?? -1) }))
  }))
  return lists.flat()
}

async function moveOne(admin: Admin, f: Awaited<ReturnType<typeof listPending>>[number]) {
  const from = `${f.folder}/${f.name}`
  // ชื่อเดิม <user id>-<เวลา>.<นามสกุล> → <user id>/<ชนิด>-<เวลา>.<นามสกุล>
  const m = f.name.match(/^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})-(.+)$/)
  const dir = m ? m[1] : 'legacy'
  const base = `${f.kind}-${m ? m[2] : f.name}`
  const to = `${dir}/${base}`

  const sizeAt = async () => {
    const { data } = await admin.storage.from(PRIVATE_BUCKET).list(dir, { search: base, limit: 10 })
    return Number(data?.find(o => o.name === base)?.metadata?.size ?? -1)
  }
  if (await sizeAt() !== f.size) {
    const { error } = await admin.storage.from(PUBLIC_BUCKET).copy(from, to, { destinationBucket: PRIVATE_BUCKET })
    if (error) throw new Error(`copy: ${error.message}`)
    if (f.size < 0 || await sizeAt() !== f.size) throw new Error('copy: size mismatch')
  }

  const publicUrl = admin.storage.from(PUBLIC_BUCKET).getPublicUrl(from).data.publicUrl
  const { error: dbErr } = await admin.from(f.table).update({ [f.column]: to }).eq(f.column, publicUrl)
  if (dbErr) throw new Error(`db: ${dbErr.message}`)
  // ยังมีแถวอ้างไฟล์นี้อยู่ (URL รูปแบบอื่น) = ห้ามลบต้นฉบับ
  const { count, error: refErr } = await admin.from(f.table)
    .select(f.column, { count: 'exact', head: true }).like(f.column, `%${PUBLIC_BUCKET}/${from}%`)
  if (refErr || count) throw new Error('db: still referenced')

  const { error: rmErr } = await admin.storage.from(PUBLIC_BUCKET).remove([from])
  if (rmErr) throw new Error(`remove: ${rmErr.message}`)
}

export async function GET() {
  const auth = await authorize()
  if ('res' in auth) return auth.res
  try {
    return NextResponse.json({ remaining: (await listPending(auth.admin)).length })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}

export async function POST() {
  const auth = await authorize()
  if ('res' in auth) return auth.res
  try {
    const pending = await listPending(auth.admin)
    const errors: string[] = []
    let moved = 0
    // เลื่อนผ่านไฟล์ที่ล้ม ไม่ให้ไฟล์เสียไม่กี่ไฟล์ค้างหัวคิวจนไฟล์อื่นไม่ได้ย้าย
    for (let i = 0; i < pending.length && moved < BATCH && errors.length < BATCH; i += 3) {
      const results = await Promise.allSettled(pending.slice(i, i + 3).map(f => moveOne(auth.admin, f)))
      results.forEach((r, j) => {
        if (r.status === 'fulfilled') moved++
        else errors.push(`${pending[i + j].folder}: ${r.reason?.message ?? 'error'}`)
      })
    }
    if (moved) await writeAudit({ actorId: auth.userId, action: 'docs.move_private', entity: 'storage', entityId: PUBLIC_BUCKET, meta: { moved, errors } })
    return NextResponse.json({ moved, remaining: pending.length - moved, errors })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
