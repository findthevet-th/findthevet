'use client'

import { useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { Loader2, LocateFixed, MapPin, Search } from 'lucide-react'
import toast from 'react-hot-toast'
import { geocodeAddress } from '@/lib/distance'

const MapPicker = dynamic(() => import('@/components/MapPicker'), { ssr: false })

const THAILAND = { lat: 13.7563, lng: 100.5018 }

export interface LatLng { lat: number; lng: number }

interface Props {
  id: string
  label: string
  placeholder: string
  address: string
  onAddress: (v: string) => void
  pos: LatLng | null
  onPos: (p: LatLng | null) => void
  pinnedHint: string
}

/** ช่องที่อยู่ + หมุดบนแผนที่ — ถ้าค้นหาจากที่อยู่ไม่เจอ ปักหมุดเองหรือใช้ตำแหน่งปัจจุบันได้ */
export default function LocationField({ id, label, placeholder, address, onAddress, pos, onPos, pinnedHint }: Props) {
  const [busy, setBusy] = useState<'search' | 'gps' | null>(null)
  const [manual, setManual] = useState(false)
  const fromSearch = useRef(false)

  const search = async () => {
    if (!address.trim()) { toast.error('กรุณาพิมพ์ที่อยู่ก่อน'); return }
    setBusy('search')
    const r = await geocodeAddress(address)
    if (r) { fromSearch.current = true; onPos(r) }
    else { setManual(true); toast.error('หาพิกัดจากที่อยู่ไม่พบ แตะแผนที่เพื่อปักหมุดเองได้เลย') }
    setBusy(null)
  }

  const useCurrent = () => {
    if (!navigator.geolocation) { setManual(true); toast.error('เครื่องนี้ใช้ตำแหน่งปัจจุบันไม่ได้ แตะแผนที่เพื่อปักหมุดเอง'); return }
    setBusy('gps')
    navigator.geolocation.getCurrentPosition(
      g => { fromSearch.current = false; onPos({ lat: g.coords.latitude, lng: g.coords.longitude }); setBusy(null) },
      () => { setManual(true); toast.error('อ่านตำแหน่งไม่ได้ แตะแผนที่เพื่อปักหมุดเอง'); setBusy(null) },
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  const shown = pos ?? (manual ? THAILAND : null)

  return (
    <div>
      <label className="label flex items-center gap-1" htmlFor={id}><MapPin className="w-4 h-4" /> {label}</label>
      <div className="flex gap-2">
        <input id={id} type="text" value={address} placeholder={placeholder} className="input flex-1" required
          onChange={e => {
            onAddress(e.target.value)
            // หมุดที่ได้จากการค้นหาผูกกับที่อยู่เดิม ส่วนหมุดที่ปักเองไม่ต้องล้าง
            if (fromSearch.current) { fromSearch.current = false; onPos(null) }
          }} />
        <button type="button" onClick={search} disabled={!!busy} className="btn-secondary flex items-center gap-1 shrink-0">
          {busy === 'search' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />} ค้นหา
        </button>
      </div>
      <div className="flex gap-4 mt-2 text-xs">
        <button type="button" onClick={useCurrent} disabled={!!busy} className="flex items-center gap-1 text-primary-600 hover:underline">
          {busy === 'gps' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LocateFixed className="w-3.5 h-3.5" />} ใช้ตำแหน่งปัจจุบัน
        </button>
        {!shown && <button type="button" onClick={() => setManual(true)} className="flex items-center gap-1 text-primary-600 hover:underline"><MapPin className="w-3.5 h-3.5" /> ปักหมุดเอง</button>}
      </div>
      {shown && (
        <>
          <p className={`text-xs my-2 ${pos ? 'text-primary-600' : 'text-amber-600'}`}>{pos ? pinnedHint : 'ยังไม่ได้ปักหมุด ซูมแล้วแตะแผนที่ตรงตำแหน่งจริง'}</p>
          <div className="rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 relative z-0">
            <MapPicker lat={shown.lat} lng={shown.lng} zoom={pos ? 15 : 6}
              onMove={(lat, lng) => { fromSearch.current = false; onPos({ lat, lng }) }} />
          </div>
        </>
      )}
    </div>
  )
}
