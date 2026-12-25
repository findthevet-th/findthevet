import Link from 'next/link'
import { Home } from 'lucide-react'

/** แสดงแทนหน้าจอง/หน้าตั้งค่ารับงาน ระหว่างที่ปิดบริการตามบ้าน (ดู lib/features.ts) */
export default function HomeVisitClosed() {
  return (
    <div className="max-w-lg mx-auto card text-center py-12">
      <Home className="w-10 h-10 text-gray-300 mx-auto mb-3" />
      <h1 className="text-lg font-bold">ปิดรับนัดฝังเข็มตามบ้านชั่วคราว</h1>
      <p className="text-gray-500 text-sm mt-1">ยังค้นหาหมอฝังเข็มและดูตารางออกตรวจที่คลินิกได้ตามปกติ</p>
      <Link href="/vets?s=acu" className="btn-primary inline-block mt-5">ดูหมอฝังเข็มทั้งหมด</Link>
    </div>
  )
}
