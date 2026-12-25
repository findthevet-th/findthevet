'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { ArrowLeft, Award, Car, Check, Clock, Home, Landmark, Upload, X } from 'lucide-react'
import LoadingScreen from '@/components/LoadingScreen'
import PrivateDocLink from '@/components/PrivateDocLink'
import HomeVisitClosed from '@/components/HomeVisitClosed'
import { createClient } from '@/lib/supabase'
import { notifyAdmin } from '@/lib/telegram'
import { PLATFORM_RATE_LABEL } from '@/lib/distance'
import { HOME_VISIT_OPEN } from '@/lib/features'
import {
  MIN_FIXED_TRAVEL_FEE, MIN_HOME_VISIT_FEE, THAI_BANKS, escapeHtml, uploadPrivateDoc,
  type DocStatus, type HomeVisitSettings,
} from '@/lib/homeVisit'

const STATUS: Record<DocStatus, { label: string; cls: string }> = {
  none:     { label: 'ยังไม่ส่ง',  cls: 'bg-gray-100 text-gray-500' },
  pending:  { label: 'รอแอดมินตรวจ', cls: 'bg-amber-100 text-amber-700' },
  approved: { label: 'อนุมัติแล้ว',  cls: 'bg-green-100 text-green-700' },
  rejected: { label: 'ไม่ผ่าน',    cls: 'bg-red-100 text-red-600' },
}

function StatusPill({ status }: { status: DocStatus }) {
  return <span className={`text-xs font-medium px-2.5 py-1 rounded-full shrink-0 ${STATUS[status].cls}`}>{STATUS[status].label}</span>
}

function FilePick({ file, onPick, label }: { file: File | null; onPick: (f: File | null) => void; label: string }) {
  return (
    <label className="flex items-center gap-2 border-2 border-dashed border-gray-300 dark:border-gray-600 hover:border-primary-400 rounded-xl px-4 py-3 cursor-pointer text-sm text-gray-500">
      <Upload className="w-4 h-4 shrink-0" />
      <span className="truncate">{file ? file.name : label}</span>
      <input type="file" accept="image/*,application/pdf" className="hidden"
        onChange={e => { onPick(e.target.files?.[0] ?? null); e.target.value = '' }} />
    </label>
  )
}

export default function VetHomeVisitPage() {
  return HOME_VISIT_OPEN ? <HomeVisitSettingsPage /> : <HomeVisitClosed />
}

