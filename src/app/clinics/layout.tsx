import type { Metadata } from 'next'
import SearchShell from '@/components/SearchShell'

export const metadata: Metadata = {
  title: 'คลินิกและโรงพยาบาลสัตว์ทั่วประเทศ — FindTheVet',
  description: 'ค้นหาคลินิกและโรงพยาบาลสัตว์กว่า 800 แห่งทั่วประเทศ กรองดูที่มีบริการฝังเข็มและกายภาพบำบัดได้ แยกตามจังหวัด พร้อมเวลาเปิดและเบอร์โทร',
}

export default function ClinicsLayout({ children }: { children: React.ReactNode }) {
  return <SearchShell>{children}</SearchShell>
}
