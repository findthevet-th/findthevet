'use client'

import LoadingScreen from '@/components/LoadingScreen'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { Users, Stethoscope, CalendarCheck, XCircle, CheckCircle, ShieldCheck, ShieldX, Building2, Plus, Trash2, Eye, FileText, ChevronDown, ChevronUp, UserCog, Clock } from 'lucide-react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { AdminDashboardSkeleton } from '@/components/AdminSkeleton'
import { fetchEmails } from '@/lib/adminEmails'
import MoveDocsCard from '@/components/admin/MoveDocsCard'

interface Stats {
  totalOwners: number
  totalVets: number
  totalBookings: number
  pendingBookings: number
  confirmedBookings: number
  completedBookings: number
  cancelledBookings: number
  totalRevenue: number
  totalPlatformFee: number
  totalPayout: number
  totalClinics: number
  totalHospitals: number
}

interface OwnerRow {
  id: string
  full_name: string
  phone: string | null
  avatar_url: string | null
  created_at: string
  email: string | null
}

interface VetRow {
  user_id: string
  university: string | null
  graduation_year: string | null
  additional_education: string[]
  is_available: boolean
  is_verified: boolean
  license_number: string | null
  license_doc_url: string | null
  full_name: string
  avatar_url: string | null
  status: string
  reject_reason: string | null
  verified_by: string | null
  verified_by_name?: string | null
  email?: string | null
  provider?: string | null
}

interface ClinicRow {
  id: string
  name: string
  type: string
  province: string
  phone: string | null
  status: string
  license_doc_url: string | null
  created_at: string
  owner_vet_id: string | null
  owner_name?: string
}

interface BookingRow {
  id: string
  status: string
  total_fee: number
  deposit_amount: number
  platform_fee: number
  vet_payout: number | null
  deposit_paid: boolean
  cancelled_by: string | null
  created_at: string
  appointments: {
    pet_name: string
    preferred_datetime: string
    profiles: { full_name: string }
  }
  vet_profile: { full_name: string } | null
}

