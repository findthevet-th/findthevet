'use client'

import LoadingScreen from '@/components/LoadingScreen'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { Stethoscope, MapPin, ExternalLink, ShieldCheck, Search, ChevronRight } from 'lucide-react'
import Link from 'next/link'
import Image from 'next/image'
import { useLang } from '@/contexts/LanguageContext'
import { toProvinceEn } from '@/lib/provinces'
import FocusChips from '@/components/FocusChips'
import { matchesFocus, readSearchParams, writeSearchParams, FOCUS_IDS, type FocusFilter } from '@/lib/focus'

interface Slot {
  day: number
  start_time: string
  end_time: string
}

interface VetSchedule {
  id: string
  place_name: string
  sub_district: string | null
  district: string | null
  province: string
  slots: Slot[]
}

interface VetInfo {
  user_id: string
  title: string | null
  full_name_en: string | null
  license_number: string | null
  additional_education: string[]
  is_available: boolean
  location_name: string | null
  full_name: string
  avatar_url: string | null
  specialty_ids: string[]
  schedules: VetSchedule[]
}

interface SpecialtyType { id: string; name_th: string; name_en: string }

const EDU_LABELS: Record<string, string> = {
  internship: 'Internship',
  certificate: 'Certificate',
  resident: 'Resident',
  postgrad: 'PostGrad',
  phd: 'Ph.D.',
  other: 'อื่นๆ',
}

const VERIFY_URL = 'http://209.15.98.88/index.php?option=com_content&view=article&id=183'

