'use client'

import { useState } from 'react'
import { X, AlertTriangle } from 'lucide-react'
import toast from 'react-hot-toast'
import { createClient } from '@/lib/supabase'
import { notifyAdmin, notifyUser } from '@/lib/telegram'
import { baht, escapeHtml } from '@/lib/homeVisit'
import type { Booking } from '@/lib/types'

interface CancelModalProps {
  booking: Booking
  cancelledBy: 'owner' | 'vet'
  ownerUserId: string
  petName: string
  onClose: () => void
  onSuccess: () => void
}

export default function CancelModal({ booking, cancelledBy, ownerUserId, petName, onClose, onSuccess }: CancelModalProps) {
  const supabase = createClient()
  const [loading, setLoading] = useState(false)

  const byOwner = cancelledBy === 'owner'
  const depositSent = booking.status === 'deposit_submitted' || booking.status === 'confirmed'
  const deposit = baht(booking.deposit_amount)

  const handleCancel = async () => {
    setLoading(true)
    const { error } = await supabase.rpc('cancel_home_visit', { p_appointment_id: booking.appointment_id })
    if (error) { toast.error(error.message); setLoading(false); return }

    const pet = escapeHtml(petName)
    if (byOwner) {
      notifyUser(booking.vet_id, `❌ <b>FindTheVet — เจ้าของยกเลิกนัด</b>\n\nยกเลิกนัดของ <b>${pet}</b>`)
    } else {
      notifyUser(ownerUserId, `❌ <b>FindTheVet — หมอยกเลิกนัด</b>\n\nยกเลิกนัดของ <b>${pet}</b>${depositSent ? `\nหมอต้องโอนมัดจำ ${deposit} คืนให้คุณเต็มจำนวน` : ''}`)
      // เงินอยู่กับหมอ ไม่ได้ผ่านระบบ — ให้แอดมินรู้ไว้เผื่อต้องตามเรื่องคืนเงิน
      if (depositSent) notifyAdmin(`⚠️ <b>FindTheVet — หมอยกเลิกหลังเจ้าของโอนมัดจำ</b>\n\n<b>${pet}</b> มัดจำ ${deposit} ที่หมอต้องโอนคืนเจ้าของ`)
    }
    toast.success('ยกเลิกแล้ว')
    onSuccess()
  }

  const message = !depositSent ? 'ยังไม่มีการโอนมัดจำ ยกเลิกได้โดยไม่มีค่าใช้จ่าย'
    : byOwner ? `มัดจำ ${deposit} ที่โอนแล้วจะเป็นของหมอ ไม่ได้รับคืน`
    : `คุณต้องโอนมัดจำ ${deposit} คืนให้เจ้าของเต็มจำนวน ติดต่อเจ้าของในแชทของนัดเพื่อขอเลขบัญชี`

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="bg-white dark:bg-gray-900 rounded-2xl w-full max-w-sm shadow-xl">
        <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-800">
          <h2 className="font-bold text-lg flex items-center gap-2"><AlertTriangle className="w-5 h-5 text-red-500" /> ยกเลิกนัดของ {petName}</h2>
          {!loading && <button onClick={onClose} aria-label="ปิด"><X className="w-5 h-5 text-gray-400" /></button>}
        </div>
        <div className="p-5 space-y-4">
          <p className={`rounded-xl p-4 text-sm ${depositSent ? 'bg-red-50 text-red-700' : 'bg-gray-50 text-gray-600 dark:bg-gray-800 dark:text-gray-300'}`}>{message}</p>
          <div className="grid grid-cols-2 gap-3">
            <button onClick={onClose} disabled={loading} className="btn-secondary py-2.5">ไม่ยกเลิก</button>
            <button onClick={handleCancel} disabled={loading}
              className="bg-red-500 hover:bg-red-600 text-white rounded-xl py-2.5 font-medium text-sm transition-colors disabled:opacity-50">
              {loading ? 'กำลังยกเลิก...' : 'ยืนยันยกเลิก'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
