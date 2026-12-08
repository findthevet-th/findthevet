import Link from 'next/link'
import Image from 'next/image'

// แถบบนสำหรับคนที่ยังไม่ล็อกอิน (หน้าค้นหาหมอ / คลินิก เปิดให้ดูได้โดยไม่ต้องสมัคร)
export default function PublicNavbar() {
  return (
    <nav className="bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 sticky top-0 z-40">
      <div className="max-w-5xl mx-auto px-4 h-14 flex items-center gap-3">
        <Link href="/" className="flex-1">
          <Image src="/FindTheVet.png" alt="FindTheVet" width={160} height={40} className="h-8 w-auto hidden sm:block" priority />
          <Image src="/logo-icon.png" alt="FindTheVet" width={32} height={32} className="h-8 w-8 block sm:hidden rounded-lg" priority />
        </Link>
        <Link href="/vets" className="text-sm text-gray-600 dark:text-gray-300 hover:text-primary-600 hidden sm:block">หาหมอ</Link>
        <Link href="/clinics" className="text-sm text-gray-600 dark:text-gray-300 hover:text-primary-600 hidden sm:block">คลินิก</Link>
        <Link href="/auth/login"
          className="text-sm font-medium text-primary-700 dark:text-primary-300 border border-primary-200 dark:border-primary-700 rounded-lg px-3 py-1.5 hover:bg-primary-50 dark:hover:bg-gray-800">
          เข้าสู่ระบบ
        </Link>
      </div>
    </nav>
  )
}
