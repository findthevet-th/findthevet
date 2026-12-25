'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { Calendar, CheckCircle, MapPin, MessageCircle, PawPrint, Phone, Settings } from 'lucide-react'
import LoadingScreen from '@/components/LoadingScreen'
import CancelModal from '@/components/CancelModal'
import PrivateDocLink from '@/components/PrivateDocLink'
import { BookingBadge } from '@/components/StatusBadge'
import { createClient } from '@/lib/supabase'
import { notifyUser } from '@/lib/telegram'
import { baht, escapeHtml, formatVisitDate, type HomeVisitSettings } from '@/lib/homeVisit'
import type { Appointment, Booking } from '@/lib/types'

type Request = Appointment & { owner: { full_name: string } | null }
type Job = Booking & { appointments: Request }

export default function VetDashboard() {
  const supabase = createClient()
  const [settings, setSettings] = useState<HomeVisitSettings | null>(null)
  const [requests, setRequests] = useState<Request[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
  const [phones, setPhones] = useState<Map<string, string>>(new Map())
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState<Job | null>(null)

  const load = async () => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const [hv, open, mine, contacts] = await Promise.all([
      supabase.from('vet_home_visit').select('*').eq('vet_id', user.id).maybeSingle(),
      supabase.from('appointments').select('*, owner:owner_id(full_name)')
        .eq('preferred_vet_id', user.id).eq('status', 'open').not('quoted_fee', 'is', null).order('preferred_datetime'),
      supabase.from('bookings').select('*, appointments!inner(*, owner:owner_id(full_name))')
        .eq('vet_id', user.id).in('status', ['pending_payment', 'deposit_submitted', 'confirmed', 'awaiting_confirmation'])
        .not('appointments.quoted_fee', 'is', null).order('created_at', { ascending: false }),
      supabase.rpc('get_home_visit_contacts'),
    ])
    setFailed(!!(hv.error || open.error || mine.error))
    setSettings(hv.data as HomeVisitSettings | null)
    setRequests((open.data as unknown as Request[]) || [])
    setJobs((mine.data as unknown as Job[]) || [])
    setPhones(new Map(((contacts.data as any[]) || []).filter(c => c.phone).map(c => [c.appointment_id, c.phone])))
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  const act = async (key: string, name: string, args: Record<string, unknown>, done: string, ownerId: string, message: string) => {
    setBusy(key)
    const { error } = await supabase.rpc(name, args)
    if (error) toast.error(error.message)
    else { toast.success(done); notifyUser(ownerId, message) }
    await load()
    setBusy(null)
  }

  const respond = (r: Request, accept: boolean) => {
    const pet = escapeHtml(r.pet_name)
    if (accept) {
      act(r.id, 'respond_home_visit', { p_appointment_id: r.id, p_accept: true }, 'รับงานแล้ว รอเจ้าของโอนมัดจำ', r.owner_id,
        `🐾 <b>FindTheVet — หมอรับงานแล้ว</b>\n\nหมอรับคำขอของ <b>${pet}</b> แล้ว\nเข้าเว็บเพื่อโอนมัดจำและยืนยันนัด`)
      return
    }
    const reason = window.prompt('แจ้งเหตุผลให้เจ้าของ (ไม่บังคับ)', '')
    if (reason === null) return
    act(r.id, 'respond_home_visit', { p_appointment_id: r.id, p_accept: false, p_reason: reason }, 'แจ้งเจ้าของแล้ว', r.owner_id,
      `<b>FindTheVet — หมอไม่สะดวกรับงานนี้</b>\n\nคำขอของ <b>${pet}</b>${reason.trim() ? `\nเหตุผล: ${escapeHtml(reason.trim())}` : ''}\nลองเลือกหมอท่านอื่นได้เลย`)
  }

  const confirmDeposit = (j: Job, received: boolean) => {
    const pet = escapeHtml(j.appointments.pet_name)
    let reason: string | null = null
    if (received) {
      if (!window.confirm(`ยืนยันว่าเงิน ${baht(j.deposit_amount)} เข้าบัญชีคุณแล้ว?`)) return
    } else {
      reason = window.prompt('เกิดอะไรขึ้น? เจ้าของจะเห็นข้อความนี้', 'ยังไม่พบยอดเงินเข้าบัญชี')
      if (!reason?.trim()) return
    }
    act(j.id, 'confirm_home_visit_deposit', { p_booking_id: j.id, p_received: received, p_reason: reason },
      received ? 'ยืนยันนัดแล้ว' : 'แจ้งเจ้าของแล้ว', j.appointments.owner_id,
      received ? `✅ <b>FindTheVet — ยืนยันนัดแล้ว</b>\n\nหมอได้รับมัดจำของ <b>${pet}</b> แล้ว`
        : `⚠️ <b>FindTheVet — หมอยังไม่ได้รับมัดจำ</b>\n\n<b>${pet}</b>: ${escapeHtml(reason || '')}\nเข้าเว็บเพื่อตรวจสอบและส่งสลิปใหม่`)
  }

  const finish = (j: Job) => {
    if (!window.confirm('ยืนยันว่ารักษาเสร็จแล้ว?')) return
    act(j.id, 'finish_home_visit', { p_booking_id: j.id }, 'รอเจ้าของยืนยัน', j.appointments.owner_id,
      `✅ <b>FindTheVet — รักษาเสร็จแล้ว</b>\n\nหมอรักษา <b>${escapeHtml(j.appointments.pet_name)}</b> เสร็จแล้ว\nเข้าเว็บเพื่อยืนยันและชำระส่วนที่เหลือ`)
  }

  if (loading) return <LoadingScreen />

  const ready = settings?.bank_status === 'approved' && settings?.cert_status === 'approved'
  const accepting = ready && settings?.is_accepting

  const details = (a: Request) => (
    <div className="space-y-1.5 text-sm text-gray-500 dark:text-gray-400">
      <p className="flex items-center gap-1.5"><Calendar className="w-4 h-4 shrink-0" />{formatVisitDate(a.preferred_datetime)}</p>
      <a href={`https://www.google.com/maps?q=${a.location_lat},${a.location_lng}`} target="_blank" rel="noopener noreferrer"
        className="flex items-start gap-1.5 hover:text-primary-600 hover:underline"><MapPin className="w-4 h-4 shrink-0 mt-0.5" />{a.location_address}</a>
      <p>เจ้าของ: {a.owner?.full_name || '-'}</p>
    </div>
  )

  return (
    <div className="space-y-8 max-w-3xl mx-auto">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold">คำขอนัดฝังเข็มตามบ้าน</h1>
          <p className={`text-sm mt-0.5 ${accepting ? 'text-green-600' : 'text-gray-500'}`}>{accepting ? 'เปิดรับงานอยู่' : 'ปิดรับงานอยู่'}</p>
        </div>
        <div className="flex gap-2">
          <Link href="/vet/history" className="btn-secondary text-sm">ประวัติงาน</Link>
          <Link href="/vet/home-visit" className="btn-secondary text-sm inline-flex items-center gap-1.5"><Settings className="w-4 h-4" /> ราคาและการรับงาน</Link>
        </div>
      </div>

      {failed && <div className="card text-center text-red-500">โหลดข้อมูลไม่สำเร็จ กรุณาโหลดหน้าใหม่</div>}

      {!ready && !failed && (
        <div className="card bg-amber-50 border-amber-100 dark:bg-amber-900/20 dark:border-amber-800">
          <p className="font-semibold text-amber-800 dark:text-amber-300">เริ่มรับงานฝังเข็มตามบ้าน</p>
          <p className="text-sm text-amber-700 dark:text-amber-400 mt-1">ตั้งราคา แล้วส่งหน้าสมุดบัญชีกับใบ certificate ฝังเข็มให้แอดมินอนุมัติ จากนั้นเปิดรับงานได้เลย</p>
          <Link href="/vet/home-visit" className="btn-primary inline-block mt-4 text-sm">ตั้งค่าการรับงาน</Link>
        </div>
      )}

      <section>
        <h2 className="text-lg font-bold mb-3">รอคุณตอบรับ ({requests.length})</h2>
        {requests.length === 0 ? (
          <div className="card text-center py-10 text-gray-400"><PawPrint className="w-10 h-10 text-gray-300 mx-auto mb-2" />ยังไม่มีคำขอใหม่</div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {requests.map(r => (
              <div key={r.id} className="card space-y-3">
                <div>
                  <p className="font-semibold text-lg">{r.pet_name} <span className="text-gray-400 text-sm font-normal">({[r.pet_type, r.pet_age].filter(Boolean).join(' · ')})</span></p>
                  <p className="text-xs text-gray-400">{r.had_acupuncture_before ? `เคยฝังเข็มแล้ว · ครั้งที่ ${r.session_number}` : 'ฝังเข็มครั้งแรก'}</p>
                </div>
                <p className="text-sm whitespace-pre-line">{r.symptoms}</p>
                {details(r)}
                <div className="bg-primary-50 dark:bg-gray-800 rounded-xl p-3 text-sm space-y-1">
                  <div className="flex justify-between"><span>ค่าฝังเข็ม</span><span>{baht(r.quoted_fee)}</span></div>
                  <div className="flex justify-between"><span>ค่าเดินทาง ({r.quoted_distance_km} กม.)</span><span>{baht(r.quoted_travel_fee)}</span></div>
                  <div className="flex justify-between font-semibold border-t border-primary-100 dark:border-gray-700 pt-1"><span>รวม</span><span>{baht(Number(r.quoted_fee) + Number(r.quoted_travel_fee))}</span></div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={() => respond(r, false)} disabled={busy === r.id} className="btn-secondary">ไม่รับงาน</button>
                  <button onClick={() => respond(r, true)} disabled={busy === r.id} className="btn-primary">รับงาน</button>
                </div>
                <Link href={`/vet/appointment/${r.id}`} className="flex items-center justify-center gap-1.5 text-sm text-primary-600 hover:underline"><MessageCircle className="w-4 h-4" /> แชท / เสนอเวลาใหม่</Link>
              </div>
            ))}
          </div>
        )}
      </section>

      {jobs.length > 0 && (
        <section>
          <h2 className="text-lg font-bold mb-3">งานที่รับแล้ว ({jobs.length})</h2>
          <div className="space-y-3">
            {jobs.map(j => {
              const a = j.appointments
              const phone = phones.get(a.id)
              return (
                <div key={j.id} className="card space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold">{a.pet_name} <span className="text-gray-400 text-sm font-normal">({a.pet_type})</span></p>
                    <BookingBadge status={j.status} />
                  </div>
                  {details(a)}
                  {phone && <a href={`tel:${phone}`} className="inline-flex items-center gap-1.5 text-sm text-primary-600 hover:underline"><Phone className="w-4 h-4" />{phone}</a>}
                  <p className="text-sm">รวม <span className="font-semibold">{baht(j.total_fee)}</span> · มัดจำ {baht(j.deposit_amount)}</p>

                  {j.status === 'deposit_submitted' && j.deposit_slip_path && (
                    <div className="bg-amber-50 dark:bg-gray-800 rounded-xl p-3 space-y-3">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span>ตรวจยอดในบัญชีคุณก่อนกดยืนยัน</span>
                        <PrivateDocLink path={j.deposit_slip_path} label="ดูสลิป" />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button onClick={() => confirmDeposit(j, false)} disabled={busy === j.id} className="btn-secondary text-sm">ยังไม่ได้รับเงิน</button>
                        <button onClick={() => confirmDeposit(j, true)} disabled={busy === j.id} className="btn-primary text-sm">ได้รับมัดจำแล้ว</button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/vet/appointment/${a.id}`} className="btn-secondary inline-flex items-center gap-1.5 text-sm"><MessageCircle className="w-4 h-4" /> แชท</Link>
                    {j.status === 'confirmed' && (
                      <button onClick={() => finish(j)} disabled={busy === j.id} className="btn-primary inline-flex items-center gap-1.5 text-sm"><CheckCircle className="w-4 h-4" /> รักษาเสร็จแล้ว</button>
                    )}
                    {j.status !== 'awaiting_confirmation' && (
                      <button onClick={() => setCancelling(j)} className="text-sm text-red-500 hover:text-red-700 ml-auto">ยกเลิกงาน</button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {cancelling && (
        <CancelModal booking={cancelling} cancelledBy="vet" ownerUserId={cancelling.appointments.owner_id} petName={cancelling.appointments.pet_name}
          onClose={() => setCancelling(null)} onSuccess={() => { setCancelling(null); load() }} />
      )}
    </div>
  )
}
