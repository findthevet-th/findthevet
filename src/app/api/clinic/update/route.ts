import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createServerSupabaseClient } from '@/lib/supabaseServer'
import { writeAudit } from '@/lib/audit'

// แก้ได้เฉพาะช่องข้อมูล — status / owner_vet_id ฯลฯ ห้ามรับจาก browser
const EDITABLE = [
  'name', 'name_en', 'type', 'phone', 'line_id', 'facebook', 'website',
  'province', 'district', 'sub_district', 'address_detail',
  'opening_hours', 'is_24_hours', 'photo_url',
]

export async function POST(request: NextRequest) {
  const supabase = createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const adminSupabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )

  const body = await request.json()
  const { clinicId } = body
  const updates: Record<string, any> = {}
  for (const k of EDITABLE) if (body.updates && k in body.updates) updates[k] = body.updates[k]

  // ตรวจสอบ role ของ caller
  const { data: callerProfile } = await adminSupabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  const isAdmin = ['admin', 'super_admin'].includes(callerProfile?.role ?? '')

  if (!isAdmin) {
    // owner ต้องเป็นเจ้าของคลินิกนั้น
    const { data: clinic } = await adminSupabase
      .from('clinics')
      .select('owner_vet_id, status')
      .eq('id', clinicId)
      .single()

    if (!clinic || clinic.owner_vet_id !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    // อนุมัติแล้วต้องส่งเป็นคำขอแก้ไขให้แอดมินตรวจ
    if (clinic.status === 'approved') {
      return NextResponse.json({ error: 'Approved clinics must use an edit request' }, { status: 409 })
    }
    if (clinic.status === 'rejected' && body.updates?.status === 'pending') {
      updates.status = 'pending'
      updates.reject_reason = null
    }
  }

  if (!clinicId || Object.keys(updates).length === 0) {
    return NextResponse.json({ error: 'Nothing to update' }, { status: 400 })
  }

  const { error } = await adminSupabase.from('clinics').update(updates).eq('id', clinicId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  await writeAudit({
    actorId: user.id,
    action: 'clinics.update',
    entity: 'clinics',
    entityId: String(clinicId),
    meta: { fields: Object.keys(updates), byAdmin: isAdmin },
  })

  return NextResponse.json({ ok: true })
}
