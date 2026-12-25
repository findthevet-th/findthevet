'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { Calendar, MapPin, MessageCircle, PawPrint, Phone, Plus } from 'lucide-react'
import LoadingScreen from '@/components/LoadingScreen'
import CancelModal from '@/components/CancelModal'
import DepositModal from '@/components/DepositModal'
import { AppointmentBadge, BookingBadge } from '@/components/StatusBadge'
import { createClient } from '@/lib/supabase'
import { relayTelegram } from '@/lib/telegram'
import { baht, formatVisitDate } from '@/lib/homeVisit'
import { HOME_VISIT_OPEN } from '@/lib/features'
import type { Appointment, Booking } from '@/lib/types'

type Visit = Appointment & { vet: { full_name: string } | null; booking: Booking | null }

export default function OwnerDashboard() {
  const supabase = createClient()
  const [visits, setVisits] = useState<Visit[]>([])
  const [phones, setPhones] = useState<Map<string, string>>(new Map())
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [paying, setPaying] = useState<{ visit: Visit; mode: 'deposit' | 'final' } | null>(null)
  const [cancelling, setCancelling] = useState<Visit | null>(null)

  const load = async () => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const [apts, contacts] = await Promise.all([
      supabase.from('appointments').select('*, vet:preferred_vet_id(full_name), bookings(*)')
        .eq('owner_id', user.id).order('created_at', { ascending: false }),
      supabase.rpc('get_home_visit_contacts'),
    ])
    setFailed(!!apts.error)
    setVisits(((apts.data as any[]) || []).map(a => ({
      ...a,
      // appointment_id เป็น unique → PostgREST อาจคืนเป็น object เดี่ยวแทน array
      booking: (Array.isArray(a.bookings) ? a.bookings[0] : a.bookings) ?? null,
    })))
    setPhones(new Map(((contacts.data as any[]) || []).filter(c => c.phone).map(c => [c.appointment_id, c.phone])))
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  const cancelRequest = async (v: Visit) => {
    if (!window.confirm(`ยกเลิกคำขอนัดของ ${v.pet_name}?`)) return
    const { error } = await supabase.rpc('cancel_home_visit', { p_appointment_id: v.id })
    if (error) { toast.error(error.message); return }
    if (v.preferred_vet_id) relayTelegram(v.preferred_vet_id)
    toast.success('ยกเลิกคำขอแล้ว')
    load()
  }

  if (loading) return <LoadingScreen />

  return (
    <div className="max-w-3xl mx-auto">
      <div className="flex items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold">นัดหมายของฉัน</h1>
          <p className="text-gray-500 text-sm mt-0.5">{HOME_VISIT_OPEN ? 'นัดหมอฝังเข็มมารักษาที่บ้าน' : 'ปิดรับนัดใหม่ชั่วคราว'}</p>
        </div>
        {HOME_VISIT_OPEN && <Link href="/owner/request/new" className="btn-primary inline-flex items-center gap-2 shrink-0"><Plus className="w-4 h-4" /> นัดใหม่</Link>}
      </div>

      {failed ? <div className="card text-center text-red-500">โหลดข้อมูลไม่สำเร็จ กรุณาโหลดหน้าใหม่</div>
        : visits.length === 0 ? (
          <div className="card text-center py-16">
            <PawPrint className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 font-medium">ยังไม่มีนัดหมาย</p>
            {HOME_VISIT_OPEN && <p className="text-gray-400 text-sm mt-1">เลือกหมอ ดูราคา แล้วส่งคำขอนัดได้เลย</p>}
          </div>
        ) : (
          <div className="space-y-4">
            {visits.map(v => {
              const b = v.booking
              const phone = phones.get(v.id)
              const active = v.status === 'open' || v.status === 'accepted'
              const total = b ? b.total_fee : v.quoted_fee != null ? Number(v.quoted_fee) + Number(v.quoted_travel_fee) : null
              return (
                <div key={v.id} className="card space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-lg">{v.pet_name} <span className="text-gray-400 text-sm font-normal">({[v.pet_type, v.pet_age].filter(Boolean).join(' · ')})</span></p>
                    {b ? <BookingBadge status={b.status} /> : <AppointmentBadge status={v.status} />}
                  </div>
                  <p className="text-sm text-gray-600 dark:text-gray-300 line-clamp-2">{v.symptoms}</p>
                  <div className="space-y-1.5 text-sm text-gray-500 dark:text-gray-400">
                    <p>หมอ: <span className="font-medium text-gray-700 dark:text-gray-200">{v.vet?.full_name || 'ไม่ระบุ'}</span></p>
                    <p className="flex items-center gap-1.5"><Calendar className="w-4 h-4 shrink-0" />{formatVisitDate(v.preferred_datetime)}</p>
                    <p className="flex items-start gap-1.5"><MapPin className="w-4 h-4 shrink-0 mt-0.5" />{v.location_address}</p>
                    {phone && <a href={`tel:${phone}`} className="inline-flex items-center gap-1.5 text-primary-600 hover:underline"><Phone className="w-4 h-4" />{phone}</a>}
                  </div>
                  {total != null && <p className="text-sm">รวม <span className="font-semibold">{baht(total)}</span>{b && <> · มัดจำ {baht(b.deposit_amount)}</>}</p>}

                  {v.status === 'declined' && <p className="text-sm text-gray-500 bg-gray-50 dark:bg-gray-800 rounded-xl p-3">หมอไม่สะดวกรับงานนี้{v.decline_reason ? `: ${v.decline_reason}` : ''}</p>}
                  {b?.status === 'pending_payment' && b.deposit_reject_reason && <p className="text-sm text-red-600 bg-red-50 rounded-xl p-3">หมอยังไม่ยืนยันมัดจำ: {b.deposit_reject_reason}</p>}
                  {b?.status === 'deposit_submitted' && <p className="text-sm text-gray-500">ส่งสลิปแล้ว รอหมอตรวจยอดเงิน</p>}
                  {b?.status === 'cancelled' && (
                    <p className="text-sm text-gray-500">ยกเลิกโดย{b.cancelled_by === 'owner' ? 'คุณ' : 'หมอ'}
                      {b.cancelled_by === 'vet' && b.deposit_slip_path && ' หมอต้องโอนมัดจำคืนให้คุณเต็มจำนวน หากมีปัญหาแจ้งได้ที่ปุ่ม Feedback'}</p>
                  )}

                  {v.preferred_vet_id && (active || b?.status === 'cancelled') && (
                    <div className="flex flex-wrap items-center gap-2">
                      {b?.status === 'pending_payment' && <button onClick={() => setPaying({ visit: v, mode: 'deposit' })} className="btn-primary text-sm">โอนมัดจำ {baht(b.deposit_amount)}</button>}
                      {b?.status === 'awaiting_confirmation' && <button onClick={() => setPaying({ visit: v, mode: 'final' })} className="btn-primary text-sm">ยืนยันและชำระส่วนที่เหลือ</button>}
                      <Link href={`/owner/appointment/${v.id}`} className="btn-secondary inline-flex items-center gap-1.5 text-sm"><MessageCircle className="w-4 h-4" /> แชทกับหมอ</Link>
                      {active && b?.status !== 'awaiting_confirmation' && (
                        <button onClick={() => (b ? setCancelling(v) : cancelRequest(v))} className="text-sm text-red-500 hover:text-red-700 ml-auto">{b ? 'ยกเลิกนัด' : 'ยกเลิกคำขอ'}</button>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

      {paying?.visit.booking && (
        <DepositModal booking={paying.visit.booking} petName={paying.visit.pet_name} mode={paying.mode}
          onClose={() => setPaying(null)} onSuccess={() => { setPaying(null); load() }} />
      )}
      {cancelling?.booking && (
        <CancelModal booking={cancelling.booking} cancelledBy="owner" ownerUserId={cancelling.owner_id} petName={cancelling.pet_name}
          onClose={() => setCancelling(null)} onSuccess={() => { setCancelling(null); load() }} />
      )}
    </div>
  )
}
