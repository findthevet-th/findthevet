'use client'

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import toast from 'react-hot-toast'
import { ArrowLeft, Check, Loader2, PawPrint, Plus, Stethoscope } from 'lucide-react'
import LoadingScreen from '@/components/LoadingScreen'
import LocationField from '@/components/LocationField'
import { createClient } from '@/lib/supabase'
import { notifyUser } from '@/lib/telegram'
import { baht, escapeHtml, formatVisitDate, minVisitDatetime, type HomeVisitVet } from '@/lib/homeVisit'

const SPECIES = ['สุนัข', 'แมว', 'กระต่าย', 'นก', 'อื่นๆ']

interface Pet { id: string; name: string; species: string; birthdate: string | null; photo_url: string | null }

function ageText(birthdate: string | null): string {
  if (!birthdate) return ''
  const b = new Date(birthdate), n = new Date()
  let m = (n.getFullYear() - b.getFullYear()) * 12 + n.getMonth() - b.getMonth()
  if (n.getDate() < b.getDate()) m--
  if (m < 12) return `${Math.max(m, 0)} เดือน`
  return m % 12 ? `${Math.floor(m / 12)} ปี ${m % 12} เดือน` : `${m / 12} ปี`
}

export default function NewRequestPage() {
  return <Suspense fallback={<LoadingScreen />}><NewRequestForm /></Suspense>
}

