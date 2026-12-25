'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Home } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { useLang } from '@/contexts/LanguageContext'
import { PLATFORM_BASE_FARE, PLATFORM_RATE_PER_KM } from '@/lib/distance'
import type { HomeVisitVet } from '@/lib/homeVisit'
import { HOME_VISIT_OPEN } from '@/lib/features'

/** การ์ด "รับฝังเข็มตามบ้าน" บนโปรไฟล์หมอ — ไม่แสดงอะไรเลยถ้าหมอไม่ได้เปิดรับงาน */
export default function HomeVisitCard({ vetId }: { vetId: string }) {
  const supabase = createClient()
  const { lang } = useLang()
  const [info, setInfo] = useState<HomeVisitVet | null>(null)
  const [me, setMe] = useState<string | null>(null)

  useEffect(() => {
    if (!HOME_VISIT_OPEN) return
    const load = async () => {
      const [{ data }, { data: { user } }] = await Promise.all([supabase.rpc('get_home_visit_vets'), supabase.auth.getUser()])
      setInfo(((data as HomeVisitVet[]) || []).find(v => v.vet_id === vetId) ?? null)
      setMe(user?.id ?? null)
    }
    load()
  }, [vetId])

  if (!info) return null
  const en = lang === 'en'
  const thb = (n: number) => `${Number(n).toLocaleString()} ${en ? 'THB' : 'บาท'}`

  return (
    <div className="card space-y-3">
      <p className="font-semibold flex items-center gap-2"><Home className="w-4 h-4 text-primary-500" />{en ? 'Home acupuncture visits' : 'รับฝังเข็มตามบ้าน'}</p>
      <div className="text-sm space-y-1">
        <div className="flex justify-between"><span className="text-gray-500">{en ? 'Acupuncture' : 'ค่าฝังเข็ม'}</span><span className="font-semibold">{thb(info.fee)}</span></div>
        <div className="flex justify-between gap-3"><span className="text-gray-500 shrink-0">{en ? 'Travel' : 'ค่าเดินทาง'}</span>
          <span className="text-right">{info.travel_mode === 'fixed' ? thb(info.travel_fixed_fee ?? 0)
            : en ? `${PLATFORM_BASE_FARE} + ${PLATFORM_RATE_PER_KM} THB/km, round trip` : `${PLATFORM_BASE_FARE} + ${PLATFORM_RATE_PER_KM} บาท/กม. ไป-กลับ`}</span></div>
      </div>
      {me !== vetId && (
        <Link href={me ? `/owner/request/new?vet=${vetId}` : '/auth/login'} className="btn-primary block text-center py-3">
          {me ? (en ? 'Book a home visit' : 'นัดหมอมาที่บ้าน') : (en ? 'Log in to book' : 'เข้าสู่ระบบเพื่อนัดหมอ')}
        </Link>
      )}
    </div>
  )
}
