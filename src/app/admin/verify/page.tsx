'use client'

import LoadingScreen from '@/components/LoadingScreen'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { CheckCircle, XCircle, FileText, ChevronDown, ChevronUp, Eye, ShieldX } from 'lucide-react'
import Link from 'next/link'
import { AdminDashboardSkeleton } from '@/components/AdminSkeleton'
import HomeVisitDocReviewList from '@/components/admin/HomeVisitDocReviewList'
import PetOwnershipRequestList from '@/components/admin/PetOwnershipRequestList'
import ClinicEditReviewList from '@/components/admin/ClinicEditReviewList'
import ClinicOwnershipRequestList from '@/components/admin/ClinicOwnershipRequestList'
import AccountDeletionRequestList from '@/components/admin/AccountDeletionRequestList'
import { fetchEmails } from '@/lib/adminEmails'

interface PendingClinic {
  id: string
  name: string
  type: string
  province: string
  status: string
  license_doc_url: string | null
  owner_name?: string
  owner_email?: string
}

interface PendingVet {
  user_id: string
  full_name: string
  license_number: string | null
  license_doc_url: string | null
  status: string
  avatar_url: string | null
}

export default function AdminVerifyPage() {
  const supabase = createClient()
  const [clinics, setClinics] = useState<PendingClinic[]>([])
  const [vets, setVets] = useState<PendingVet[]>([])
  const [loading, setLoading] = useState(true)
  const [expandedClinic, setExpandedClinic] = useState<string | null>(null)
  const [expandedVet, setExpandedVet] = useState<string | null>(null)
  const [clinicReject, setClinicReject] = useState<Record<string, string>>({})
  const [vetReject, setVetReject] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => { load() }, [])

  const load = async () => {
    setLoading(true)

    const [{ data: clinicData }, { data: vetData }] = await Promise.all([
      supabase.from('clinics').select('id, name, type, province, status, license_doc_url, owner_vet_id')
        .in('status', ['pending', 'reviewing']),
      supabase.from('vet_profiles').select('user_id, license_number, license_doc_url, status')
        .in('status', ['pending', 'reviewing']),
    ])

    const clinicOwnerIds = Array.from(new Set((clinicData || []).map((c: any) => c.owner_vet_id).filter(Boolean)))
    let ownerMap: Record<string, { full_name: string; email: string }> = {}
    if (clinicOwnerIds.length > 0) {
      const [{ data: owners }, emails] = await Promise.all([
        supabase.from('profiles').select('id, full_name').in('id', clinicOwnerIds as string[]),
        fetchEmails(supabase, clinicOwnerIds as string[]),
      ])
      ;(owners || []).forEach((o: any) => { ownerMap[o.id] = { ...o, email: emails.get(o.id) ?? '' } })
    }

    const vetIds = (vetData || []).map((v: any) => v.user_id)
    let vetProfileMap: Record<string, { full_name: string; avatar_url: string | null }> = {}
    if (vetIds.length > 0) {
      const { data: profiles } = await supabase.from('profiles').select('id, full_name, avatar_url').in('id', vetIds)
      ;(profiles || []).forEach((p: any) => { vetProfileMap[p.id] = p })
    }

    setClinics((clinicData || []).map((c: any) => ({
      ...c,
      owner_name: ownerMap[c.owner_vet_id]?.full_name,
      owner_email: ownerMap[c.owner_vet_id]?.email,
    })))
    setVets((vetData || []).map((v: any) => ({
      ...v,
      full_name: vetProfileMap[v.user_id]?.full_name || '',
      avatar_url: vetProfileMap[v.user_id]?.avatar_url || null,
    })))
    setLoading(false)
  }

  const adminUpdate = async (table: string, id: string, status: string, rejectReason?: string) => {
    const res = await fetch('/api/admin/update-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ table, id, status, rejectReason }),
    })
    return res.ok
  }

  const handleClinic = async (clinicId: string, approve: boolean) => {
    const status = approve ? 'approved' : 'rejected'
    if (!approve && !clinicReject[clinicId]?.trim()) { alert('กรุณาระบุเหตุผล'); return }
    setBusy(clinicId)
    const ok = await adminUpdate('clinics', clinicId, status, clinicReject[clinicId])
    if (ok) setClinics(prev => prev.filter(c => c.id !== clinicId))
    setBusy(null)
  }

  const handleStartClinicReview = async (clinicId: string) => {
    setBusy(clinicId)
    const ok = await adminUpdate('clinics', clinicId, 'reviewing')
    if (ok) setClinics(prev => prev.map(c => c.id === clinicId ? { ...c, status: 'reviewing' } : c))
    setExpandedClinic(clinicId)
    setBusy(null)
  }

  const handleVet = async (vetId: string, approve: boolean) => {
    if (!approve && !vetReject[vetId]?.trim()) { alert('กรุณาระบุเหตุผล'); return }
    setBusy(vetId)
    const ok = await adminUpdate('vet_profiles', vetId, approve ? 'approved' : 'rejected', vetReject[vetId])
    if (ok) setVets(prev => prev.filter(v => v.user_id !== vetId))
    setBusy(null)
  }

  if (loading) return <LoadingScreen />

  const totalPending = clinics.length + vets.length

  return (
    <div className="max-w-3xl mx-auto space-y-8">
      <div>
        <h1 className="text-2xl font-bold">ตรวจสอบรายการ</h1>
        <p className="text-gray-500 text-sm mt-1">
          {totalPending === 0 ? 'ไม่มีรายการรอตรวจสอบ ✓' : `รอตรวจสอบ ${totalPending} รายการ`}
        </p>
      </div>

      {/* Clinics */}
      <div>
        <h2 className="font-bold text-lg mb-3">คลินิก / โรงพยาบาล ({clinics.length})</h2>
        {clinics.length === 0
          ? <div className="card text-center py-6 text-gray-400">ไม่มีรายการรอตรวจสอบ</div>
          : <div className="space-y-3">
              {clinics.map(clinic => {
                const isExp = expandedClinic === clinic.id
                return (
                  <div key={clinic.id} className={`card border-l-4 ${clinic.status === 'reviewing' ? 'border-l-blue-400' : 'border-l-amber-400'}`}>
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold">{clinic.name}</span>
                          <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">{clinic.type === 'clinic' ? 'คลินิก' : 'โรงพยาบาล'}</span>
                          <span className={`text-xs px-2 py-0.5 rounded-full ${clinic.status === 'reviewing' ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-700'}`}>
                            {clinic.status === 'reviewing' ? 'กำลังตรวจสอบ' : 'รอตรวจสอบ'}
                          </span>
                        </div>
                        <p className="text-sm text-gray-500 mt-0.5">{clinic.province} · {clinic.owner_name || '-'}</p>
                      </div>
                      <Link href={`/admin/clinic/${clinic.id}`} className="flex items-center gap-1 text-sm px-3 py-1.5 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 font-medium shrink-0">
                        <Eye className="w-4 h-4" /> ดูรายละเอียด
                      </Link>
                    </div>
                  </div>
                )
              })}
            </div>
        }
      </div>

      {/* Vets */}
      <div>
        <h2 className="font-bold text-lg mb-3">สัตวแพทย์ ({vets.length})</h2>
        {vets.length === 0
          ? <div className="card text-center py-6 text-gray-400">ไม่มีรายการรอตรวจสอบ</div>
          : <div className="space-y-3">
              {vets.map(vet => {
                const isExp = expandedVet === vet.user_id
                return (
                  <div key={vet.user_id} className={`card border-l-4 ${vet.status === 'reviewing' ? 'border-l-blue-400' : 'border-l-amber-400'}`}>
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-3">
                        {vet.avatar_url
                          ? <img src={vet.avatar_url} alt={vet.full_name} className="w-10 h-10 rounded-full object-cover shrink-0" />
                          : <div className="w-10 h-10 rounded-full bg-primary-100 flex items-center justify-center text-primary-600 font-bold shrink-0">{vet.full_name?.[0] || 'H'}</div>
                        }
                        <div>
                          <p className="font-semibold">{vet.full_name}</p>
                          {vet.license_number && <p className="text-xs text-gray-400">ใบอนุญาต: {vet.license_number}</p>}
                          {!vet.license_doc_url && (
                            <span className="inline-block mt-0.5 text-xs bg-red-50 text-red-500 px-2 py-0.5 rounded-full">ยังไม่แนบเอกสาร</span>
                          )}
                        </div>
                      </div>
                      <Link href={`/admin/vet/${vet.user_id}`} className="flex items-center gap-1 text-sm px-3 py-1.5 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 font-medium shrink-0">
                        <Eye className="w-4 h-4" /> ดูรายละเอียด
                      </Link>
                    </div>
                  </div>
                )
              })}
            </div>
        }
      </div>

      {/* บัญชีธนาคาร + certificate ของหมอที่รับงานตามบ้าน */}
      <HomeVisitDocReviewList />

      {/* คำขอแก้ข้อมูล รพ./คลินิก */}
      <ClinicEditReviewList />

      {/* คำขอเชื่อมโรงพยาบาล/คลินิก */}
      <ClinicOwnershipRequestList />

      {/* Pet ownership requests */}
      <PetOwnershipRequestList />

      {/* คำขอลบบัญชี / ข้อมูล (PDPA) — ท้ายสุด */}
      <AccountDeletionRequestList />
    </div>
  )
}
