'use client'

import { useEffect, useState } from 'react'
import { Award, Check, Landmark, X } from 'lucide-react'
import toast from 'react-hot-toast'
import PrivateDocLink from '@/components/PrivateDocLink'
import { createClient } from '@/lib/supabase'
import { notifyUser } from '@/lib/telegram'
import { escapeHtml, type HomeVisitSettings } from '@/lib/homeVisit'

type Row = HomeVisitSettings & { profiles: { full_name: string } | null }
interface Doc { key: string; kind: 'bank' | 'cert'; row: Row; path: string }

/** บัญชีธนาคาร + ใบ certificate ของหมอที่ขอรับงานตามบ้าน — รออนุมัติ */
export default function HomeVisitDocReviewList() {
  const supabase = createClient()
  const [docs, setDocs] = useState<Doc[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)

  const load = async () => {
    const { data, error } = await supabase
      .from('vet_home_visit')
      .select('*, profiles!vet_id(full_name)')
      .or('bank_status.eq.pending,cert_status.eq.pending')
      .order('updated_at')
    setFailed(!!error)
    const out: Doc[] = []
    for (const row of (data as unknown as Row[]) || []) {
      if (row.bank_status === 'pending' && row.bank_doc_path) out.push({ key: row.bank_doc_path, kind: 'bank', row, path: row.bank_doc_path })
      if (row.cert_status === 'pending' && row.cert_doc_path) out.push({ key: row.cert_doc_path, kind: 'cert', row, path: row.cert_doc_path })
    }
    setDocs(out)
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  const decide = async (doc: Doc, approve: boolean) => {
    const reason = (reasons[doc.key] || '').trim()
    if (!approve && !reason) { toast.error('กรุณาระบุเหตุผลที่ไม่ผ่าน'); return }
    setBusy(doc.key)
    const { error } = await supabase.rpc('admin_decide_home_visit_doc', {
      p_vet_id: doc.row.vet_id, p_kind: doc.kind, p_doc_path: doc.path, p_approve: approve, p_reason: reason || null,
    })
    if (error) toast.error(error.message)
    else {
      const label = doc.kind === 'bank' ? 'บัญชีธนาคาร' : 'ใบ certificate ฝังเข็ม'
      notifyUser(doc.row.vet_id, approve
        ? `✅ <b>FindTheVet — อนุมัติ${label}แล้ว</b>\n\nเมื่อเอกสารผ่านครบ เปิดรับงานได้ที่หน้า "รับฝังเข็มตามบ้าน"`
        : `❌ <b>FindTheVet — ${label}ไม่ผ่าน</b>\n\nเหตุผล: ${escapeHtml(reason)}\nแก้ไขแล้วส่งใหม่ได้เลย`)
      toast.success(approve ? 'อนุมัติแล้ว' : 'ส่งกลับให้หมอแก้แล้ว')
    }
    await load()
    setBusy(null)
  }

  if (loading) return null

  return (
    <div>
      <h2 className="font-bold text-lg mb-3">เอกสารรับงานฝังเข็มตามบ้าน ({docs.length})</h2>
      {failed ? <div className="card text-center py-6 text-red-500">โหลดรายการไม่สำเร็จ</div>
        : docs.length === 0 ? <div className="card text-center py-6 text-gray-400">ไม่มีเอกสารรอตรวจสอบ</div>
        : (
          <div className="space-y-3">
            {docs.map(doc => (
              <div key={doc.key} className="card border-l-4 border-l-amber-400 space-y-3">
                <div className="flex items-start gap-3">
                  {doc.kind === 'bank' ? <Landmark className="w-5 h-5 text-primary-500 shrink-0 mt-0.5" /> : <Award className="w-5 h-5 text-primary-500 shrink-0 mt-0.5" />}
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold">{doc.row.profiles?.full_name || '-'}</p>
                    <p className="text-xs text-gray-400">{doc.kind === 'bank' ? 'บัญชีธนาคาร' : 'ใบ certificate ฝังเข็ม'}</p>
                    {doc.kind === 'bank' && (
                      <div className="text-sm mt-2">
                        <p>{doc.row.bank_name} · <span className="font-semibold">{doc.row.bank_account_no}</span></p>
                        <p>ชื่อบัญชี: <span className="font-semibold">{doc.row.bank_account_name}</span></p>
                        <p className="text-xs text-gray-400 mt-1">เทียบเลขบัญชีและชื่อกับรูปสมุดบัญชีก่อนอนุมัติ</p>
                      </div>
                    )}
                  </div>
                  <PrivateDocLink path={doc.path} label="เปิดดู" />
                </div>
                <input value={reasons[doc.key] || ''} onChange={e => setReasons(prev => ({ ...prev, [doc.key]: e.target.value }))}
                  className="input" placeholder="เหตุผล (บังคับเมื่อไม่ผ่าน)" aria-label="เหตุผลที่ไม่ผ่าน" />
                <div className="flex gap-2">
                  <button onClick={() => decide(doc, true)} disabled={busy === doc.key}
                    className="flex-1 flex items-center justify-center gap-2 py-2 rounded-xl bg-green-600 hover:bg-green-700 text-white font-medium text-sm disabled:opacity-50">
                    <Check className="w-4 h-4" /> อนุมัติ
                  </button>
                  <button onClick={() => decide(doc, false)} disabled={busy === doc.key}
                    className="flex-1 flex items-center justify-center gap-2 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-medium text-sm disabled:opacity-50">
                    <X className="w-4 h-4" /> ไม่ผ่าน
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
    </div>
  )
}
