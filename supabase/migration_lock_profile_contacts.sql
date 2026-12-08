-- ============================================================
-- FindTheVet — 2026-12-08
-- ปิดช่องโหว่: ผู้ใช้ที่ล็อกอินแล้ว (สมัครบัญชีเจ้าของก็ได้) ยิง API อ่าน
-- profiles.phone / line_id / facebook_url / address / telegram_chat_id
-- ของ "คนอื่น" ได้ ถึงหมอจะปิดสวิตช์โชว์เบอร์ไว้ก็ตาม (RLS คุมได้แค่ทีละแถว)
--
-- วิธีปิด: สิทธิ์ระดับคอลัมน์ — authenticated อ่านตาราง profiles ได้เฉพาะ
-- คอลัมน์ที่ไม่ใช่ช่องทางติดต่อ ส่วนช่องทางติดต่อต้องผ่านฟังก์ชันด้านล่าง
-- ซึ่งคุมว่าใครเห็นอะไร:
--   • get_my_contact()            — ของตัวเองเท่านั้น
--   • get_vet_contacts(ids)       — ของหมอ ตามสวิตช์ show_phone/line/facebook
--   • search_owners_for_vet(q)    — หมอค้นเจ้าของสัตว์ใน OPD ได้เบอร์แบบปิดบางส่วน
--   • admin_get_contacts(ids)     — แอดมินเท่านั้น
-- telegram_chat_id ของคนอื่น อ่านฝั่งเซิร์ฟเวอร์เท่านั้น (/api/notify ใช้ service role)
--
-- ยังไม่ล็อก: email (หน้าแอดมิน 7 จุดอ่านอยู่) — ทำแยกทีหลังผ่านฟังก์ชันแอดมิน
--
-- ลำดับ (กันเว็บพังระหว่าง deploy):
--   STEP 1 — รันก่อน push โค้ด (โค้ดเก่ายังทำงานได้ตามปกติ)
--   STEP 2 — รันหลังโค้ดใหม่ขึ้น Vercel แล้ว (โค้ดเก่าที่ select('*') จะ error ถ้ารันก่อน)
-- ============================================================

-- ============================================================
-- STEP 1 — ฟังก์ชัน
-- ============================================================

create or replace function public.get_my_contact()
returns table (phone text, line_id text, facebook_url text, address text, telegram_chat_id text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.phone, p.line_id, p.facebook_url, p.address, p.telegram_chat_id
  from public.profiles p
  where p.id = auth.uid()
$$;

revoke all on function public.get_my_contact() from public;
grant execute on function public.get_my_contact() to authenticated;


create or replace function public.get_vet_contacts(p_ids uuid[])
returns table (user_id uuid, phone text, line_id text, facebook_url text)
language sql
stable
security definer
set search_path = ''
as $$
  select v.user_id,
         case when v.show_phone    then p.phone        end,
         case when v.show_line     then p.line_id      end,
         case when v.show_facebook then p.facebook_url end
  from public.vet_profiles v
  join public.profiles p on p.id = v.user_id
  where v.user_id = any (p_ids)
$$;

revoke all on function public.get_vet_contacts(uuid[]) from public;
grant execute on function public.get_vet_contacts(uuid[]) to authenticated;


-- หมอค้นหาเจ้าของสัตว์เพื่อผูกเคส OPD — เห็นแค่ 4 ตัวท้ายของเบอร์ไว้แยกคนชื่อซ้ำ
create or replace function public.search_owners_for_vet(p_query text)
returns table (id uuid, full_name text, phone_hint text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  q text := trim(coalesce(p_query, ''));
begin
  if not public.is_vet_user() or length(q) < 2 then
    return;
  end if;
  return query
    select p.id, p.full_name,
           case when length(regexp_replace(coalesce(p.phone, ''), '\D', '', 'g')) >= 4
                then 'xxx-xxx-' || right(regexp_replace(p.phone, '\D', '', 'g'), 4)
           end
    from public.profiles p
    where p.role = 'owner'
      and p.full_name ilike '%' || replace(replace(q, '%', '\%'), '_', '\_') || '%'
    order by p.full_name
    limit 8;
end;
$$;

revoke all on function public.search_owners_for_vet(text) from public;
grant execute on function public.search_owners_for_vet(text) to authenticated;


-- แอดมินดูช่องทางติดต่อของใครก็ได้ (หน้า dashboard / ตรวจคลินิก)
create or replace function public.admin_get_contacts(p_ids uuid[])
returns table (id uuid, phone text, line_id text, facebook_url text, address text, telegram_chat_id text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin_user() then
    return;
  end if;
  return query
    select p.id, p.phone, p.line_id, p.facebook_url, p.address, p.telegram_chat_id
    from public.profiles p
    where p.id = any (p_ids);
end;
$$;

revoke all on function public.admin_get_contacts(uuid[]) from public;
grant execute on function public.admin_get_contacts(uuid[]) to authenticated;


-- ============================================================
-- STEP 2 — ล็อกคอลัมน์ (รันหลังโค้ดใหม่ขึ้นแล้วเท่านั้น)
-- ============================================================
-- anon เหลือแค่ id, role (ดูด้านล่าง)
-- (service_role ไม่โดน — /api/notify, cron และ audit ยังอ่านได้ครบ)
revoke select on public.profiles from anon, authenticated;
grant select (id, role, full_name, avatar_url, created_at, email, provider)
  on public.profiles to authenticated;
-- policy ของ clinics / specialty_types ฯลฯ มี subquery อ่าน profiles.id / role
-- ถ้า anon ไม่มีสิทธิ์สองคอลัมน์นี้ หน้าคลินิกแบบไม่ล็อกอินจะ permission denied
-- (anon ไม่มี policy อ่านแถวใน profiles อยู่แล้ว จึงไม่เห็นข้อมูลใครเลย)
grant select (id, role) on public.profiles to anon;

-- Supabase แจก EXECUTE ให้ anon อัตโนมัติ (default privileges) — revoke from public
-- ใน STEP 1 ถอนไม่ออก ต้องถอนจาก anon ตรงๆ (พบ 2026-12-08: anon เรียกได้ 200)
revoke execute on function public.get_my_contact() from anon;
revoke execute on function public.get_vet_contacts(uuid[]) from anon;
revoke execute on function public.search_owners_for_vet(text) from anon;
revoke execute on function public.admin_get_contacts(uuid[]) from anon;

-- ยืนยันหลังรัน (ด้วย JWT ของผู้ใช้ทั่วไป):
--   GET /rest/v1/profiles?select=phone      → 42501 permission denied
--   GET /rest/v1/profiles?select=id,full_name → ได้ตามปกติ


-- ============================================================
-- 2026-12-08 รอบ 2 — ล็อก email ด้วย
-- STEP 3 — รันก่อน push โค้ดที่เรียก admin_get_emails
-- ============================================================
create or replace function public.admin_get_emails(p_ids uuid[])
returns table (id uuid, email text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin_user() then
    return;
  end if;
  return query
    select p.id, p.email from public.profiles p where p.id = any (p_ids);
end;
$$;

revoke all on function public.admin_get_emails(uuid[]) from public;
revoke execute on function public.admin_get_emails(uuid[]) from anon;
grant execute on function public.admin_get_emails(uuid[]) to authenticated;

-- ============================================================
-- STEP 4 — รันหลังโค้ดใหม่ขึ้น Vercel แล้ว
-- ============================================================
revoke select (email) on public.profiles from authenticated;
