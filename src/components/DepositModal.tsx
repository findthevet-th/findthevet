'use client'

import { useEffect, useState } from 'react'
import { Copy, Loader2, Upload, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { createClient } from '@/lib/supabase'
import { notifyUser } from '@/lib/telegram'
import { baht, escapeHtml, uploadPrivateDoc } from '@/lib/homeVisit'
import type { Booking } from '@/lib/types'

interface Bank { bank_name: string; bank_account_no: string; bank_account_name: string }

interface Props {
  booking: Booking
  petName: string
  /** deposit = โอนมัดจำ + แนบสลิป, final = ยืนยันรักษาเสร็จ + ชำระส่วนที่เหลือ */
  mode: 'deposit' | 'final'
  onClose: () => void
  onSuccess: () => void
}

/** เงินโอนตรงเข้าบัญชีหมอ (เฉพาะบัญชีที่แอดมินอนุมัติแล้ว) — ระบบไม่ได้รับเงินแทน */
export default function DepositModal({ booking, petName, mode, onClose, onSuccess }: Props) {
  const supabase = createClient()
  const [bank, setBank] = useState<Bank | null>(null)
  const [loading, setLoading] = useState(true)
  const [file, setFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)

  const isDeposit = mode === 'deposit'
  const amount = isDeposit ? booking.deposit_amount : booking.total_fee - booking.deposit_amount

  useEffect(() => {
    supabase.rpc('get_home_visit_bank', { p_booking_id: booking.id }).then(({ data }) => {
      setBank(((data as Bank[]) || [])[0] ?? null)
      setLoading(false)
    })
  }, [booking.id])

  const copy = async () => {
    if (!bank) return
    try { await navigator.clipboard.writeText(bank.bank_account_no); toast.success('คัดลอกเลขบัญชีแล้ว') }
    catch { toast.error('คัดลอกไม่สำเร็จ') }
  }

  const submit = async () => {
    if (isDeposit && !file) { toast.error('กรุณาแนบสลิป'); return }
    setSaving(true)
    try {
      if (isDeposit) {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) throw new Error('กรุณาเข้าสู่ระบบใหม่')
        const path = await uploadPrivateDoc(supabase, user.id, 'slip', file!)
        const { error } = await supabase.rpc('submit_home_visit_slip', { p_booking_id: booking.id, p_slip_path: path })
        if (error) throw new Error(error.message)
        notifyUser(booking.vet_id, `💰 <b>FindTheVet — ได้รับสลิปมัดจำ</b>\n\nเจ้าของ <b>${escapeHtml(petName)}</b> แจ้งโอนมัดจำ ${baht(amount)}\nตรวจยอดเงินในบัญชี แล้วเข้าเว็บเพื่อยืนยันนัด`)
        toast.success('ส่งสลิปแล้ว รอหมอยืนยัน')
      } else {
        const { error } = await supabase.rpc('complete_home_visit', { p_booking_id: booking.id })
        if (error) throw new Error(error.message)
        notifyUser(booking.vet_id, `🎉 <b>FindTheVet — ปิดงานเรียบร้อย</b>\n\nเจ้าของ <b>${escapeHtml(petName)}</b> ยืนยันว่ารักษาเสร็จและชำระครบแล้ว`)
        toast.success('ปิดงานแล้ว ขอบคุณครับ')
      }
      onSuccess()
    } catch (e: any) {
      toast.error(e?.message || 'เกิดข้อผิดพลาด กรุณาลองใหม่')
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="bg-white dark:bg-gray-900 rounded-2xl w-full max-w-md shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-800">
          <h2 className="text-lg font-bold">{isDeposit ? 'โอนมัดจำ' : 'ยืนยันและชำระส่วนที่เหลือ'}</h2>
          {!saving && <button onClick={onClose} aria-label="ปิด" className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>}
        </div>

        <div className="p-5 space-y-4">
          <div className="bg-gray-50 dark:bg-gray-800 rounded-xl p-4 space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-gray-500">ค่าฝังเข็ม</span><span>{baht(booking.acupuncture_fee)}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">ค่าเดินทาง ({booking.distance_km} กม.)</span><span>{baht(booking.travel_fee)}</span></div>
            <div className="flex justify-between border-t border-gray-200 dark:border-gray-700 pt-2"><span className="text-gray-500">รวม</span><span>{baht(booking.total_fee)}</span></div>
            <div className="flex justify-between font-bold text-base text-primary-700 dark:text-primary-400">
              <span>{isDeposit ? 'มัดจำ 50%' : 'ส่วนที่เหลือ'}</span><span>{baht(amount)}</span>
            </div>
          </div>

          {loading ? <Loader2 className="w-5 h-5 animate-spin text-gray-400 mx-auto" /> : bank ? (
            <div className="border border-gray-200 dark:border-gray-700 rounded-xl p-4 text-sm">
              <p className="text-xs text-gray-400 mb-1">{isDeposit ? 'โอนเข้าบัญชีหมอ' : 'โอนเข้าบัญชีหมอ หรือจ่ายเงินสดกับหมอโดยตรง'}</p>
              <p>{bank.bank_name}</p>
              <div className="flex items-center justify-between gap-2">
                <p className="text-lg font-bold tracking-wide">{bank.bank_account_no}</p>
                <button onClick={copy} className="flex items-center gap-1 text-xs text-primary-600 hover:underline shrink-0"><Copy className="w-3.5 h-3.5" /> คัดลอก</button>
              </div>
              <p className="text-gray-500">{bank.bank_account_name}</p>
            </div>
          ) : (
            <p className="text-sm text-amber-700 bg-amber-50 rounded-xl p-3">บัญชีของหมออยู่ระหว่างตรวจสอบ กรุณาอย่าเพิ่งโอนเงิน{isDeposit ? '' : ' หากชำระกับหมอโดยตรงแล้วกดยืนยันได้'}</p>
          )}

          {isDeposit && bank && (
            <label className="flex items-center gap-2 border-2 border-dashed border-gray-300 dark:border-gray-600 hover:border-primary-400 rounded-xl px-4 py-3 cursor-pointer text-sm text-gray-500">
              <Upload className="w-4 h-4 shrink-0" />
              <span className="truncate">{file ? file.name : 'แนบสลิปโอนเงิน'}</span>
              <input type="file" accept="image/*,application/pdf" className="hidden" onChange={e => { setFile(e.target.files?.[0] ?? null); e.target.value = '' }} />
            </label>
          )}

          {(!isDeposit || bank) && (
            <button onClick={submit} disabled={saving || loading || (isDeposit && !file)} className="btn-primary w-full py-3">
              {saving ? 'กำลังส่ง...' : isDeposit ? 'ส่งสลิปให้หมอ' : 'ยืนยันว่ารักษาเสร็จและชำระครบแล้ว'}
            </button>
          )}
          {isDeposit && <p className="text-xs text-gray-400 text-center">ส่วนที่เหลือ {baht(booking.total_fee - booking.deposit_amount)} ชำระวันที่หมอไปรักษา หากคุณยกเลิกหลังโอน มัดจำจะเป็นของหมอ</p>}
        </div>
      </div>
    </div>
  )
}