function NewRequestForm() {
  const router = useRouter()
  const params = useSearchParams()
  const supabase = createClient()

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [userId, setUserId] = useState('')

  const [pets, setPets] = useState<Pet[]>([])
  const [petId, setPetId] = useState('new')
  const [petName, setPetName] = useState('')
  const [petType, setPetType] = useState('สุนัข')
  const [petAge, setPetAge] = useState('')

  const [symptoms, setSymptoms] = useState('')
  const [hadBefore, setHadBefore] = useState(false)
  const [sessionNumber, setSessionNumber] = useState('2')
  const [datetime, setDatetime] = useState('')

  const [address, setAddress] = useState('')
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null)

  const [vets, setVets] = useState<HomeVisitVet[]>([])
  const [vetId, setVetId] = useState(params.get('vet') || '')
  const [quoting, setQuoting] = useState(false)

  useEffect(() => {
    const init = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push('/auth/login'); return }
      setUserId(user.id)
      const [{ data: p }, { data: v }] = await Promise.all([
        supabase.from('pets').select('id, name, species, birthdate, photo_url').eq('owner_id', user.id).order('name'),
        supabase.rpc('get_home_visit_vets'),
      ])
      const list = (p as Pet[]) || []
      setPets(list)
      if (list.length) setPetId(list[0].id)
      setVets(((v as HomeVisitVet[]) || []).filter(x => x.vet_id !== user.id))
      setLoading(false)
    }
    init()
  }, [])

  // ได้พิกัดบ้านแล้ว → ให้ DB คำนวณระยะทางและค่าเดินทางของหมอแต่ละคน
  const quote = async () => {
    if (!pos) return
    setQuoting(true)
    const { data, error } = await supabase.rpc('get_home_visit_vets', { p_lat: pos.lat, p_lng: pos.lng })
    if (error) toast.error('คำนวณราคาไม่สำเร็จ กรุณาลองใหม่')
    else setVets(((data as HomeVisitVet[]) || []).filter(x => x.vet_id !== userId))
    setQuoting(false)
  }
  useEffect(() => { quote() }, [pos?.lat, pos?.lng])

  const selectedVet = vets.find(v => v.vet_id === vetId)
  const total = pos && selectedVet && selectedVet.travel_fee != null ? Number(selectedVet.fee) + Number(selectedVet.travel_fee) : null

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!pos) { toast.error('กรุณาปักหมุดที่อยู่บนแผนที่ก่อน'); return }
    if (!selectedVet || total == null) { toast.error('กรุณาเลือกหมอ'); return }
    setSaving(true)

    let pet = pets.find(p => p.id === petId) ?? null
    if (!pet) {
      const { data, error } = await supabase.from('pets')
        .insert({ owner_id: userId, name: petName.trim(), species: petType })
        .select('id, name, species, birthdate, photo_url').single()
      if (error || !data) { toast.error('เพิ่มสัตว์เลี้ยงไม่สำเร็จ'); setSaving(false); return }
      pet = data as Pet
      // เก็บไว้ในรายการ ถ้าส่งคำขอไม่ผ่านแล้วกดใหม่จะไม่สร้างสัตว์ซ้ำ
      setPets(prev => [...prev, pet!])
      setPetId(pet.id)
    }

    const { error } = await supabase.rpc('create_home_visit_request', {
      p_vet_id: selectedVet.vet_id, p_pet_id: pet.id, p_pet_name: pet.name, p_pet_type: pet.species,
      p_pet_age: petAge.trim() || ageText(pet.birthdate), p_pet_photo_url: pet.photo_url,
      p_symptoms: symptoms, p_had_before: hadBefore, p_session_number: hadBefore ? Number(sessionNumber) || 2 : 1,
      p_datetime: new Date(datetime).toISOString(), p_lat: pos.lat, p_lng: pos.lng, p_address: address,
      p_expected_total: total,
    })
    if (error) { toast.error(error.message); await quote(); setSaving(false); return }

    notifyUser(selectedVet.vet_id, `🐾 <b>FindTheVet — คำขอนัดฝังเข็มใหม่</b>\n\n<b>${escapeHtml(pet.name)}</b> (${escapeHtml(pet.species)})\n${formatVisitDate(new Date(datetime).toISOString())}\n${escapeHtml(address)}\n\nเข้าเว็บเพื่อรับหรือไม่รับงาน`)
    toast.success('ส่งคำขอแล้ว รอหมอตอบรับ')
    router.push('/owner/dashboard')
  }

  if (loading) return <LoadingScreen />

  const optionCls = (on: boolean) => `rounded-xl border-2 text-left transition-colors ${on ? 'border-primary-500 bg-primary-50 dark:bg-gray-800' : 'border-gray-200 dark:border-gray-700 hover:border-gray-300'}`

  return (
    <div className="max-w-lg mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <Link href="/owner/dashboard" className="text-gray-400 hover:text-gray-600" aria-label="กลับ"><ArrowLeft className="w-5 h-5" /></Link>
        <div>
          <h1 className="text-2xl font-bold">นัดฝังเข็มที่บ้าน</h1>
          <p className="text-gray-500 text-sm">เห็นราคารวมก่อนส่งคำขอ</p>
        </div>
      </div>

      {vets.length === 0 && !quoting ? (
        <div className="card text-center py-12">
          <Stethoscope className="w-10 h-10 text-gray-300 mx-auto mb-3" />
          <p className="font-medium">ยังไม่มีหมอเปิดรับงานตามบ้านตอนนี้</p>
          <Link href="/vets?s=acu" className="btn-primary inline-block mt-5">ดูหมอฝังเข็มทั้งหมด</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div className="card space-y-3">
            <h2 className="font-semibold flex items-center gap-2"><PawPrint className="w-4 h-4 text-primary-600" /> สัตว์เลี้ยง</h2>
            {pets.length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                {pets.map(p => (
                  <button key={p.id} type="button" onClick={() => setPetId(p.id)} className={`p-3 text-sm ${optionCls(petId === p.id)}`}>
                    <span className="block font-medium">{p.name}</span>
                    <span className="block text-gray-400 text-xs">{[p.species, ageText(p.birthdate)].filter(Boolean).join(' · ')}</span>
                  </button>
                ))}
                <button type="button" onClick={() => setPetId('new')} className={`p-3 text-sm flex items-center justify-center gap-1 ${optionCls(petId === 'new')}`}><Plus className="w-4 h-4" /> เพิ่มใหม่</button>
              </div>
            )}
            {petId === 'new' && (
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2"><label className="label" htmlFor="r-name">ชื่อสัตว์เลี้ยง *</label>
                  <input id="r-name" value={petName} onChange={e => setPetName(e.target.value)} className="input" required /></div>
                <div><label className="label" htmlFor="r-type">ประเภท *</label>
                  <select id="r-type" value={petType} onChange={e => setPetType(e.target.value)} className="input">{SPECIES.map(s => <option key={s}>{s}</option>)}</select></div>
                <div><label className="label" htmlFor="r-age">อายุ *</label>
                  <input id="r-age" value={petAge} onChange={e => setPetAge(e.target.value)} className="input" placeholder="เช่น 3 ปี" required /></div>
              </div>
            )}
          </div>

          <div className="card space-y-4">
            <div>
              <label className="label" htmlFor="r-sym">อาการ / เหตุผลที่ต้องการฝังเข็ม *</label>
              <textarea id="r-sym" value={symptoms} onChange={e => setSymptoms(e.target.value)} className="input resize-none" rows={3} placeholder="เช่น ขาหลังอ่อนแรง เดินลำบาก" required />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={hadBefore} onChange={e => setHadBefore(e.target.checked)} className="w-4 h-4" /> เคยฝังเข็มมาก่อน
            </label>
            {hadBefore && (
              <div><label className="label" htmlFor="r-no">ครั้งนี้เป็นครั้งที่</label>
                <input id="r-no" type="number" min={2} value={sessionNumber} onChange={e => setSessionNumber(e.target.value)} className="input" required /></div>
            )}
          </div>

          <div className="card space-y-4">
            <div>
              <label className="label" htmlFor="r-dt">วันและเวลาที่ต้องการ *</label>
              <input id="r-dt" type="datetime-local" value={datetime} min={minVisitDatetime()} onChange={e => setDatetime(e.target.value)} className="input" required />
              <p className="text-xs text-gray-400 mt-1">หมอเสนอเวลาอื่นในแชทได้ หากไม่ตรงกัน</p>
            </div>
            <LocationField id="r-addr" label="ที่อยู่ที่ให้หมอไป *" placeholder="บ้านเลขที่ ถนน เขต จังหวัด"
              address={address} onAddress={setAddress} pos={pos} onPos={setPos}
              pinnedHint="ลากหมุดให้ตรงกับบ้าน ค่าเดินทางคิดจากหมุดนี้" />
          </div>

          <div className="card space-y-3">
            <h2 className="font-semibold flex items-center gap-2"><Stethoscope className="w-4 h-4 text-primary-600" /> เลือกหมอ {quoting && <Loader2 className="w-4 h-4 animate-spin text-gray-400" />}</h2>
            {vetId && !selectedVet && !quoting && <p className="text-sm text-amber-700 bg-amber-50 rounded-xl p-3">หมอที่เลือกไว้ปิดรับงานอยู่ กรุณาเลือกหมอท่านอื่น</p>}
            <div className="space-y-2" role="radiogroup" aria-label="เลือกหมอ">
              {vets.map(v => (
                <button key={v.vet_id} type="button" role="radio" aria-checked={vetId === v.vet_id} onClick={() => setVetId(v.vet_id)}
                  className={`w-full p-3 flex items-center gap-3 ${optionCls(vetId === v.vet_id)}`}>
                  <span className="flex-1 min-w-0">
                    <span className="block font-medium text-sm">{v.title || ''}{v.full_name}</span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                      ฝังเข็ม {baht(v.fee)} · เดินทาง {v.travel_fee != null ? baht(v.travel_fee) : 'ตามระยะทาง'}{v.distance_km != null && ` · ${v.distance_km} กม.`}
                    </span>
                  </span>
                  {pos && v.travel_fee != null && <span className="text-sm font-semibold text-primary-700 dark:text-primary-400 shrink-0">{baht(Number(v.fee) + Number(v.travel_fee))}</span>}
                  {vetId === v.vet_id && <Check className="w-4 h-4 text-primary-600 shrink-0" />}
                </button>
              ))}
            </div>
          </div>

          {total != null && (
            <div className="card text-sm space-y-1">
              <div className="flex justify-between font-semibold text-base"><span>รวม</span><span>{baht(total)}</span></div>
              <p className="text-gray-500">เมื่อหมอรับงาน คุณโอนมัดจำ {baht(Math.round(total / 2))} เข้าบัญชีหมอโดยตรง ส่วนที่เหลือชำระวันรักษา</p>
            </div>
          )}

          <p className="text-xs text-gray-400">หมอที่คุณเลือกจะเห็นอาการและที่อยู่นี้ และเห็นเบอร์โทรของคุณหลังยืนยันมัดจำ</p>
          <button type="submit" disabled={saving || quoting} className="btn-primary w-full py-3 text-base">{saving ? 'กำลังส่ง...' : 'ส่งคำขอนัด'}</button>
        </form>
      )}
    </div>
  )
}