function HomeVisitSettingsPage() {
  const supabase = createClient()
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [userId, setUserId] = useState('')
  const [vetName, setVetName] = useState('')
  const [isVerified, setIsVerified] = useState(false)
  const [settings, setSettings] = useState<HomeVisitSettings | null>(null)

  const [fee, setFee] = useState(String(MIN_HOME_VISIT_FEE))
  const [travelMode, setTravelMode] = useState<'distance' | 'fixed'>('distance')
  const [travelFixed, setTravelFixed] = useState(String(MIN_FIXED_TRAVEL_FEE))

  const [editBank, setEditBank] = useState(false)
  const [bankName, setBankName] = useState('')
  const [accountNo, setAccountNo] = useState('')
  const [accountName, setAccountName] = useState('')
  const [bankFile, setBankFile] = useState<File | null>(null)
  const [editCert, setEditCert] = useState(false)
  const [certFile, setCertFile] = useState<File | null>(null)

  const load = async (fillForm = false) => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    setUserId(user.id)
    const [{ data: hv }, { data: vp }, { data: p }] = await Promise.all([
      supabase.from('vet_home_visit').select('*').eq('vet_id', user.id).maybeSingle(),
      supabase.from('vet_profiles').select('is_verified').eq('user_id', user.id).maybeSingle(),
      supabase.from('profiles').select('full_name').eq('id', user.id).single(),
    ])
    const s = hv as HomeVisitSettings | null
    setSettings(s)
    setIsVerified(!!vp?.is_verified)
    setVetName(p?.full_name || '')
    if (s && fillForm) {
      setFee(String(Number(s.fee)))
      setTravelMode(s.travel_mode)
      if (s.travel_fixed_fee) setTravelFixed(String(Number(s.travel_fixed_fee)))
      setBankName(s.bank_name || '')
      setAccountNo(s.bank_account_no || '')
      setAccountName(s.bank_account_name || '')
    }
    setLoading(false)
  }

  useEffect(() => { load(true) }, [])

  const bankStatus = settings?.bank_status ?? 'none'
  const certStatus = settings?.cert_status ?? 'none'
  const ready = isVerified && bankStatus === 'approved' && certStatus === 'approved'
  const accepting = ready && !!settings?.is_accepting
  const showBankForm = editBank || bankStatus === 'none' || bankStatus === 'rejected'
  const showCertForm = editCert || certStatus === 'none' || certStatus === 'rejected'

  const run = async (key: string, fn: () => Promise<void>, success: string) => {
    setBusy(key)
    try {
      await fn()
      await load()
      toast.success(success)
    } catch (e: any) {
      toast.error(e?.message || 'เกิดข้อผิดพลาด กรุณาลองใหม่')
    }
    setBusy(null)
  }

  const rpc = async (name: string, args: Record<string, unknown>) => {
    const { error } = await supabase.rpc(name, args)
    if (error) throw new Error(error.message)
  }

  const toggleAccepting = () => run('toggle',
    () => rpc('set_home_visit_accepting', { p_on: !accepting }),
    accepting ? 'ปิดรับงานแล้ว' : 'เปิดรับงานแล้ว')

  const savePrice = (e: React.FormEvent) => {
    e.preventDefault()
    if (!(Number(fee) >= MIN_HOME_VISIT_FEE)) { toast.error(`ค่าฝังเข็มขั้นต่ำ ${MIN_HOME_VISIT_FEE.toLocaleString()} บาท`); return }
    if (travelMode === 'fixed' && !(Number(travelFixed) >= MIN_FIXED_TRAVEL_FEE)) { toast.error(`ค่าเดินทางที่กำหนดเอง ขั้นต่ำ ${MIN_FIXED_TRAVEL_FEE} บาท`); return }
    run('price', () => rpc('save_home_visit_settings', {
      p_fee: Number(fee), p_travel_mode: travelMode,
      p_travel_fixed_fee: travelMode === 'fixed' ? Number(travelFixed) : null,
    }), 'บันทึกราคาแล้ว')
  }

  const submitBank = (e: React.FormEvent) => {
    e.preventDefault()
    if (!bankName || !accountName.trim()) { toast.error('กรุณากรอกข้อมูลบัญชีให้ครบ'); return }
    if (accountNo.replace(/\D/g, '').length < 10) { toast.error('เลขบัญชีไม่ถูกต้อง'); return }
    if (!bankFile) { toast.error('กรุณาแนบรูปหน้าสมุดบัญชี'); return }
    run('bank', async () => {
      const path = await uploadPrivateDoc(supabase, userId, 'bank', bankFile)
      await rpc('submit_home_visit_bank', { p_bank_name: bankName, p_account_no: accountNo, p_account_name: accountName, p_doc_path: path })
      notifyAdmin(`🏦 <b>FindTheVet — บัญชีธนาคารรอตรวจ</b>\n\n<b>${escapeHtml(vetName)}</b> ส่งหน้าสมุดบัญชีแล้ว\nตรวจได้ที่หน้า "ตรวจสอบรายการ"`)
      setBankFile(null); setEditBank(false)
    }, 'ส่งให้แอดมินตรวจแล้ว')
  }

  const submitCert = (e: React.FormEvent) => {
    e.preventDefault()
    if (!certFile) { toast.error('กรุณาแนบใบ certificate'); return }
    run('cert', async () => {
      const path = await uploadPrivateDoc(supabase, userId, 'cert', certFile)
      await rpc('submit_home_visit_cert', { p_doc_path: path })
      notifyAdmin(`🎓 <b>FindTheVet — ใบ certificate ฝังเข็มรอตรวจ</b>\n\n<b>${escapeHtml(vetName)}</b> ส่งใบ certificate แล้ว\nตรวจได้ที่หน้า "ตรวจสอบรายการ"`)
      setCertFile(null); setEditCert(false)
    }, 'ส่งให้แอดมินตรวจแล้ว')
  }

  if (loading) return <LoadingScreen />

  const steps = [
    { label: 'แอดมินยืนยันตัวตนและใบอนุญาต', done: isVerified },
    { label: 'บัญชีธนาคารผ่านการอนุมัติ', done: bankStatus === 'approved' },
    { label: 'ใบ certificate ฝังเข็มผ่านการอนุมัติ', done: certStatus === 'approved' },
  ]

  return (
    <div className="max-w-lg mx-auto space-y-4">
      <div className="flex items-center gap-3 mb-2">
        <Link href="/vet/dashboard" className="text-gray-400 hover:text-gray-600" aria-label="กลับ"><ArrowLeft className="w-5 h-5" /></Link>
        <div>
          <h1 className="text-2xl font-bold">รับฝังเข็มตามบ้าน</h1>
          <p className="text-gray-500 text-sm mt-0.5">ตั้งราคา ส่งเอกสาร และเปิด-ปิดรับงาน</p>
        </div>
      </div>

      {/* เปิด / ปิดรับงาน */}
      <div className="card">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="font-semibold flex items-center gap-1.5">
              <Home className={`w-4 h-4 ${accepting ? 'text-primary-500' : 'text-gray-400'}`} />
              {accepting ? 'เปิดรับงานอยู่' : 'ปิดรับงานอยู่'}
            </p>
            <p className="text-xs text-gray-400 mt-0.5">
              {accepting ? 'เจ้าของสัตว์ส่งคำขอนัดถึงคุณได้ คุณเลือกรับหรือไม่รับได้ทีละงาน'
                : ready ? 'เปิดเมื่อพร้อมรับคำขอนัด' : 'เปิดได้หลังเอกสารผ่านการอนุมัติครบ'}
            </p>
          </div>
          <button type="button" role="switch" aria-checked={accepting} aria-label="เปิดรับงาน"
            onClick={toggleAccepting} disabled={!ready || busy === 'toggle'}
            className={`w-11 h-6 rounded-full relative transition-colors shrink-0 disabled:opacity-50 ${accepting ? 'bg-primary-500' : 'bg-gray-200 dark:bg-gray-700'}`}>
            <span className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-all ${accepting ? 'left-6' : 'left-1'}`} />
          </button>
        </div>
        {!ready && (
          <ul className="space-y-1.5 mt-4 pt-4 border-t border-gray-100 dark:border-gray-800">
            {steps.map(s => (
              <li key={s.label} className={`text-sm flex items-center gap-2 ${s.done ? 'text-green-600' : 'text-gray-500'}`}>
                {s.done ? <Check className="w-4 h-4 shrink-0" /> : <Clock className="w-4 h-4 shrink-0 text-amber-500" />}{s.label}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* ราคา */}
      <form onSubmit={savePrice} className="card space-y-4">
        <p className="font-semibold flex items-center gap-1.5"><Car className="w-4 h-4 text-primary-500" /> ราคา</p>
        <div>
          <label className="label" htmlFor="hv-fee">ค่าฝังเข็มต่อครั้ง (บาท)</label>
          <input id="hv-fee" type="number" inputMode="numeric" min={MIN_HOME_VISIT_FEE} step={1} value={fee}
            onChange={e => setFee(e.target.value)} className="input" required />
          <p className="text-xs text-gray-400 mt-1">ขั้นต่ำ {MIN_HOME_VISIT_FEE.toLocaleString()} บาท</p>
        </div>
        <div>
          <p className="label">ค่าเดินทาง</p>
          <div className="space-y-2">
            {([
              { key: 'distance', title: 'คิดตามระยะทาง', sub: PLATFORM_RATE_LABEL },
              { key: 'fixed', title: 'กำหนดเอง', sub: `ราคาเดียวทุกระยะทาง ขั้นต่ำ ${MIN_FIXED_TRAVEL_FEE} บาท` },
            ] as const).map(o => (
              <label key={o.key} className={`flex items-start gap-3 p-3 rounded-xl border-2 cursor-pointer transition-colors ${
                travelMode === o.key ? 'border-primary-500 bg-primary-50 dark:bg-gray-800' : 'border-gray-200 dark:border-gray-700'}`}>
                <input type="radio" name="travel" checked={travelMode === o.key} onChange={() => setTravelMode(o.key)} className="mt-1" />
                <span>
                  <span className="block text-sm font-medium">{o.title}</span>
                  <span className="block text-xs text-gray-500 dark:text-gray-400">{o.sub}</span>
                </span>
              </label>
            ))}
          </div>
          {travelMode === 'fixed' && (
            <input type="number" inputMode="numeric" min={MIN_FIXED_TRAVEL_FEE} step={1} value={travelFixed}
              onChange={e => setTravelFixed(e.target.value)} className="input mt-2" aria-label="ค่าเดินทาง (บาท)" required />
          )}
        </div>
        <button type="submit" disabled={busy === 'price'} className="btn-primary w-full">{busy === 'price' ? 'กำลังบันทึก...' : 'บันทึกราคา'}</button>
        <p className="text-xs text-gray-400">ราคาใหม่มีผลกับคำขอที่ส่งเข้ามาหลังจากนี้ คำขอเดิมใช้ราคาเดิม</p>
      </form>

      {/* บัญชีธนาคาร */}
      <div className="card space-y-4">
        <div className="flex items-center justify-between gap-2">
          <p className="font-semibold flex items-center gap-1.5"><Landmark className="w-4 h-4 text-primary-500" /> บัญชีรับเงิน</p>
          <StatusPill status={bankStatus} />
        </div>
        <p className="text-xs text-gray-400">เจ้าของสัตว์เห็นเลขบัญชีได้หลังแอดมินอนุมัติ และเฉพาะงานที่คุณกดรับแล้วเท่านั้น</p>
        {bankStatus === 'rejected' && settings?.bank_reject_reason && (
          <p className="text-sm text-red-600 bg-red-50 rounded-xl p-3">ไม่ผ่าน: {settings.bank_reject_reason}</p>
        )}
        {!showBankForm && settings && (
          <div className="text-sm space-y-1">
            <p className="font-medium">{settings.bank_name} · {settings.bank_account_no}</p>
            <p className="text-gray-500">{settings.bank_account_name}</p>
            <div className="flex items-center justify-between pt-2">
              {settings.bank_doc_path && <PrivateDocLink path={settings.bank_doc_path} label="ดูรูปที่ส่ง" />}
              <button type="button" onClick={() => setEditBank(true)} className="text-sm text-gray-500 hover:text-primary-600">เปลี่ยนบัญชี</button>
            </div>
          </div>
        )}
        {showBankForm && (
          <form onSubmit={submitBank} className="space-y-3">
            {bankStatus === 'approved' && (
              <p className="text-xs text-amber-700 bg-amber-50 rounded-xl p-3">เมื่อส่งบัญชีใหม่ ระบบจะหยุดรับคำขอใหม่จนกว่าแอดมินจะอนุมัติ</p>
            )}
            <div>
              <label className="label" htmlFor="hv-bank">ธนาคาร</label>
              <select id="hv-bank" value={bankName} onChange={e => setBankName(e.target.value)} className="input" required>
                <option value="">เลือกธนาคาร</option>
                {THAI_BANKS.map(b => <option key={b}>{b}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="hv-no">เลขบัญชี</label>
              <input id="hv-no" inputMode="numeric" value={accountNo} onChange={e => setAccountNo(e.target.value)} className="input" required />
            </div>
            <div>
              <label className="label" htmlFor="hv-name">ชื่อบัญชี (ตามสมุดบัญชี)</label>
              <input id="hv-name" value={accountName} onChange={e => setAccountName(e.target.value)} className="input" required />
            </div>
            <FilePick file={bankFile} onPick={setBankFile} label="แนบรูปหน้าสมุดบัญชี (รูปหรือ PDF)" />
            <div className="flex gap-2">
              {editBank && <button type="button" onClick={() => { setEditBank(false); setBankFile(null) }} className="btn-secondary" aria-label="ยกเลิกการแก้ไข"><X className="w-4 h-4" /></button>}
              <button type="submit" disabled={busy === 'bank'} className="btn-primary flex-1">{busy === 'bank' ? 'กำลังส่ง...' : 'ส่งให้แอดมินตรวจ'}</button>
            </div>
          </form>
        )}
      </div>

      {/* certificate */}
      <div className="card space-y-4">
        <div className="flex items-center justify-between gap-2">
          <p className="font-semibold flex items-center gap-1.5"><Award className="w-4 h-4 text-primary-500" /> ใบ certificate ฝังเข็ม</p>
          <StatusPill status={certStatus} />
        </div>
        <p className="text-xs text-gray-400">หลักฐานการเรียนจบหลักสูตรฝังเข็มสัตว์ แอดมินเท่านั้นที่เปิดดูไฟล์นี้ได้</p>
        {certStatus === 'rejected' && settings?.cert_reject_reason && (
          <p className="text-sm text-red-600 bg-red-50 rounded-xl p-3">ไม่ผ่าน: {settings.cert_reject_reason}</p>
        )}
        {!showCertForm && settings?.cert_doc_path && (
          <div className="flex items-center justify-between">
            <PrivateDocLink path={settings.cert_doc_path} label="ดูไฟล์ที่ส่ง" />
            <button type="button" onClick={() => setEditCert(true)} className="text-sm text-gray-500 hover:text-primary-600">ส่งไฟล์ใหม่</button>
          </div>
        )}
        {showCertForm && (
          <form onSubmit={submitCert} className="space-y-3">
            {certStatus === 'approved' && (
              <p className="text-xs text-amber-700 bg-amber-50 rounded-xl p-3">เมื่อส่งไฟล์ใหม่ ระบบจะหยุดรับคำขอใหม่จนกว่าแอดมินจะอนุมัติ</p>
            )}
            <FilePick file={certFile} onPick={setCertFile} label="แนบใบ certificate (รูปหรือ PDF)" />
            <div className="flex gap-2">
              {editCert && <button type="button" onClick={() => { setEditCert(false); setCertFile(null) }} className="btn-secondary" aria-label="ยกเลิกการแก้ไข"><X className="w-4 h-4" /></button>}
              <button type="submit" disabled={busy === 'cert'} className="btn-primary flex-1">{busy === 'cert' ? 'กำลังส่ง...' : 'ส่งให้แอดมินตรวจ'}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
