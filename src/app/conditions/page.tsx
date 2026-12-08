import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { CONDITIONS } from '@/lib/conditions'
import { SITE_URL } from '@/lib/focus'

export const metadata: Metadata = {
  title: 'อาการที่ฝังเข็มและกายภาพบำบัดช่วยได้ ในสุนัขและแมว — FindTheVet',
  description: 'หมอนรองกระดูกทับเส้น ขาหลังอ่อนแรง ข้อเสื่อมในสัตว์สูงวัย และฟื้นฟูหลังผ่าตัด — อาการที่ต้องรีบพบหมอ วิธีที่ฝังเข็มและกายภาพช่วย และรายชื่อหมอแยกตามจังหวัด',
  alternates: { canonical: `${SITE_URL}/conditions` },
}

export default function ConditionsIndex() {
  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold">อาการที่ฝังเข็มและกายภาพบำบัดช่วยได้</h1>
      <p className="text-sm text-gray-500">เลือกอาการของน้อง เพื่อดูว่าควรสังเกตอะไร เมื่อไหร่ต้องรีบพบหมอ และหมอฝังเข็ม / กายภาพที่อยู่ใกล้คุณ</p>
      <div className="space-y-3">
        {CONDITIONS.map(c => (
          <Link key={c.slug} href={`/conditions/${c.slug}`} className="card block hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold">{c.short}</h2>
                <p className="text-xs text-gray-500 mt-1 line-clamp-2">{c.intro}</p>
              </div>
              <ArrowRight className="w-4 h-4 text-gray-300 shrink-0" />
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