export default function AdminDashboard() {
  const supabase = createClient()
  const router = useRouter()
  const [stats, setStats] = useState<Stats | null>(null)
  const [bookings, setBookings] = useState<BookingRow[]>([])
  const [vets, setVets] = useState<VetRow[]>([])
  const [owners, setOwners] = useState<OwnerRow[]>([])
  const [clinics, setClinics] = useState<ClinicRow[]>([])
  const [specialtyTypes, setSpecialtyTypes] = useState<{ id: string; name_th: string; name_en: string }[]>([])
  const [newSpTh, setNewSpTh] = useState('')
  const [newSpEn, setNewSpEn] = useState('')
  const [savingSp, setSavingSp] = useState(false)
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')
  const [verifying, setVerifying] = useState<string | null>(null)
  const [approvingClinic, setApprovingClinic] = useState<string | null>(null)
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({})
  const [expandedClinic, setExpandedClinic] = useState<string | null>(null)
  const [expandedVet, setExpandedVet] = useState<string | null>(null)
  const [showAllApprovedClinics, setShowAllApprovedClinics] = useState(false)
  const [showAllUnclaimedClinics, setShowAllUnclaimedClinics] = useState(false)
  const [showAllApprovedVets, setShowAllApprovedVets] = useState(false)
  const [vetRejectReason, setVetRejectReason] = useState<Record<string, string>>({})
  const [approvingVet, setApprovingVet] = useState<string | null>(null)
  const [togglingAdmin, setTogglingAdmin] = useState<string | null>(null)
  const [vetRoles, setVetRoles] = useState<Record<string, string>>({})

  const handleAddSpecialty = async () => {
    if (!newSpTh.trim() || !newSpEn.trim()) { return }
    setSavingSp(true)
    const { data } = await supabase.from('specialty_types').insert({ name_th: newSpTh.trim(), name_en: newSpEn.trim() }).select().single()
    if (data) setSpecialtyTypes(prev => [...prev, data])
    setNewSpTh(''); setNewSpEn('')
    setSavingSp(false)
  }

  const handleDeleteSpecialty = async (id: string) => {
    await supabase.from('specialty_types').delete().eq('id', id)
    setSpecialtyTypes(prev => prev.filter(s => s.id !== id))
  }

  const adminUpdate = async (table: string, id: string, status: string, rejectReason?: string) => {
    const res = await fetch('/api/admin/update-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ table, id, status, rejectReason }),
    })
    if (!res.ok) {
      const { error } = await res.json()
      alert('Error: ' + error)
      return false
    }
    return true
  }

  const handleStartReview = async (clinicId: string) => {
    setApprovingClinic(clinicId)
    const ok = await adminUpdate('clinics', clinicId, 'reviewing')
    if (!ok) { setApprovingClinic(null); return }
    setClinics(prev => prev.map(c => c.id === clinicId ? { ...c, status: 'reviewing' } : c))
    setExpandedClinic(clinicId)
    setApprovingClinic(null)
  }

  const handleClinicApprove = async (clinicId: string, approve: boolean) => {
    setApprovingClinic(clinicId)
    const ok = await adminUpdate('clinics', clinicId, approve ? 'approved' : 'rejected', rejectReason[clinicId])
    if (!ok) { setApprovingClinic(null); return }
    setClinics(prev => prev.map(c => c.id === clinicId ? { ...c, status: approve ? 'approved' : 'rejected' } : c))
    setExpandedClinic(null)
    setApprovingClinic(null)
  }

  const handleToggleAdmin = async (vetId: string) => {
    const currentRole = vetRoles[vetId] || 'vet'
    const newRole = currentRole === 'admin' ? 'vet' : 'admin'
    const vetName = vets.find(v => v.user_id === vetId)?.full_name || 'หมอคนนี้'
    const msg = newRole === 'admin'
      ? `แต่งตั้ง "${vetName}" เป็น Admin ?\nจะสามารถตรวจสอบหมอและคลินิกได้`
      : `ถอด "${vetName}" ออกจาก Admin ?\nจะกลับมาเป็น Vet ปกติ`
    if (!window.confirm(msg)) return
    setTogglingAdmin(vetId)
    const res = await fetch('/api/admin/update-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ table: 'profiles', id: vetId, status: newRole }),
    })
    if (res.ok) setVetRoles(prev => ({ ...prev, [vetId]: newRole }))
    else alert('เกิดข้อผิดพลาด')
    setTogglingAdmin(null)
  }

  const handleVerify = async (vetId: string, currentVal: boolean) => {
    setVerifying(vetId)
    const turningOn = !currentVal
    const { data: { user } } = await supabase.auth.getUser()
    await supabase.from('vet_profiles').update({
      is_verified: turningOn,
      verified_by: turningOn ? user?.id ?? null : null,
      verified_at: turningOn ? new Date().toISOString() : null,
    }).eq('user_id', vetId)
    let name: string | null = null
    if (turningOn && user) {
      const { data } = await supabase.from('profiles').select('full_name').eq('id', user.id).single()
      name = (data as any)?.full_name ?? null
    }
    setVets(prev => prev.map(v => v.user_id === vetId
      ? { ...v, is_verified: turningOn, verified_by: turningOn ? user?.id ?? null : null, verified_by_name: turningOn ? name : null }
      : v))
    setVerifying(null)
  }

  const handleVetAction = async (vetId: string, approve: boolean) => {
    if (approve) {
      const v = vets.find(x => x.user_id === vetId)
      if (!v?.license_doc_url) { toast.error('หมอยังไม่ได้แนบเอกสารใบอนุญาต ไม่สามารถอนุมัติได้'); return }
    }
    setApprovingVet(vetId)
    const ok = await adminUpdate('vet_profiles', vetId, approve ? 'approved' : 'rejected', vetRejectReason[vetId])
    if (!ok) { setApprovingVet(null); return }
    setVets(prev => prev.map(v => v.user_id === vetId
      ? { ...v, status: approve ? 'approved' : 'rejected', is_verified: approve, reject_reason: approve ? null : vetRejectReason[vetId] || null }
      : v))
    setExpandedVet(null)
    setApprovingVet(null)
  }

  useEffect(() => { loadData() }, [])

  const loadData = async () => {
    // Dashboard สงวนไว้เฉพาะ super_admin เท่านั้น
    const { data: { user } } = await supabase.auth.getUser()
    if (user) {
      const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single()
      if ((me as any)?.role !== 'super_admin') { router.replace('/admin/verify'); return }
    }

    const [
      { count: ownerCount, data: ownerData },
      { count: vetCount },
      { data: allBookings },
      { data: vetData },
      { data: spData },
      { data: clinicData },
      { count: clinicCount },
      { count: hospitalCount },
    ] = await Promise.all([
      supabase.from('profiles').select('id, full_name, avatar_url, created_at', { count: 'exact' }).eq('role', 'owner').order('created_at', { ascending: false }),
      supabase.from('profiles').select('id', { count: 'exact', head: true }).in('role', ['vet', 'admin']),
      supabase.from('bookings').select(`
        *,
        appointments(pet_name, preferred_datetime, profiles:owner_id(full_name)),
        vet_profile:profiles!bookings_vet_id_fkey(full_name)
      `).order('created_at', { ascending: false }),
      supabase.from('vet_profiles').select(
        'user_id, university, graduation_year, additional_education, is_available, is_verified, license_number, license_doc_url, status, reject_reason, verified_by'
      ),
      supabase.from('specialty_types').select('*').order('name_th'),
      supabase.from('clinics').select('id, name, type, province, phone, status, license_doc_url, created_at, owner_vet_id').order('created_at', { ascending: false }),
      supabase.from('clinics').select('*', { count: 'exact', head: true }).eq('type', 'clinic'),
      supabase.from('clinics').select('*', { count: 'exact', head: true }).eq('type', 'hospital'),
    ])

    // ดึง profiles ของ vet แยก (รวม role สำหรับแสดง admin badge)
    const vetIds = (vetData || []).map((v: any) => v.user_id)
    const verifierIds = Array.from(new Set((vetData || []).map((v: any) => v.verified_by).filter(Boolean))) as string[]
    let vetProfileMap: Record<string, { full_name: string; avatar_url: string | null; role: string; email: string | null; provider: string | null }> = {}
    let verifierNameMap: Record<string, string> = {}
    const lookupIds = Array.from(new Set([...vetIds, ...verifierIds]))
    if (lookupIds.length > 0) {
      const [{ data: vetProfiles }, emails] = await Promise.all([
        supabase.from('profiles').select('id, full_name, avatar_url, role, provider').in('id', lookupIds),
        fetchEmails(supabase, lookupIds),
      ])
      ;(vetProfiles || []).forEach((p: any) => {
        vetProfileMap[p.id] = { ...p, email: emails.get(p.id) ?? null }
        verifierNameMap[p.id] = p.full_name
      })
    }
    const roleMap: Record<string, string> = {}
    vetIds.forEach(id => { roleMap[id] = vetProfileMap[id]?.role || 'vet' })
    setVetRoles(roleMap)
    const mappedVets = (vetData || []).map((v: any) => ({
      ...v,
      full_name: vetProfileMap[v.user_id]?.full_name || '',
      avatar_url: vetProfileMap[v.user_id]?.avatar_url || null,
      email: vetProfileMap[v.user_id]?.email || null,
      provider: vetProfileMap[v.user_id]?.provider || null,
      is_verified: v.is_verified || false,
      status: v.status || 'pending',
      verified_by_name: v.verified_by ? (verifierNameMap[v.verified_by] || null) : null,
    }))
    setVets(mappedVets)

    const bk = allBookings || []

    const completed = bk.filter(b => b.status === 'completed')
    const totalRevenue = completed.reduce((s, b) => s + b.total_fee, 0)
    const totalPlatformFee = bk.reduce((s, b) => s + (b.platform_fee || 0), 0)
    const totalPayout = completed.reduce((s, b) => s + (b.vet_payout || 0), 0)

    // เบอร์ของคนอื่นอ่านตรงจาก profiles ไม่ได้แล้ว — แอดมินดึงผ่าน admin_get_contacts
    const ownerRows = (ownerData || []) as any[]
    const { data: ownerContacts } = ownerRows.length
      ? await supabase.rpc('admin_get_contacts', { p_ids: ownerRows.map(o => o.id) })
      : { data: [] }
    const phoneById = new Map(((ownerContacts as any[]) || []).map(c => [c.id, c.phone]))
    setOwners(ownerRows.map(o => ({ ...o, phone: phoneById.get(o.id) ?? null })) as OwnerRow[])
    setSpecialtyTypes((spData || []) as any)
    const clinicList = (clinicData || []) as ClinicRow[]
    const ownerIds = Array.from(new Set(clinicList.map(c => c.owner_vet_id).filter(Boolean))) as string[]
    if (ownerIds.length > 0) {
      const { data: ownerProfiles } = await supabase.from('profiles').select('id, full_name').in('id', ownerIds)
      const ownerMap = Object.fromEntries((ownerProfiles || []).map(p => [p.id, p.full_name]))
      setClinics(clinicList.map(c => ({ ...c, owner_name: c.owner_vet_id ? ownerMap[c.owner_vet_id] : undefined })))
    } else {
      setClinics(clinicList)
    }

    setStats({
      totalOwners: ownerCount || 0,
      totalVets: vetCount || 0,
      totalBookings: bk.length,
      pendingBookings: bk.filter(b => b.status === 'pending_payment').length,
      confirmedBookings: bk.filter(b => b.status === 'confirmed' || b.status === 'awaiting_confirmation').length,
      completedBookings: completed.length,
      cancelledBookings: bk.filter(b => b.status === 'cancelled').length,
      totalRevenue,
      totalPlatformFee,
      totalPayout,
      totalClinics: clinicCount || 0,
      totalHospitals: hospitalCount || 0,
    })

    setBookings(bk as BookingRow[])
    setLoading(false)
  }

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' })

  const statusLabel: Record<string, { label: string; color: string }> = {
    pending_payment: { label: 'รอชำระมัดจำ', color: 'bg-yellow-100 text-yellow-700' },
    confirmed: { label: 'ยืนยันแล้ว', color: 'bg-green-100 text-green-700' },
    awaiting_confirmation: { label: 'รอเจ้าของยืนยัน', color: 'bg-blue-100 text-blue-700' },
    completed: { label: 'เสร็จสมบูรณ์', color: 'bg-primary-100 text-primary-700' },
    cancelled: { label: 'ยกเลิก', color: 'bg-red-100 text-red-700' },
  }

  const filtered = filter === 'all' ? bookings : bookings.filter(b => b.status === filter)

  if (loading) return <LoadingScreen />

  const STATUS_RANK: Record<string, number> = { pending: 0, reviewing: 0, rejected: 1, suspended: 1, approved: 2 }
  const rankOf = (s: string) => STATUS_RANK[s] ?? 2
  // ซ่อนหมอที่สมัครแต่ยังไม่ส่งโปรไฟล์ (pending + ยังไม่แนบใบอนุญาต)
  const listedVets = [...vets]
    .filter(v => v.license_doc_url || v.status !== 'pending')
    .sort((a, b) => rankOf(a.status) - rankOf(b.status))
  const listedClinics = [...clinics].sort((a, b) => rankOf(a.status) - rankOf(b.status))
  const pendingVetCount = listedVets.filter(v => v.status === 'pending' || v.status === 'reviewing').length
  const verifiedVetCount = vets.filter(v => v.status === 'approved').length
  const unverifiedVetCount = vets.length - verifiedVetCount

  // แยกกลุ่ม: รอตรวจสอบ (ยังไม่ approved) / ยืนยันแล้ว (มีเจ้าของ) / นำเข้าอัตโนมัติ (approved แต่ยังไม่มีเจ้าของยืนยัน)
  const pendingClinicsList = listedClinics.filter(c => c.status !== 'approved')
  const approvedClinicsList = listedClinics.filter(c => c.status === 'approved' && c.owner_vet_id)
  const unclaimedClinicsList = listedClinics.filter(c => c.status === 'approved' && !c.owner_vet_id)
  const pendingClinicCount = clinics.filter(c => c.status === 'pending' || c.status === 'reviewing').length
  // สัตวแพทย์ที่ได้รับสิทธิ์ Admin — แยกออกมาเป็นกลุ่มต่างหาก ไม่ปนกับหมอทั่วไป
  const adminVetsList = listedVets.filter(v => vetRoles[v.user_id] === 'admin')
  const nonAdminVets = listedVets.filter(v => vetRoles[v.user_id] !== 'admin')
  const pendingVetsList = nonAdminVets.filter(v => v.status !== 'approved')
  const approvedVetsList = nonAdminVets.filter(v => v.status === 'approved')

  const scrollTo = (elId: string) =>
    document.getElementById(elId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  const renderClinicCard = (clinic: ClinicRow) => {
    const isUnclaimed = clinic.status === 'approved' && !clinic.owner_vet_id
    const statusColor = isUnclaimed
      ? 'border-l-gray-300 bg-gray-50/30'
      : clinic.status === 'approved'
      ? 'border-l-primary-400 bg-primary-50/30'
      : clinic.status === 'rejected'
      ? 'border-l-red-400 bg-red-50/30'
      : clinic.status === 'reviewing'
      ? 'border-l-blue-400 bg-blue-50/30'
      : 'border-l-amber-400 bg-amber-50/30'
    const statusBadge = isUnclaimed
      ? 'bg-gray-100 text-gray-600'
      : clinic.status === 'approved'
      ? 'bg-green-100 text-green-700'
      : clinic.status === 'rejected'
      ? 'bg-red-100 text-red-600'
      : clinic.status === 'reviewing'
      ? 'bg-blue-100 text-blue-700'
      : 'bg-amber-100 text-amber-700'
    const statusLabel = isUnclaimed ? 'รอเจ้าของยืนยัน'
      : clinic.status === 'approved' ? 'ยืนยันแล้ว'
      : clinic.status === 'rejected' ? 'ไม่ผ่าน'
      : clinic.status === 'reviewing' ? 'กำลังตรวจสอบ'
      : 'รอตรวจสอบ'
    const isExpanded = expandedClinic === clinic.id
    const needsAction = clinic.status === 'pending' || clinic.status === 'reviewing'
    return (
      <div key={clinic.id} className={`card border-l-4 ${statusColor}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="w-full sm:w-auto sm:flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold">{clinic.name}</span>
              <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
                {clinic.type === 'clinic' ? 'คลินิก' : 'โรงพยาบาลสัตว์'}
              </span>
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusBadge}`}>
                {statusLabel}
              </span>
            </div>
            <p className="text-sm text-gray-500 mt-0.5">
              {clinic.province} · {clinic.owner_name || '-'}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {needsAction && (
              <span className="text-xs text-amber-600 bg-amber-50 px-2 py-1 rounded-lg">ต้องตรวจสอบ</span>
            )}
            <Link href={`/admin/clinic/${clinic.id}`}
              className="flex items-center gap-1 text-sm px-3 py-1.5 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 font-medium transition-colors">
              <Eye className="w-4 h-4" /> ดูรายละเอียด
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const renderVetCard = (vet: VetRow) => {
    const vetStatusColor = vet.status === 'approved'
      ? 'border-l-primary-400 bg-primary-50/30'
      : vet.status === 'rejected'
      ? 'border-l-red-400 bg-red-50/30'
      : vet.status === 'reviewing'
      ? 'border-l-blue-400 bg-blue-50/30'
      : 'border-l-amber-400 bg-amber-50/30'
    const vetNeedsAction = vet.status === 'pending' || vet.status === 'reviewing'
    const isVetExpanded = expandedVet === vet.user_id
    return (
      <div key={vet.user_id} className={`card border-l-4 ${vetStatusColor}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 w-full sm:w-auto sm:flex-1 min-w-0">
            {vet.avatar_url ? (
              <img src={vet.avatar_url} alt={vet.full_name}
                className="w-10 h-10 rounded-full object-cover shrink-0" />
            ) : (
              <div className="w-10 h-10 rounded-full bg-primary-100 flex items-center justify-center text-primary-600 font-bold shrink-0 text-sm">
                {vet.full_name?.[0] || 'H'}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-semibold whitespace-nowrap">{vet.full_name}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full flex items-center gap-1 shrink-0 ${
                  vet.status === 'approved' ? 'bg-green-100 text-green-700'
                  : vet.status === 'reviewing' ? 'bg-blue-100 text-blue-700'
                  : vet.status === 'rejected' ? 'bg-red-100 text-red-500'
                  : 'bg-amber-100 text-amber-700'
                }`}>
                  {vet.status === 'approved' ? <ShieldCheck className="w-3 h-3" /> : <ShieldX className="w-3 h-3" />}
                  {vet.status === 'approved' ? 'ยืนยันแล้ว' : vet.status === 'reviewing' ? 'กำลังตรวจสอบ' : vet.status === 'rejected' ? 'ไม่ผ่าน' : 'รอตรวจสอบ'}
                </span>
              </div>
              {vet.email && (
                <p className="text-xs text-gray-400 mt-0.5 flex items-center gap-1 flex-wrap">
                  <span>{vet.email}</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
                    vet.provider === 'google' ? 'bg-blue-50 text-blue-600' : 'bg-gray-100 text-gray-500'
                  }`}>
                    {vet.provider === 'google' ? 'Google' : 'อีเมล/รหัสผ่าน'}
                  </span>
                </p>
              )}
              {vet.license_number && (
                <p className="text-xs text-gray-400 mt-0.5">ใบอนุญาต: {vet.license_number}</p>
              )}
              {!vet.license_doc_url && (
                <p className="text-xs text-amber-600 mt-0.5">⚠️ ยังไม่แนบเอกสารใบอนุญาต</p>
              )}
              {vet.status === 'approved' && vet.verified_by_name && (
                <p className="text-xs text-gray-400 mt-0.5">ยืนยันโดย: {vet.verified_by_name}</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {vetNeedsAction && (
              <span className="text-xs text-amber-600 bg-amber-50 px-2 py-1 rounded-lg">ต้องตรวจสอบ</span>
            )}
            <button
              onClick={() => handleToggleAdmin(vet.user_id)}
              disabled={togglingAdmin === vet.user_id}
              title={vetRoles[vet.user_id] === 'admin' ? 'ถอด Admin' : 'แต่งตั้งเป็น Admin'}
              className={`flex items-center gap-1 text-sm px-3 py-1.5 rounded-lg font-medium transition-colors disabled:opacity-50 ${
                vetRoles[vet.user_id] === 'admin'
                  ? 'bg-purple-100 text-purple-700 hover:bg-purple-200'
                  : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
              }`}>
              <UserCog className="w-4 h-4" />
              <span className="hidden sm:block">{vetRoles[vet.user_id] === 'admin' ? 'Admin ✓' : 'Admin'}</span>
            </button>
            <Link href={`/admin/vet/${vet.user_id}`}
              className="flex items-center gap-1 text-sm px-3 py-1.5 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 font-medium transition-colors">
              <Eye className="w-4 h-4" /> ดูรายละเอียด
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Admin Dashboard</h1>
      <MoveDocsCard />

      {/* Stats row 1 — สถานพยาบาล + เจ้าของ */}
      <div className="grid grid-cols-2 gap-3">
        <div onClick={() => scrollTo('sec-clinics-approved')} className="card text-center cursor-pointer hover:shadow-md transition-shadow">
          <Building2 className="w-6 h-6 sm:w-8 sm:h-8 text-indigo-500 mx-auto mb-1 sm:mb-2" />
          <p className="text-2xl sm:text-3xl font-bold">{clinics.length}</p>
          <p className="text-xs sm:text-sm text-gray-500">สถานพยาบาลสัตว์</p>
        </div>
        <div onClick={() => scrollTo('sec-owners')} className="card text-center cursor-pointer hover:shadow-md transition-shadow">
          <Users className="w-6 h-6 sm:w-8 sm:h-8 text-blue-500 mx-auto mb-1 sm:mb-2" />
          <p className="text-2xl sm:text-3xl font-bold">{stats?.totalOwners}</p>
          <p className="text-xs sm:text-sm text-gray-500">เจ้าของสัตว์</p>
        </div>
      </div>

      {/* Stats row 2 — คลินิก / รพ. / รอยืนยัน */}
      <div className="grid grid-cols-3 gap-3">
        <div onClick={() => scrollTo('sec-clinics-approved')} className="card text-center cursor-pointer hover:shadow-md transition-shadow">
          <Building2 className="w-6 h-6 sm:w-8 sm:h-8 text-emerald-500 mx-auto mb-1 sm:mb-2" />
          <p className="text-2xl sm:text-3xl font-bold">{stats?.totalClinics}</p>
          <p className="text-xs sm:text-sm text-gray-500">คลินิก</p>
        </div>
        <div onClick={() => scrollTo('sec-clinics-approved')} className="card text-center cursor-pointer hover:shadow-md transition-shadow">
          <Building2 className="w-6 h-6 sm:w-8 sm:h-8 text-cyan-500 mx-auto mb-1 sm:mb-2" />
          <p className="text-2xl sm:text-3xl font-bold">{stats?.totalHospitals}</p>
          <p className="text-xs sm:text-sm text-gray-500">โรงพยาบาลสัตว์</p>
        </div>
        <div onClick={() => scrollTo('sec-clinics-pending')} className="card text-center cursor-pointer hover:shadow-md transition-shadow">
          <Clock className="w-6 h-6 sm:w-8 sm:h-8 text-amber-500 mx-auto mb-1 sm:mb-2" />
          <p className="text-2xl sm:text-3xl font-bold">{pendingClinicCount}</p>
          <p className="text-xs sm:text-sm text-gray-500">สถานพยาบาลสัตว์รอยืนยัน</p>
        </div>
      </div>

      {/* Stats row 3 — สัตวแพทย์ */}
      <div className="grid grid-cols-3 gap-3">
        <div onClick={() => scrollTo('sec-vets-approved')} className="card text-center cursor-pointer hover:shadow-md transition-shadow">
          <Stethoscope className="w-6 h-6 sm:w-8 sm:h-8 text-primary-500 mx-auto mb-1 sm:mb-2" />
          <p className="text-2xl sm:text-3xl font-bold">{vets.length}</p>
          <p className="text-xs sm:text-sm text-gray-500">สัตวแพทย์</p>
        </div>
        <div onClick={() => scrollTo('sec-vets-approved')} className="card text-center cursor-pointer hover:shadow-md transition-shadow">
          <ShieldCheck className="w-6 h-6 sm:w-8 sm:h-8 text-green-500 mx-auto mb-1 sm:mb-2" />
          <p className="text-2xl sm:text-3xl font-bold">{verifiedVetCount}</p>
          <p className="text-xs sm:text-sm text-gray-500">สัตวแพทย์ยืนยันตัวตนแล้ว</p>
        </div>
        <div onClick={() => scrollTo('sec-vets-pending')} className="card text-center cursor-pointer hover:shadow-md transition-shadow">
          <ShieldX className="w-6 h-6 sm:w-8 sm:h-8 text-amber-500 mx-auto mb-1 sm:mb-2" />
          <p className="text-2xl sm:text-3xl font-bold">{unverifiedVetCount}</p>
          <p className="text-xs sm:text-sm text-gray-500">สัตวแพทย์ยังไม่ได้ยืนยันตัวตน</p>
        </div>
      </div>


      {/* Specialty Types Management */}
      <div>
        <h2 className="text-lg font-bold mb-4 flex items-center gap-2">
          <Stethoscope className="w-5 h-5 text-primary-500" />
          จัดการแผนกเฉพาะทาง
        </h2>
        <div className="card space-y-4">
          <div className="flex flex-col sm:flex-row gap-2">
            <input value={newSpTh} onChange={e => setNewSpTh(e.target.value)}
              placeholder="ชื่อภาษาไทย เช่น ฝังเข็ม" className="input flex-1" />
            <input value={newSpEn} onChange={e => setNewSpEn(e.target.value)}
              placeholder="English e.g. Acupuncture" className="input flex-1" />
            <button onClick={handleAddSpecialty} disabled={savingSp || !newSpTh || !newSpEn}
              className="btn-primary px-4 flex items-center justify-center gap-1 shrink-0">
              <Plus className="w-4 h-4" /> เพิ่ม
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {[...specialtyTypes].sort((a, b) => a.name_th.localeCompare(b.name_th, 'th')).map(sp => (
              <div key={sp.id} className="flex items-center gap-1.5 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 px-3 py-1.5 rounded-lg text-sm">
                <span>{sp.name_th}</span>
                <span className="text-blue-400 text-xs">/ {sp.name_en}</span>
                <button onClick={() => handleDeleteSpecialty(sp.id)}
                  className="text-blue-300 hover:text-red-500 transition-colors ml-0.5">
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
            {specialtyTypes.length === 0 && <p className="text-sm text-gray-400">ยังไม่มีแผนก</p>}
          </div>
        </div>
      </div>

      {/* Clinics — pending */}
      <div id="sec-clinics-pending">
        <h2 className="text-lg font-bold mb-4 flex items-center gap-2">
          <Building2 className="w-5 h-5 text-amber-500" />
          คลินิก / รพ. รอตรวจสอบ ({pendingClinicsList.length})
        </h2>
        {pendingClinicsList.length === 0 ? (
          <div className="card text-center py-8 text-gray-400">ไม่มีคลินิก/รพ. รอตรวจสอบ</div>
        ) : (
          <div className="space-y-3">{pendingClinicsList.map(renderClinicCard)}</div>
        )}
      </div>

      {/* Clinics — approved */}
      <div id="sec-clinics-approved">
        <h2 className="text-lg font-bold mb-4 flex items-center gap-2">
          <Building2 className="w-5 h-5 text-green-500" />
          คลินิก / รพ. ยืนยันแล้ว ({approvedClinicsList.length})
        </h2>
        {approvedClinicsList.length === 0 ? (
          <div className="card text-center py-8 text-gray-400">ยังไม่มีที่ยืนยันแล้ว</div>
        ) : (
          <>
            <div className="space-y-3">
              {(showAllApprovedClinics ? approvedClinicsList : approvedClinicsList.slice(0, 5)).map(renderClinicCard)}
            </div>
            {approvedClinicsList.length > 5 && (
              <button onClick={() => setShowAllApprovedClinics(v => !v)}
                className="mt-3 text-sm text-primary-600 hover:text-primary-700 flex items-center gap-1">
                {showAllApprovedClinics
                  ? <><ChevronUp className="w-4 h-4" /> ย่อ</>
                  : <><ChevronDown className="w-4 h-4" /> ดูทั้งหมด ({approvedClinicsList.length})</>}
              </button>
            )}
          </>
        )}
      </div>

      {/* Clinics — นำเข้าอัตโนมัติ (approved แต่ยังไม่มีเจ้าของมายืนยัน) */}
      <div id="sec-clinics-unclaimed">
        <h2 className="text-lg font-bold mb-4 flex items-center gap-2">
          <Building2 className="w-5 h-5 text-gray-400" />
          นำเข้าอัตโนมัติ — รอเจ้าของยืนยัน ({unclaimedClinicsList.length})
        </h2>
        {unclaimedClinicsList.length === 0 ? (
          <div className="card text-center py-8 text-gray-400">ไม่มีคลินิก/รพ. ที่นำเข้าแบบยังไม่มีเจ้าของ</div>
        ) : (
          <>
            <div className="space-y-3">
              {(showAllUnclaimedClinics ? unclaimedClinicsList : unclaimedClinicsList.slice(0, 5)).map(renderClinicCard)}
            </div>
            {unclaimedClinicsList.length > 5 && (
              <button onClick={() => setShowAllUnclaimedClinics(v => !v)}
                className="mt-3 text-sm text-primary-600 hover:text-primary-700 flex items-center gap-1">
                {showAllUnclaimedClinics
                  ? <><ChevronUp className="w-4 h-4" /> ย่อ</>
                  : <><ChevronDown className="w-4 h-4" /> ดูทั้งหมด ({unclaimedClinicsList.length})</>}
              </button>
            )}
          </>
        )}
      </div>

      {/* สัตวแพทย์ที่เป็น Admin — แยกจากหมอทั่วไป */}
      <div id="sec-vets-admin">
        <h2 className="text-lg font-bold mb-4 flex items-center gap-2">
          <UserCog className="w-5 h-5 text-purple-500" />
          สัตวแพทย์ที่เป็น Admin ({adminVetsList.length})
        </h2>
        {adminVetsList.length === 0 ? (
          <div className="card text-center py-8 text-gray-400">ยังไม่มีสัตวแพทย์ที่เป็น Admin</div>
        ) : (
          <div className="space-y-3">{adminVetsList.map(renderVetCard)}</div>
        )}
      </div>

      {/* Vets — pending */}
      <div id="sec-vets-pending">
        <h2 className="text-lg font-bold mb-4 flex items-center gap-2">
          <Stethoscope className="w-5 h-5 text-amber-500" />
          สัตวแพทย์รอตรวจสอบ ({pendingVetsList.length})
        </h2>
        {pendingVetsList.length === 0 ? (
          <div className="card text-center py-8 text-gray-400">ไม่มีสัตวแพทย์รอตรวจสอบ</div>
        ) : (
          <div className="space-y-3">{pendingVetsList.map(renderVetCard)}</div>
        )}
      </div>

      {/* Vets — approved */}
      <div id="sec-vets-approved">
        <h2 className="text-lg font-bold mb-4 flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-green-500" />
          สัตวแพทย์ยืนยันแล้ว ({approvedVetsList.length})
        </h2>
        {approvedVetsList.length === 0 ? (
          <div className="card text-center py-8 text-gray-400">ยังไม่มีที่ยืนยันแล้ว</div>
        ) : (
          <>
            <div className="space-y-3">
              {(showAllApprovedVets ? approvedVetsList : approvedVetsList.slice(0, 5)).map(renderVetCard)}
            </div>
            {approvedVetsList.length > 5 && (
              <button onClick={() => setShowAllApprovedVets(v => !v)}
                className="mt-3 text-sm text-primary-600 hover:text-primary-700 flex items-center gap-1">
                {showAllApprovedVets
                  ? <><ChevronUp className="w-4 h-4" /> ย่อ</>
                  : <><ChevronDown className="w-4 h-4" /> ดูทั้งหมด ({approvedVetsList.length})</>}
              </button>
            )}
          </>
        )}
      </div>
      {/* Owner list */}
      {owners.length > 0 && (
        <div id="sec-owners">
          <h2 className="text-lg font-bold mb-4">รายชื่อเจ้าของสัตว์ ({owners.length})</h2>
          <div className="space-y-2">
            {owners.map((o, i) => (
              <div key={o.id} className="card flex items-center gap-4 py-3">
                <span className="text-sm text-gray-300 w-6 text-right shrink-0">{i + 1}</span>
                {o.avatar_url ? (
                  <img src={o.avatar_url} alt={o.full_name}
                    className="w-9 h-9 rounded-full object-cover shrink-0" />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 font-bold shrink-0 text-sm">
                    {o.full_name?.[0] || '?'}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-gray-800">{o.full_name || '-'}</p>
                  {o.phone && <p className="text-sm text-gray-500">📞 {o.phone}</p>}
                </div>
                <p className="text-xs text-gray-400 shrink-0">
                  {new Date(o.created_at).toLocaleDateString('th-TH', { dateStyle: 'short' })}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bookings table — hidden for now */}
      {false && <div>
        <h2 className="text-lg font-bold mb-4">รายการ Booking {filter !== 'all' && `(${statusLabel[filter]?.label})`}</h2>
        <div className="space-y-3">
          {filtered.length === 0 ? (
            <div className="card text-center py-8 text-gray-400">ไม่มีรายการ</div>
          ) : filtered.map(b => {
            const apt = b.appointments as any
            return (
              <div key={b.id} className="card">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="text-sm space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{apt?.pet_name}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full ${statusLabel[b.status]?.color}`}>
                        {statusLabel[b.status]?.label}
                      </span>
                    </div>
                    <div className="text-gray-500">
                      เจ้าของ: {apt?.profiles?.full_name} · หมอ: {(b.vet_profile as any)?.full_name || '-'}
                    </div>
                    <div className="text-gray-400 text-xs">
                      นัด: {apt?.preferred_datetime ? formatDate(apt.preferred_datetime) : '-'} · สร้าง: {formatDate(b.created_at)}
                    </div>
                  </div>
                  <div className="text-right text-sm space-y-0.5">
                    <div className="font-semibold">{b.total_fee.toLocaleString()} บาท</div>
                    <div className="text-xs text-gray-400">
                      {b.deposit_paid ? `มัดจำ ${b.deposit_amount.toLocaleString()} บาท ✓` : 'ยังไม่ชำระมัดจำ'}
                    </div>
                    {b.platform_fee > 0 && (
                      <div className="text-xs text-green-600">Platform Fee: {b.platform_fee.toLocaleString()} บาท</div>
                    )}
                    {b.cancelled_by && (
                      <div className="text-xs text-red-400">ยกเลิกโดย{b.cancelled_by === 'owner' ? 'เจ้าของ' : 'หมอ'}</div>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>}
    </div>
  )
}