export default function VetsPage() {
  const supabase = createClient()
  const { t, lang } = useLang()
  const [vets, setVets] = useState<VetInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [searchText, setSearchText] = useState('')
  const [provinceFilter, setProvinceFilter] = useState('')
  const [focus, setFocus] = useState<FocusFilter>('focus')
  const [specialtyNames, setSpecialtyNames] = useState<Record<string, SpecialtyType>>({})

  useEffect(() => {
    const fromUrl = readSearchParams()
    setFocus(fromUrl.focus)
    setProvinceFilter(fromUrl.province)

    const load = async () => {
      // get_public_vets = ฟังก์ชันใน DB ที่ส่งเฉพาะข้อมูลสาธารณะ — คนที่ยังไม่ล็อกอินก็เรียกได้
      const [{ data: vetData }, { data: scheduleData }, { data: spData }] = await Promise.all([
        supabase.rpc('get_public_vets'),
        supabase.from('vet_schedules').select('*').order('created_at', { ascending: true }),
        supabase.from('specialty_types').select('id, name_th, name_en'),
      ])
      setSpecialtyNames(Object.fromEntries(((spData as SpecialtyType[]) || []).map(s => [s.id, s])))

      const schedulesByVet: Record<string, VetSchedule[]> = {}
      for (const s of (scheduleData || [])) {
        if (!schedulesByVet[s.vet_id]) schedulesByVet[s.vet_id] = []
        schedulesByVet[s.vet_id].push(s as VetSchedule)
      }

      const mapped = ((vetData as any[]) || []).map(v => ({
        ...v,
        full_name: v.full_name || '',
        specialty_ids: v.specialty_ids || [],
        schedules: schedulesByVet[v.user_id] || [],
      }))
      setVets(mapped)
      setLoading(false)
    }
    load()
  }, [])

  const changeFocus = (f: FocusFilter) => { setFocus(f); writeSearchParams(f, provinceFilter) }
  const changeProvince = (p: string) => { setProvinceFilter(p); writeSearchParams(focus, p) }

  const inFocus = vets.filter(v => matchesFocus(v.specialty_ids, focus))

  // จังหวัดในตัวเลือก = เฉพาะจังหวัดที่มีหมอในหมวดที่เลือกอยู่ (กันเลือกแล้วว่าง)
  const allProvinces = Array.from(new Set(
    inFocus.flatMap(v => v.schedules.map(s => s.province)).concat(provinceFilter ? [provinceFilter] : [])
  )).sort()

  const filtered = inFocus.filter(v => {
    const search = searchText.toLowerCase().trim()
    const matchSearch = !search ||
      v.full_name.toLowerCase().includes(search) ||
      v.location_name?.toLowerCase().includes(search) ||
      v.schedules.some(s =>
        s.province.toLowerCase().includes(search) ||
        s.district?.toLowerCase().includes(search) ||
        s.sub_district?.toLowerCase().includes(search) ||
        s.place_name.toLowerCase().includes(search)
      )
    const matchProvince = !provinceFilter ||
      v.schedules.some(s => s.province === provinceFilter)
    return matchSearch && matchProvince
  })

  if (loading) return <LoadingScreen />

  return (
    <div className="max-w-2xl mx-auto">
      <div className="mb-4">
        <h1 className="text-2xl font-bold">{t.vets.title}</h1>
        <p className="text-gray-500 text-sm mt-0.5">{t.vets.subtitle}</p>
      </div>

      <div className="card bg-blue-50 border border-blue-100 mb-4 flex gap-3">
        <ShieldCheck className="w-5 h-5 text-blue-500 shrink-0 mt-0.5" />
        <div className="text-sm text-blue-700">
          <p className="font-semibold mb-1">{t.vets.verifyTitle}</p>
          <p className="text-blue-600 mb-2">{t.vets.verifyDesc}</p>
          <a href={VERIFY_URL} target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium underline hover:text-blue-900">
            {t.vets.verifyLink} <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      <p className="text-sm text-gray-500 mb-3">
        {lang === 'en' ? 'Not sure where to start? ' : 'ไม่แน่ใจว่าต้องหาหมอแบบไหน? '}
        <Link href="/conditions" className="text-primary-600 hover:underline">
          {lang === 'en' ? 'Browse by condition' : 'ดูตามอาการของน้อง'}
        </Link>
      </p>

      <div className="space-y-2 mb-4">
        <FocusChips value={focus} onChange={changeFocus} lang={lang} />
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input type="text" value={searchText} onChange={e => setSearchText(e.target.value)}
            className="input pl-9" placeholder={t.vets.searchPlaceholder} />
        </div>
        {allProvinces.length > 0 && (
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-gray-400 shrink-0" />
            <select value={provinceFilter} onChange={e => changeProvince(e.target.value)} className="input flex-1">
              <option value="">{t.vets.allProvinces}</option>
              {allProvinces.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="card text-center text-gray-400 py-12">
          <Stethoscope className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p>{searchText || provinceFilter || focus !== 'all' ? t.vets.noResult : t.vets.empty}</p>
          {(searchText || provinceFilter) && (
            <button onClick={() => { setSearchText(''); changeProvince('') }}
              className="text-primary-500 text-sm mt-2 hover:underline">
              {t.vets.clearSearch}
            </button>
          )}
          {focus !== 'all' && (
            <button onClick={() => changeFocus('all')}
              className="block mx-auto text-primary-500 text-sm mt-2 hover:underline">
              {lang === 'en' ? 'Show all vets' : 'ดูหมอทั้งหมด'}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(vet => (
            <Link key={vet.user_id} href={`/vets/${vet.user_id}`}
              className="card block hover:shadow-md transition-shadow">
              <div className="flex gap-4 items-center">
                <div className="shrink-0">
                  {vet.avatar_url ? (
                    <Image src={vet.avatar_url} alt={vet.full_name} width={56} height={56}
                      className="w-14 h-14 rounded-full object-cover border-2 border-gray-100" />
                  ) : (
                    <div className="w-14 h-14 rounded-full bg-primary-100 flex items-center justify-center text-primary-600 text-xl font-bold">
                      {vet.full_name[0] || 'H'}
                    </div>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold truncate">
                      {lang === 'en' && vet.full_name_en
                        ? `${vet.full_name_en}, DVM`
                        : vet.title ? `${vet.title}${vet.full_name}` : vet.full_name}
                    </h3>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {/* สถานะรับงาน — ซ่อนไว้ก่อน (ฟีเจอร์ยังไม่เปิด) */}
                      <ChevronRight className="w-4 h-4 text-gray-300" />
                    </div>
                  </div>
                  {vet.license_number && (
                    <div className="flex items-center gap-1 mt-0.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-green-500 shrink-0" />
                      <span className="text-xs text-gray-500">{t.vets.license}: {vet.license_number}</span>
                    </div>
                  )}
                  {vet.schedules.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {Array.from(new Set(vet.schedules.map(s => s.province))).map(p => (
                        <span key={p} className="text-xs bg-primary-50 text-primary-600 px-2 py-0.5 rounded-full">
                          {lang === 'en' ? toProvinceEn(p) : p}
                        </span>
                      ))}
                    </div>
                  )}
                  {vet.specialty_ids.length > 0 && (() => {
                    // ป้ายฝังเข็ม/กายภาพแสดงเสมอ สาขาอื่นแสดงแค่ 2 อันแล้วสรุปเป็น +N (บางคนติ๊กไว้เป็นสิบ)
                    const named = vet.specialty_ids.filter(id => specialtyNames[id])
                    const focusOnes = named.filter(id => FOCUS_IDS.includes(id)).sort((a, b) => FOCUS_IDS.indexOf(a) - FOCUS_IDS.indexOf(b))
                    const others = named.filter(id => !FOCUS_IDS.includes(id))
                    const shown = [...focusOnes, ...others.slice(0, 2)]
                    const more = others.length - Math.min(others.length, 2)
                    return (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {shown.map(id => (
                          <span key={id} className={`text-xs px-2 py-0.5 rounded-full border ${
                            FOCUS_IDS.includes(id)
                              ? 'bg-green-50 text-green-700 border-green-200'
                              : 'bg-gray-50 text-gray-500 border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700'
                          }`}>
                            {lang === 'en' ? specialtyNames[id].name_en : specialtyNames[id].name_th}
                          </span>
                        ))}
                      {more > 0 && <span className="text-xs text-gray-400 px-1 py-0.5">+{more}</span>}
                    </div>
                    )
                  })()}
                  {vet.additional_education?.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {vet.additional_education.map(k => (
                        <span key={k} className="text-xs bg-blue-50 text-blue-600 border border-blue-100 px-2 py-0.5 rounded-full">
                          {EDU_LABELS[k] || k}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
