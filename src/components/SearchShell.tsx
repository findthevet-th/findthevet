import { redirect } from 'next/navigation'
import { createServerSupabaseClient } from '@/lib/supabaseServer'
import Navbar from '@/components/Navbar'
import PublicNavbar from '@/components/PublicNavbar'
import type { Profile } from '@/lib/types'

// layout ร่วมของ /vets และ /clinics — คนที่ยังไม่ล็อกอินดูได้ (ใช้แถบบนแบบ public)
export default async function SearchShell({ children }: { children: React.ReactNode }) {
  const supabase = createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return (
      <div className="min-h-screen">
        <PublicNavbar />
        <main className="max-w-5xl mx-auto px-4 py-8">{children}</main>
      </div>
    )
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, role, full_name, avatar_url, created_at') // ช่องทางติดต่ออ่านตรงไม่ได้แล้ว — ใช้ rpc('get_my_contact')
    .eq('id', user.id)
    .single()

  if (!profile || !['owner', 'vet', 'admin'].includes(profile.role)) redirect('/auth/login')

  let fullNameEn: string | null = null
  if (profile.role === 'vet' || profile.role === 'admin') {
    const { data: vp } = await supabase
      .from('vet_profiles')
      .select('full_name_en')
      .eq('user_id', user.id)
      .single()
    fullNameEn = vp?.full_name_en ?? null
  }

  return (
    <div className="min-h-screen">
      <Navbar profile={profile as Profile} fullNameEn={fullNameEn} />
      <main className="max-w-5xl mx-auto px-4 py-8 pb-24 sm:pb-8">{children}</main>
    </div>
  )
}
