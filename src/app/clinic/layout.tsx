import { redirect } from 'next/navigation'
import { createServerSupabaseClient } from '@/lib/supabaseServer'
import Navbar from '@/components/Navbar'
import type { Profile } from '@/lib/types'

export default async function ClinicLayout({ children }: { children: React.ReactNode }) {
  const supabase = createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, role, full_name, avatar_url, created_at') // ช่องทางติดต่ออ่านตรงไม่ได้แล้ว — ใช้ rpc('get_my_contact')
    .eq('id', user.id)
    .single()

  if (!profile || !['vet', 'admin'].includes(profile.role)) redirect('/vets')

  const { data: vp } = await supabase
    .from('vet_profiles')
    .select('full_name_en')
    .eq('user_id', user.id)
    .single()

  return (
    <div className="min-h-screen">
      <Navbar profile={profile as Profile} fullNameEn={vp?.full_name_en ?? null} />
      <main className="max-w-5xl mx-auto px-4 py-8 pb-24 sm:pb-8">{children}</main>
    </div>
  )
}
