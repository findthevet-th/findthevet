'use client'

import Link from 'next/link'
import Image from 'next/image'
import { Sparkles, Activity, Stethoscope, Building2 } from 'lucide-react'

export default function HomePage() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[70vh] text-center px-4">
      {/* Logo */}
      <div className="mb-6">
        <Image src="/FindTheVet.png" alt="FindTheVet" width={220} height={80} className="h-32 w-auto" priority />
      </div>

      <p className="text-gray-700 dark:text-gray-300 text-xl font-semibold mb-2">
        หาหมอฝังเข็ม และกายภาพบำบัดสัตว์
      </p>
      <p className="text-gray-400 text-sm mb-10 max-w-sm leading-relaxed">
        สัตวแพทย์ที่ผ่านการยืนยัน พร้อมจังหวัดและตารางออกตรวจ
      </p>

      <div className="flex flex-col sm:flex-row gap-4 w-full max-w-md">
        <Link href="/vets?s=acu"
          className="flex-1 flex flex-col items-center gap-3 bg-primary-600 hover:bg-primary-700 text-white rounded-2xl px-6 py-8 transition-colors shadow-md">
          <Sparkles className="w-8 h-8" />
          <div>
            <p className="font-bold text-lg">หมอฝังเข็ม</p>
            <p className="text-primary-200 text-xs mt-0.5">Acupuncture</p>
          </div>
        </Link>

        <Link href="/vets?s=rehab"
          className="flex-1 flex flex-col items-center gap-3 bg-primary-600 hover:bg-primary-700 text-white rounded-2xl px-6 py-8 transition-colors shadow-md">
          <Activity className="w-8 h-8" />
          <div>
            <p className="font-bold text-lg">หมอกายภาพบำบัด</p>
            <p className="text-primary-200 text-xs mt-0.5">Rehabilitation</p>
          </div>
        </Link>
      </div>

      <div className="flex gap-6 mt-6 text-sm">
        <Link href="/vets?s=all" className="flex items-center gap-1.5 text-gray-500 dark:text-gray-400 hover:text-primary-600">
          <Stethoscope className="w-4 h-4" /> หมอทั้งหมด
        </Link>
        <Link href="/clinics" className="flex items-center gap-1.5 text-gray-500 dark:text-gray-400 hover:text-primary-600">
          <Building2 className="w-4 h-4" /> คลินิก / รพ.สัตว์
        </Link>
      </div>
    </div>
  )
}
