'use client'

import LoadingScreen from '@/components/LoadingScreen'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { ShieldCheck, ExternalLink, MapPin, Calendar, ArrowLeft, Phone, Clock, MessageCircle, Facebook } from 'lucide-react'
import ChatButton from '@/components/ChatButton'
import Link from 'next/link'
import Image from 'next/image'

interface Slot {
  day: number
  start_time: string
  end_time: string
}

interface VetSchedule {
  id: string
  place_name: string
  clinic_phone: string | null
  sub_district: string | null
  district: string | null
  province: string
  slots: Slot[]
}

interface VetDetail {
  user_id: string
  bio: string | null
  license_number: string | null
  additional_education: string[]
  is_available: boolean
  is_hidden: boolean
  location_name: string | null
  acupuncture_fee: number | null
  travel_rate: number | null
  full_name: string
  avatar_url: string | null
  phone: string | null
  line_id: string | null
  facebook_url: string | null
  show_phone: boolean
  show_line: boolean
  show_facebook: boolean
  allow_chat: boolean
  schedules: VetSchedule[]
}

const DAY_NAMES = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์']

const EDU_LABELS: Record<string, string> = {
  internship: 'Internship (ฝึกอบรมพิเศษ)',
  certificate: 'Certificate (ใบรับรองเฉพาะทาง)',
  resident: 'Resident (ผู้เชี่ยวชาญ)',
}

const VERIFY_URL = 'http://209.15.98.88/index.php?option=com_content&view=article&id=183'

