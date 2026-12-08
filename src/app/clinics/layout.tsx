import type { Metadata } from 'next'
import SearchShell from '@/components/SearchShell'

export const metadata: Metadata = {
  title: 'คลินิกฝังเข็มและกายภาพบำบัดสัตว์ — FindTheVet',
  description: 'ค้นหาคลินิกและโรงพยาบาลสัตว์ที่มีบริการฝังเข็มและกายภาพบำบัด แยกตามจังหวัด พร้อมเวลาเปิดและเบอร์โทร',
}

export default function ClinicsLayout({ children }: { children: React.ReactNode }) {
  return <SearchShell>{children}</SearchShell>
}
