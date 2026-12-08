import Link from 'next/link'
import Image from 'next/image'
import { ShieldCheck, ChevronRight } from 'lucide-react'
import type { PublicVetCard } from '@/lib/publicVets'

// รายชื่อหมอแบบเรนเดอร์ฝั่งเซิร์ฟเวอร์ (ไม่มี JS) — ใช้ในหน้าอาการ
export default function VetCardList({ vets }: { vets: PublicVetCard[] }) {
  return (
    <div className="space-y-3">
      {vets.map(v => (
        <Link key={v.user_id} href={`/vets/${v.user_id}`} className="card block hover:shadow-md transition-shadow">
          <div className="flex gap-4 items-center">
            {v.avatar_url ? (
              <Image src={v.avatar_url} alt={v.name} width={56} height={56}
                className="w-14 h-14 rounded-full object-cover border-2 border-gray-100 shrink-0" />
            ) : (
              <div className="w-14 h-14 rounded-full bg-primary-100 flex items-center justify-center text-primary-600 text-xl font-bold shrink-0">
                {v.name.replace(/^(น\.สพ\.|สพ\.ญ\.)/, '')[0] || 'H'}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold truncate">{v.name}</h3>
                <ChevronRight className="w-4 h-4 text-gray-300 shrink-0" />
              </div>
              {v.license_number && (
                <div className="flex items-center gap-1 mt-0.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-green-500 shrink-0" />
                  <span className="text-xs text-gray-500">ใบอนุญาต: {v.license_number}</span>
                </div>
              )}
              <div className="flex flex-wrap gap-1 mt-1.5">
                {v.acu && <span className="text-xs px-2 py-0.5 rounded-full border bg-green-50 text-green-700 border-green-200">ฝังเข็ม</span>}
                {v.rehab && <span className="text-xs px-2 py-0.5 rounded-full border bg-green-50 text-green-700 border-green-200">กายภาพบำบัด</span>}
                {v.provinces.map(p => (
                  <span key={p} className="text-xs bg-primary-50 text-primary-600 px-2 py-0.5 rounded-full">{p}</span>
                ))}
              </div>
            </div>
          </div>
        </Link>
      ))}
    </div>
  )
}
