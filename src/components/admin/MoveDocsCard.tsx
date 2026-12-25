'use client'

import { useEffect, useState } from 'react'
import { ShieldAlert } from 'lucide-react'
import toast from 'react-hot-toast'

/** แสดงเฉพาะเมื่อยังมีใบอนุญาตค้างในที่เก็บสาธารณะ — ย้ายครบแล้วการ์ดหายไปเอง */
export default function MoveDocsCard() {
  const [remaining, setRemaining] = useState(0)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])

  useEffect(() => {
    fetch('/api/admin/move-docs').then(r => r.json()).then(d => setRemaining(d.remaining || 0)).catch(() => {})
  }, [])

  const run = async () => {
    setBusy(true); setErrors([])
    try {
      let left = remaining
      while (left > 0) {
        const res = await fetch('/api/admin/move-docs', { method: 'POST' })
        const d = await res.json()
        if (!res.ok) throw new Error(d.error || 'ย้ายไม่สำเร็จ')
        left = d.remaining; setRemaining(left)
        if (!d.moved) { setErrors(d.errors || []); throw new Error(`เหลือ ${left} ไฟล์ที่ย้ายไม่สำเร็จ`) }
      }
      toast.success('ย้ายเอกสารครบแล้ว')
    } catch (e: any) { toast.error(e?.message || 'ย้ายไม่สำเร็จ') }
    setBusy(false)
  }

  if (!remaining) return null
  return (
    <div className="card border-2 border-amber-300">
      <p className="font-semibold flex items-center gap-2"><ShieldAlert className="w-5 h-5 text-amber-500" /> ใบอนุญาต {remaining} ไฟล์ยังอยู่ในที่เก็บสาธารณะ</p>
      <p className="text-sm text-gray-500 mt-1">ย้ายไปที่เก็บส่วนตัว หลังย้ายแล้วเปิดดูได้เฉพาะเจ้าของกับแอดมิน อย่าปิดหน้านี้ระหว่างย้าย</p>
      <button onClick={run} disabled={busy} className="btn-primary mt-3">{busy ? 'กำลังย้าย...' : 'ย้ายทั้งหมด'}</button>
      {errors.map((e, i) => <p key={i} className="text-xs text-red-500 mt-2">{e}</p>)}
    </div>
  )
}