export default function VetDetailPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const supabase = createClient()
  const [vet, setVet] = useState<VetDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [lightbox, setLightbox] = useState(false)
  const [me, setMe] = useState('')

  useEffect(() => {
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (user) setMe(user.id)
      // get_public_vet ส่งช่องทางติดต่อมาเฉพาะช่องที่หมอเปิดไว้ (ปิด = null) จึงตั้ง show_* = true ได้เลย
      const [{ data: vp }, { data: schedules }] = await Promise.all([
        supabase.rpc('get_public_vet', { p_vet_id: id }),
        supabase.from('vet_schedules').select('*').eq('vet_id', id).order('created_at'),
      ])

      if (!vp) { setLoading(false); return }
      const v = vp as any
      setVet({
        ...v,
        is_hidden: !!v.hidden,
        full_name: v.full_name || '',
        additional_education: v.additional_education || [],
        show_phone: true,
        show_line: true,
        show_facebook: true,
        allow_chat: v.allow_chat ?? true,
        schedules: (schedules as VetSchedule[]) || [],
      })
      setLoading(false)
    }
    load()
  }, [id])

  if (loading) return <LoadingScreen />
  if (!vet) return <div className="text-center py-20 text-gray-400">ไม่พบข้อมูลหมอ</div>
  if (vet.is_hidden) {
    return (
      <div className="max-w-lg mx-auto text-center py-20 px-4">
        <p className="text-gray-500 font-medium">โปรไฟล์นี้ถูกซ่อนชั่วคราว</p>
        <p className="text-sm text-gray-400 mt-1">สัตวแพทย์ท่านนี้ปิดการแสดงโปรไฟล์ไว้ชั่วคราว</p>
      </div>
    )
  }

  const hasContact =
    (vet.show_phone && !!vet.phone) ||
    (vet.show_line && !!vet.line_id) ||
    (vet.show_facebook && !!vet.facebook_url)
  const canChat = vet.allow_chat && !!me && me !== vet.user_id
  const fbHref = vet.facebook_url?.startsWith('http')
    ? vet.facebook_url
    : `https://facebook.com/${(vet.facebook_url || '').replace(/^@/, '')}`

  return (
    <div className="max-w-lg mx-auto space-y-4">
      <div className="flex items-center gap-3 mb-2">
        <button onClick={() => router.back()}
          className="p-2 rounded-xl hover:bg-gray-100 transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-xl font-bold">โปรไฟล์สัตวแพทย์</h1>
      </div>

      {/* รูปและชื่อ */}
      <div className="card flex flex-col items-center text-center gap-3">
        {vet.avatar_url ? (
          <button onClick={() => setLightbox(true)} className="relative group cursor-zoom-in">
            <Image src={vet.avatar_url} alt={vet.full_name} width={96} height={96}
              className="w-24 h-24 rounded-full object-cover border-4 border-primary-100 group-hover:brightness-90 transition-all" />
            <div className="absolute inset-0 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
              <span className="text-white text-xs bg-black/40 px-2 py-0.5 rounded-full">ขยาย</span>
            </div>
          </button>
        ) : (
          <div className="w-24 h-24 rounded-full bg-primary-100 flex items-center justify-center text-primary-600 text-3xl font-bold">
            {vet.full_name[0] || 'H'}
          </div>
        )}
        <div>
          <h2 className="text-xl font-bold text-gray-900">{vet.full_name}</h2>
        </div>

        {vet.additional_education?.length > 0 && (
          <div className="flex flex-wrap justify-center gap-1.5">
            {vet.additional_education.map(k => (
              <span key={k} className="text-xs bg-blue-50 text-blue-600 border border-blue-100 px-2 py-0.5 rounded-full">
                {EDU_LABELS[k] || k}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* ใบอนุญาต */}
      {vet.license_number && (
        <div className="card flex items-center gap-3">
          <ShieldCheck className="w-5 h-5 text-green-500 shrink-0" />
          <div className="flex-1">
            <p className="text-sm text-gray-500">เลขใบอนุญาต</p>
            <p className="font-semibold">{vet.license_number}</p>
          </div>
          <a href={VERIFY_URL} target="_blank" rel="noopener noreferrer"
            className="text-xs text-blue-500 hover:underline flex items-center gap-1 shrink-0">
            ตรวจสอบ <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      )}

      {/* bio */}
      {vet.bio && (
        <div className="card">
          <p className="text-sm font-semibold text-gray-500 mb-1">เกี่ยวกับหมอ</p>
          <p className="text-gray-700 text-sm leading-relaxed">{vet.bio}</p>
        </div>
      )}

      {/* ช่องทางติดต่อ — หมอเลือกเปิด/ปิดได้เอง */}
      {(hasContact || canChat) && (
        <div className="card space-y-3">
          <p className="text-sm font-semibold text-gray-500">ช่องทางติดต่อ</p>

          {vet.show_phone && vet.phone && (
            <a href={`tel:${vet.phone}`} className="flex items-center gap-3 group">
              <Phone className="w-4 h-4 text-primary-500 shrink-0" />
              <div>
                <p className="text-xs text-gray-400">เบอร์ติดต่อหมอ</p>
                <span className="font-semibold text-primary-600 group-hover:underline">{vet.phone}</span>
              </div>
            </a>
          )}

          {vet.show_line && vet.line_id && (
            <div className="flex items-center gap-3">
              <MessageCircle className="w-4 h-4 text-green-500 shrink-0" />
              <div>
                <p className="text-xs text-gray-400">LINE</p>
                <span className="font-semibold">{vet.line_id}</span>
              </div>
            </div>
          )}

          {vet.show_facebook && vet.facebook_url && (
            <a href={fbHref} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 group">
              <Facebook className="w-4 h-4 text-blue-500 shrink-0" />
              <div>
                <p className="text-xs text-gray-400">Facebook</p>
                <span className="font-semibold text-blue-600 group-hover:underline break-all">{vet.facebook_url}</span>
              </div>
            </a>
          )}

          {canChat && <ChatButton targetUserId={vet.user_id} className="w-full" />}
        </div>
      )}

      {/* ตารางออกตรวจ */}
      {vet.schedules.length > 0 && (
        <div className="card space-y-3">
          <div className="flex items-center gap-2 mb-1">
            <Calendar className="w-4 h-4 text-primary-500" />
            <p className="font-semibold text-gray-800">ตารางออกตรวจ</p>
          </div>
          {vet.schedules.map(s => (
            <div key={s.id} className="bg-gray-50 rounded-xl p-3">
              <p className="font-medium text-sm text-gray-800">{s.place_name}</p>
              <div className="flex items-center gap-1 text-xs text-gray-500 mt-0.5">
                <MapPin className="w-3 h-3 shrink-0" />
                {[s.sub_district, s.district, s.province].filter(Boolean).join(' · ')}
              </div>
              {s.clinic_phone && (
                <a href={`tel:${s.clinic_phone}`} className="flex items-center gap-1 text-xs text-primary-600 hover:underline mt-0.5">
                  <Phone className="w-3 h-3 shrink-0" />
                  {s.clinic_phone}
                </a>
              )}
              <div className="mt-1.5 space-y-1">
                {(s.slots || []).map((slot, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs text-gray-600">
                    <span className="bg-primary-100 text-primary-700 px-2 py-0.5 rounded font-medium">
                      {DAY_NAMES[slot.day]}
                    </span>
                    <Clock className="w-3 h-3 text-gray-400" />
                    {slot.start_time.slice(0,5)}–{slot.end_time.slice(0,5)} น.
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* coming soon */}
      <div className="card bg-amber-50 border border-amber-100 text-center py-4">
        <p className="text-amber-700 font-medium text-sm">🔧 ระบบนัดหมายออนไลน์กำลังจะเปิดเร็วๆ นี้</p>
        <p className="text-amber-600 text-xs mt-1">ขณะนี้สามารถดูตารางออกตรวจและติดต่อคลินิกโดยตรง</p>
      </div>

      {/* Lightbox */}
      {lightbox && vet?.avatar_url && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setLightbox(false)}>
          <button className="absolute top-4 right-4 text-white/70 hover:text-white">
            <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
          <Image src={vet.avatar_url} alt={vet.full_name} width={800} height={800}
            className="max-w-full max-h-[85vh] w-auto h-auto rounded-2xl object-contain shadow-2xl"
            onClick={e => e.stopPropagation()} />
        </div>
      )}
    </div>
  )
}
