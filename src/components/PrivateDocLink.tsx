'use client'

import { useState } from 'react'
import { ExternalLink, Loader2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { createClient } from '@/lib/supabase'
import { PRIVATE_BUCKET } from '@/lib/homeVisit'

// เอกสารเก่าก่อน 25 ธ.ค. 2026 เก็บเป็น URL เต็มใน bucket สาธารณะ จนกว่าแอดมินจะกดย้าย
const LEGACY_PREFIX = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/`

/** เปิดเอกสารใน bucket ส่วนตัวด้วยลิงก์ชั่วคราว 2 นาที */
export default function PrivateDocLink({ path, label }: { path: string; label: string }) {
  const supabase = createClient()
  const [loading, setLoading] = useState(false)

  const open = async () => {
    if (path.startsWith(LEGACY_PREFIX)) { window.open(path, '_blank', 'noopener'); return }
    // เปิดแท็บก่อน await — Safari บล็อก window.open ที่ไม่ได้เกิดจากการกดโดยตรง
    const tab = window.open('', '_blank')
    setLoading(true)
    const { data, error } = await supabase.storage.from(PRIVATE_BUCKET).createSignedUrl(path, 120)
    setLoading(false)
    if (error || !data?.signedUrl) { tab?.close(); toast.error('เปิดไฟล์ไม่สำเร็จ'); return }
    if (tab) { tab.opener = null; tab.location.href = data.signedUrl } else window.location.href = data.signedUrl
  }

  return (
    <button type="button" onClick={open} disabled={loading}
      className="inline-flex items-center gap-1.5 text-sm text-blue-500 hover:underline font-medium">
      {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ExternalLink className="w-4 h-4" />} {label}
    </button>
  )
}
