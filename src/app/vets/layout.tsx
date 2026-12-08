import type { Metadata } from 'next'
import SearchShell from '@/components/SearchShell'

export const metadata: Metadata = {
  title: 'หาหมอฝังเข็มและกายภาพบำบัดสัตว์ — FindTheVet',
  description: 'รายชื่อสัตวแพทย์ฝังเข็มและกายภาพบำบัดสำหรับสุนัขและแมว ดูจังหวัดที่ออกตรวจ ตารางเวลา และช่องทางติดต่อหมอได้เลย ไม่ต้องสมัครสมาชิก',
}

export default function VetsLayout({ children }: { children: React.ReactNode }) {
  return <SearchShell>{children}</SearchShell>
}
