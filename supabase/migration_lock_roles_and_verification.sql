-- ============================================================
-- FindTheVet — 2026-12-25
-- ปิดช่องที่ผู้ใช้ทั่วไปแก้สิทธิ์ / สถานะยืนยันตัวตนได้เอง
--
-- 1) profiles.role      : ตั้งตัวเองเป็นแอดมินไม่ได้ (ทั้งตอนสมัครและแก้ทีหลัง)
-- 2) vet_profiles       : แก้ของคนอื่นไม่ได้ และยืนยันตัวเองไม่ได้
-- 3) clinics            : แก้ตรงจาก browser ไม่ได้ ต้องผ่าน API ของเว็บ / คำขอแก้ไข
--
-- รันซ้ำได้ — ผลลัพธ์ท้ายไฟล์คือรายชื่อที่ควรตรวจด้วยตา
-- ============================================================

begin;

-- ลบ policy เขียนแบบ "ใครก็ได้" บนสามตารางนี้ (หาจากของจริง ไม่อิงชื่อ)
do $$
declare p record;
begin
  for p in
    select policyname, tablename from pg_policies
    where schemaname = 'public' and tablename in ('profiles', 'vet_profiles', 'clinics')
      and cmd <> 'SELECT' and (qual = 'true' or with_check = 'true')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- แอดมินยังแก้โปรไฟล์หมอได้ (ของเดิมเช็คแค่ 'admin' ไม่รวม super_admin)
drop policy if exists "admin can update vet profiles" on public.vet_profiles;
drop policy if exists admin_update_vet_profiles on public.vet_profiles;
create policy admin_update_vet_profiles on public.vet_profiles
  for update to authenticated using (public.is_admin_user()) with check (public.is_admin_user());


-- ------------------------------------------------------------
-- 1) role
-- ------------------------------------------------------------
-- บัญชีใหม่เป็นได้แค่ owner / vet เสมอ ไม่ว่าจะส่ง role อะไรมาตอนสมัคร
create or replace function public.guard_profile_insert()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.role is distinct from 'vet' then new.role := 'owner'; end if;
  return new;
end; $$;

-- แก้ผ่าน API ของผู้ใช้: สลับ owner <-> vet ได้ (สมัครด้วย Google ใช้) นอกนั้นคงค่าเดิม
-- ตั้งแอดมินทำได้จากหน้า super admin (service role) หรือ SQL Editor เท่านั้น
create or replace function public.guard_profile_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') and new.role is distinct from old.role
     and not (old.role in ('owner', 'vet') and new.role in ('owner', 'vet')) then
    new.role := old.role;
  end if;
  return new;
end; $$;

drop trigger if exists guard_profile_insert on public.profiles;
create trigger guard_profile_insert before insert on public.profiles
  for each row execute function public.guard_profile_insert();
drop trigger if exists guard_profile_update on public.profiles;
create trigger guard_profile_update before update on public.profiles
  for each row execute function public.guard_profile_update();


-- ------------------------------------------------------------
-- 2) สถานะยืนยันตัวตนหมอ — หมอทำได้อย่างเดียวคือส่งใหม่หลังถูกปฏิเสธ (rejected -> pending)
-- ------------------------------------------------------------
create or replace function public.guard_vet_verification()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user not in ('anon', 'authenticated') or public.is_admin_user() then return new; end if;

  if tg_op = 'INSERT' then
    new.is_verified := false; new.status := 'pending';
    new.reject_reason := null; new.verified_by := null; new.verified_at := null;
    return new;
  end if;

  new.is_verified := old.is_verified;
  new.verified_by := old.verified_by;
  new.verified_at := old.verified_at;
  if not (old.status = 'rejected' and new.status = 'pending') then
    new.status := old.status;
    new.reject_reason := old.reject_reason;
  end if;
  return new;
end; $$;

drop trigger if exists guard_vet_verification on public.vet_profiles;
create trigger guard_vet_verification before insert or update on public.vet_profiles
  for each row execute function public.guard_vet_verification();


-- ------------------------------------------------------------
-- 3) คลินิก — เพิ่มใหม่ต้องรออนุมัติเสมอ, แก้ไขผ่าน /api/clinic/update หรือคำขอแก้ไข
-- ------------------------------------------------------------
revoke update on public.clinics from anon, authenticated;

create or replace function public.guard_clinic_insert()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') and not public.is_admin_user() then
    new.status := 'pending'; new.reject_reason := null;
  end if;
  return new;
end; $$;

drop trigger if exists guard_clinic_insert on public.clinics;
create trigger guard_clinic_insert before insert on public.clinics
  for each row execute function public.guard_clinic_insert();

commit;

notify pgrst, 'reload schema';

-- ตรวจด้วยตา: มีแอดมินที่ไม่รู้จัก หรือหมอที่ยืนยันแล้วโดยไม่มีผู้อนุมัติหรือไม่
select 'แอดมิน: ' || p.role as "ประเภท", p.full_name as "ชื่อ", p.email as "อีเมล", p.created_at::date as "สมัครเมื่อ"
from public.profiles p where p.role in ('admin', 'super_admin')
union all
select 'หมอยืนยันแล้ว แต่ไม่มีชื่อผู้อนุมัติ', p.full_name, p.email, p.created_at::date
from public.vet_profiles v join public.profiles p on p.id = v.user_id
where v.is_verified and v.verified_by is null
order by 1, 4;
