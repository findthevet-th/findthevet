-- ============================================================
-- FindTheVet — 2026-12-08
-- ให้คนที่ยังไม่ล็อกอิน (และ Google) เห็นรายชื่อ/โปรไฟล์หมอได้
-- โดยไม่เปิดตาราง profiles / vet_profiles กลับไปให้ anon อ่านตรง
--
-- ฟังก์ชันสองตัวนี้ส่งออกเฉพาะคอลัมน์ที่ตั้งใจให้เป็นสาธารณะ และ
-- ช่องทางติดต่อ (เบอร์ / LINE / Facebook) จะออกมาก็ต่อเมื่อหมอเปิดสวิตช์ไว้
-- ไม่มี email, address, telegram_chat_id, license_doc_url ออกไปเด็ดขาด
--
-- รันก่อน deploy โค้ดที่เรียก rpc('get_public_vets') / rpc('get_public_vet')
-- ============================================================

-- migration_vet_hide.sql (2026-09-10) ไม่เคยถูกรันบน prod — พบตอนรันไฟล์นี้ 2026-12-08
-- (column vet_profiles.is_hidden does not exist) ใส่ไว้ตรงนี้ด้วยเพื่อให้ไฟล์นี้รันจบในตัว
alter table public.vet_profiles
  add column if not exists is_hidden boolean not null default false;

comment on column public.vet_profiles.is_hidden is
  'true = ซ่อนโปรไฟล์จากหน้าค้นหาหมอสาธารณะชั่วคราว (ข้อมูลยังอยู่ครบ)';

-- รายชื่อหมอสำหรับหน้าค้นหา (เฉพาะที่ยืนยันแล้วและไม่ได้ซ่อนโปรไฟล์)
create or replace function public.get_public_vets()
returns table (
  user_id uuid,
  title text,
  full_name text,
  full_name_en text,
  avatar_url text,
  license_number text,
  additional_education text[],
  is_available boolean,
  location_name text,
  specialty_ids uuid[]
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    v.user_id,
    v.title,
    p.full_name,
    v.full_name_en,
    p.avatar_url,
    v.license_number,
    coalesce(v.additional_education, '{}'),
    v.is_available,
    v.location_name,
    coalesce(
      (select array_agg(s.specialty_type_id)
         from public.vet_specialties s
        where s.vet_id = v.user_id),
      '{}'
    )
  from public.vet_profiles v
  join public.profiles p on p.id = v.user_id
  where v.is_verified
    and not v.is_hidden
  order by v.is_available desc nulls last, p.full_name
$$;

revoke all on function public.get_public_vets() from public;
grant execute on function public.get_public_vets() to anon, authenticated;


-- โปรไฟล์หมอหนึ่งคน
-- • คนที่ยังไม่ล็อกอินเห็นเฉพาะหมอที่ยืนยันแล้ว (คนล็อกอินเห็นเหมือนเดิม)
-- • หมอที่ซ่อนโปรไฟล์ → ส่งกลับแค่ {hidden: true} ยกเว้นเจ้าของโปรไฟล์เอง
-- • ไม่พบ → null
create or replace function public.get_public_vet(p_vet_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when v.is_hidden and v.user_id is distinct from auth.uid()
      then jsonb_build_object('user_id', v.user_id, 'hidden', true)
    else jsonb_build_object(
      'user_id',              v.user_id,
      'hidden',               false,
      'title',                v.title,
      'full_name',            p.full_name,
      'full_name_en',         v.full_name_en,
      'avatar_url',           p.avatar_url,
      'bio',                  v.bio,
      'license_number',       v.license_number,
      'additional_education', coalesce(v.additional_education, '{}'),
      'is_available',         v.is_available,
      'location_name',        v.location_name,
      'allow_chat',           v.allow_chat,
      'phone',                case when v.show_phone    then p.phone        end,
      'line_id',              case when v.show_line     then p.line_id      end,
      'facebook_url',         case when v.show_facebook then p.facebook_url end,
      'specialties', coalesce(
        (select jsonb_agg(jsonb_build_object('id', t.id, 'name_th', t.name_th, 'name_en', t.name_en)
                          order by t.name_th)
           from public.vet_specialties s
           join public.specialty_types t on t.id = s.specialty_type_id
          where s.vet_id = v.user_id),
        '[]'::jsonb
      )
    )
  end
  from public.vet_profiles v
  join public.profiles p on p.id = v.user_id
  where v.user_id = p_vet_id
    and (v.is_verified or auth.uid() is not null)
$$;

revoke all on function public.get_public_vet(uuid) from public;
grant execute on function public.get_public_vet(uuid) to anon, authenticated;
