-- ============================================================
-- FindTheVet — 2026-12-25
-- เปิดระบบนัดฝังเข็มตามบ้านกลับมา
--
-- • หมอตั้งค่าฝังเข็มเอง ขั้นต่ำ 2,000 บาท
-- • ค่าเดินทาง: ตามระยะทาง (50 + 8 บาท/กม. ไป-กลับ เหมือนเดิม) หรือเหมาเอง ขั้นต่ำ 500 บาท
-- • เปิดรับงานได้ต่อเมื่อแอดมินอนุมัติ "ทั้ง" หน้าสมุดบัญชี และใบ certificate ฝังเข็ม
-- • เลขบัญชีเห็นได้เฉพาะเจ้าของสัตว์ที่หมอรับงานแล้ว และเฉพาะบัญชีที่อนุมัติแล้ว
-- • เปลี่ยนสถานะนัด / ราคา ได้ผ่านฟังก์ชันในไฟล์นี้เท่านั้น (ยิง API แก้ตารางตรงไม่ได้)
--
-- รันทั้งไฟล์ครั้งเดียวก่อน deploy โค้ด — รันซ้ำได้
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1) ตั้งค่ารับงานตามบ้านของหมอ — แยกตารางจาก vet_profiles
--    เพราะ vet_profiles คนล็อกอินทุกคนอ่านได้ แต่เลขบัญชีห้ามหลุด
-- ------------------------------------------------------------
create table if not exists public.vet_home_visit (
  vet_id              uuid primary key references public.profiles(id) on delete cascade,
  fee                 numeric(10,2) not null default 2000 check (fee between 2000 and 100000),
  travel_mode         text not null default 'distance' check (travel_mode in ('distance', 'fixed')),
  travel_fixed_fee    numeric(10,2) check (travel_fixed_fee between 500 and 100000),
  is_accepting        boolean not null default false,

  bank_name           text,
  bank_account_no     text,
  bank_account_name   text,
  bank_doc_path       text,
  bank_status         text not null default 'none' check (bank_status in ('none', 'pending', 'approved', 'rejected')),
  bank_reject_reason  text,
  bank_reviewed_by    uuid references public.profiles(id) on delete set null,
  bank_reviewed_at    timestamptz,

  cert_doc_path       text,
  cert_status         text not null default 'none' check (cert_status in ('none', 'pending', 'approved', 'rejected')),
  cert_reject_reason  text,
  cert_reviewed_by    uuid references public.profiles(id) on delete set null,
  cert_reviewed_at    timestamptz,

  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint vet_home_visit_fixed_needs_fee check (travel_mode = 'distance' or travel_fixed_fee is not null)
);

alter table public.vet_home_visit enable row level security;
revoke all on public.vet_home_visit from anon, authenticated;
grant select on public.vet_home_visit to authenticated;

drop policy if exists vet_home_visit_select on public.vet_home_visit;
create policy vet_home_visit_select on public.vet_home_visit
  for select to authenticated using (vet_id = auth.uid() or public.is_admin_user());


-- ------------------------------------------------------------
-- 2) คอลัมน์เพิ่มใน appointments / bookings
-- ------------------------------------------------------------
alter table public.appointments
  add column if not exists quoted_fee          numeric(10,2),
  add column if not exists quoted_travel_fee   numeric(10,2),
  add column if not exists quoted_distance_km  numeric(10,2),
  add column if not exists decline_reason      text;

alter table public.appointments drop constraint if exists appointments_status_check;
alter table public.appointments add constraint appointments_status_check
  check (status in ('open', 'accepted', 'declined', 'completed', 'cancelled'));

alter table public.bookings
  add column if not exists deposit_slip_path      text,
  add column if not exists deposit_submitted_at   timestamptz,
  add column if not exists deposit_reject_reason  text;

alter table public.bookings drop constraint if exists bookings_status_check;
alter table public.bookings add constraint bookings_status_check
  check (status in ('pending_payment', 'deposit_submitted', 'confirmed', 'awaiting_confirmation', 'completed', 'cancelled'));


-- ------------------------------------------------------------
-- 3) สิทธิ์: อ่านได้เฉพาะคู่นัด + แอดมิน, เขียนผ่านฟังก์ชันเท่านั้น
--    (ของเดิมหมอทุกคนอ่านอาการ/ที่อยู่ของทุกนัดได้ และแก้ยอดเงินเองได้)
-- ------------------------------------------------------------
drop policy if exists appointments_insert        on public.appointments;
drop policy if exists appointments_update_owner  on public.appointments;
drop policy if exists appointments_update_vet    on public.appointments;
drop policy if exists appointments_select_vet    on public.appointments;
create policy appointments_select_vet on public.appointments
  for select to authenticated using (preferred_vet_id = auth.uid() or public.is_admin_user());

drop policy if exists bookings_insert on public.bookings;
drop policy if exists bookings_update on public.bookings;
drop policy if exists bookings_select_admin on public.bookings;
create policy bookings_select_admin on public.bookings
  for select to authenticated using (public.is_admin_user());

revoke insert, update, delete on public.appointments, public.bookings from anon, authenticated;

-- แชทของนัด: "ยอมรับเวลา" ต้องผ่าน accept_home_visit_time เท่านั้น
drop policy if exists apt_msg_insert on public.appointment_messages;
create policy apt_msg_insert on public.appointment_messages
  for insert to authenticated with check (
    sender_id = auth.uid()
    and type in ('text', 'time_proposal', 'time_rejected')
    and exists (
      select 1 from public.appointments a
      where a.id = appointment_messages.appointment_id
        and (a.owner_id = auth.uid() or a.preferred_vet_id = auth.uid())
    )
  );


-- ------------------------------------------------------------
-- 4) ที่เก็บเอกสารส่วนตัว (สมุดบัญชี / certificate / สลิป)
--    path = <user id>/<ชื่อไฟล์>  — เปิดดูผ่าน signed URL อายุสั้นเท่านั้น
-- ------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('private-docs', 'private-docs', false, 10485760, array['image/*', 'application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists private_docs_insert_own on storage.objects;
create policy private_docs_insert_own on storage.objects
  for insert to authenticated with check (
    bucket_id = 'private-docs' and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists private_docs_select on storage.objects;
create policy private_docs_select on storage.objects
  for select to authenticated using (
    bucket_id = 'private-docs' and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin_user()
      -- หมอเปิดดูสลิปมัดจำของงานตัวเอง
      or exists (
        select 1 from public.bookings b
        where b.deposit_slip_path = storage.objects.name and b.vet_id = auth.uid()
      )
    )
  );


-- ------------------------------------------------------------
-- 5) ฟังก์ชันภายใน (เรียกจาก browser ไม่ได้)
-- ------------------------------------------------------------
create or replace function public.hv_notify(p_user uuid, p_title text, p_body text, p_link text)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, title, body, link) values (p_user, p_title, p_body, p_link);
$$;

-- ระยะเส้นตรง (haversine) ปัด 1 ตำแหน่ง — สูตรเดียวกับ src/lib/distance.ts
create or replace function public.hv_distance_km(lat1 float8, lng1 float8, lat2 float8, lng2 float8)
returns numeric language sql immutable set search_path = '' as $$
  select round((6371 * 2 * asin(least(1, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  ))))::numeric, 1);
$$;

create or replace function public.hv_travel_fee(p_mode text, p_fixed numeric, p_km numeric)
returns numeric language sql immutable set search_path = '' as $$
  select case when p_mode = 'fixed' then p_fixed else round(50 + 8 * 2 * p_km) end;
$$;

-- เอกสารครบ + ยืนยันตัวตนแล้ว + มีพิกัด = มีสิทธิ์เปิดรับงาน
create or replace function public.hv_is_ready(p_vet uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.vet_home_visit h
    join public.vet_profiles v on v.user_id = h.vet_id
    where h.vet_id = p_vet
      and h.bank_status = 'approved' and h.cert_status = 'approved'
      and v.is_verified and v.location_lat is not null and v.location_lng is not null
  );
$$;

revoke all on function public.hv_notify(uuid, text, text, text)                 from public, anon, authenticated;
revoke all on function public.hv_distance_km(float8, float8, float8, float8)    from public, anon, authenticated;
revoke all on function public.hv_travel_fee(text, numeric, numeric)             from public, anon, authenticated;
revoke all on function public.hv_is_ready(uuid)                                 from public, anon, authenticated;


-- ------------------------------------------------------------
-- 6) ฝั่งหมอ — ตั้งค่า / ส่งเอกสาร
-- ------------------------------------------------------------
create or replace function public.save_home_visit_settings(p_fee numeric, p_travel_mode text, p_travel_fixed_fee numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_vet_user() then raise exception 'เฉพาะบัญชีสัตวแพทย์'; end if;
  if p_fee is null or p_fee < 2000 then raise exception 'ค่าฝังเข็มขั้นต่ำ 2,000 บาท'; end if;
  if p_travel_mode is null or p_travel_mode not in ('distance', 'fixed') then raise exception 'กรุณาเลือกวิธีคิดค่าเดินทาง'; end if;
  if p_travel_mode = 'fixed' and (p_travel_fixed_fee is null or p_travel_fixed_fee < 500) then
    raise exception 'ค่าเดินทางที่กำหนดเอง ขั้นต่ำ 500 บาท';
  end if;
  if p_fee > 100000 or p_travel_fixed_fee > 100000 then raise exception 'ราคาสูงเกินไป กรุณาตรวจสอบอีกครั้ง'; end if;

  insert into public.vet_home_visit (vet_id, fee, travel_mode, travel_fixed_fee)
  values (auth.uid(), round(p_fee), p_travel_mode, case when p_travel_mode = 'fixed' then round(p_travel_fixed_fee) end)
  on conflict (vet_id) do update
    set fee = excluded.fee, travel_mode = excluded.travel_mode,
        travel_fixed_fee = excluded.travel_fixed_fee, updated_at = now();
end; $$;

create or replace function public.set_home_visit_accepting(p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_on and not public.hv_is_ready(auth.uid()) then
    raise exception 'เปิดรับงานได้หลังแอดมินอนุมัติบัญชีและใบ certificate แล้ว';
  end if;
  update public.vet_home_visit set is_accepting = p_on, updated_at = now() where vet_id = auth.uid();
end; $$;

create or replace function public.submit_home_visit_bank(p_bank_name text, p_account_no text, p_account_name text, p_doc_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_no text := regexp_replace(coalesce(p_account_no, ''), '\D', '', 'g');
begin
  if not public.is_vet_user() then raise exception 'เฉพาะบัญชีสัตวแพทย์'; end if;
  if coalesce(trim(p_bank_name), '') = '' or coalesce(trim(p_account_name), '') = '' then raise exception 'กรุณากรอกข้อมูลบัญชีให้ครบ'; end if;
  if length(v_no) not between 10 and 15 then raise exception 'เลขบัญชีไม่ถูกต้อง'; end if;
  if p_doc_path is null or p_doc_path not like auth.uid()::text || '/%' then raise exception 'กรุณาแนบรูปหน้าสมุดบัญชี'; end if;
  -- ต้องแนบรูปใหม่ทุกครั้งที่แก้ — แอดมินอนุมัติโดยอ้างอิง path ของรูป
  if exists (select 1 from public.vet_home_visit where vet_id = auth.uid() and bank_doc_path = p_doc_path) then
    raise exception 'กรุณาแนบรูปหน้าสมุดบัญชีใหม่';
  end if;

  insert into public.vet_home_visit (vet_id, bank_name, bank_account_no, bank_account_name, bank_doc_path, bank_status)
  values (auth.uid(), trim(p_bank_name), v_no, trim(p_account_name), p_doc_path, 'pending')
  on conflict (vet_id) do update
    set bank_name = excluded.bank_name, bank_account_no = excluded.bank_account_no,
        bank_account_name = excluded.bank_account_name, bank_doc_path = excluded.bank_doc_path,
        bank_status = 'pending', bank_reject_reason = null, bank_reviewed_by = null, bank_reviewed_at = null,
        updated_at = now();

  insert into public.notifications (user_id, title, body, link)
  select id, 'หมอส่งบัญชีธนาคารรอตรวจ', trim(p_account_name), '/admin/verify'
  from public.profiles where role in ('admin', 'super_admin');
end; $$;

create or replace function public.submit_home_visit_cert(p_doc_path text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_vet_user() then raise exception 'เฉพาะบัญชีสัตวแพทย์'; end if;
  if p_doc_path is null or p_doc_path not like auth.uid()::text || '/%' then raise exception 'กรุณาแนบใบ certificate'; end if;
  if exists (select 1 from public.vet_home_visit where vet_id = auth.uid() and cert_doc_path = p_doc_path) then
    raise exception 'กรุณาแนบไฟล์ใหม่';
  end if;

  insert into public.vet_home_visit (vet_id, cert_doc_path, cert_status)
  values (auth.uid(), p_doc_path, 'pending')
  on conflict (vet_id) do update
    set cert_doc_path = excluded.cert_doc_path, cert_status = 'pending', cert_reject_reason = null,
        cert_reviewed_by = null, cert_reviewed_at = null, updated_at = now();

  insert into public.notifications (user_id, title, body, link)
  select a.id, 'หมอส่งใบ certificate ฝังเข็มรอตรวจ', (select full_name from public.profiles where id = auth.uid()), '/admin/verify'
  from public.profiles a where a.role in ('admin', 'super_admin');
end; $$;


-- ------------------------------------------------------------
-- 7) แอดมินอนุมัติเอกสาร
--    p_doc_path = รูปที่แอดมินเปิดดูจริง กันกรณีหมอเปลี่ยนบัญชีระหว่างที่กำลังตรวจ
-- ------------------------------------------------------------
create or replace function public.admin_decide_home_visit_doc(p_vet_id uuid, p_kind text, p_doc_path text, p_approve boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_status text := case when p_approve then 'approved' else 'rejected' end;
        v_reason text := nullif(trim(coalesce(p_reason, '')), '');
        v_label  text := case when p_kind = 'bank' then 'บัญชีธนาคาร' else 'ใบ certificate ฝังเข็ม' end;
begin
  if not public.is_admin_user() then raise exception 'not authorized'; end if;
  if p_approve is null then raise exception 'invalid decision'; end if;
  if not p_approve and v_reason is null then raise exception 'กรุณาระบุเหตุผล'; end if;

  if p_kind = 'bank' then
    update public.vet_home_visit
       set bank_status = v_status, bank_reject_reason = case when p_approve then null else v_reason end,
           bank_reviewed_by = auth.uid(), bank_reviewed_at = now(), updated_at = now()
     where vet_id = p_vet_id and bank_doc_path = p_doc_path and bank_status = 'pending';
  elsif p_kind = 'cert' then
    update public.vet_home_visit
       set cert_status = v_status, cert_reject_reason = case when p_approve then null else v_reason end,
           cert_reviewed_by = auth.uid(), cert_reviewed_at = now(), updated_at = now()
     where vet_id = p_vet_id and cert_doc_path = p_doc_path and cert_status = 'pending';
  else
    raise exception 'invalid kind';
  end if;
  if not found then raise exception 'เอกสารนี้ถูกตรวจไปแล้วหรือหมอส่งใหม่ กรุณาโหลดหน้าใหม่'; end if;

  insert into public.audit_logs (actor_id, action, entity, entity_id, meta)
  values (auth.uid(), 'home_visit_' || p_kind || '.' || v_status, 'vet_home_visit', p_vet_id::text,
          jsonb_build_object('doc_path', p_doc_path, 'reason', v_reason));

  perform public.hv_notify(p_vet_id,
    case when p_approve then '✅ อนุมัติ' || v_label || 'แล้ว' else '❌ ' || v_label || 'ไม่ผ่าน' end,
    v_reason, '/vet/home-visit');
end; $$;


-- ------------------------------------------------------------
-- 8) รายชื่อหมอที่รับงานตามบ้าน + ราคา
--    ส่งพิกัดบ้านมา (ต้องล็อกอิน) จะได้ระยะทางกับค่าเดินทางของหมอแต่ละคน
-- ------------------------------------------------------------
create or replace function public.get_home_visit_vets(p_lat float8 default null, p_lng float8 default null)
returns table (vet_id uuid, title text, full_name text, avatar_url text, location_name text,
               fee numeric, travel_mode text, travel_fixed_fee numeric, distance_km numeric, travel_fee numeric)
language sql stable security definer set search_path = '' as $$
  select h.vet_id, v.title, p.full_name, p.avatar_url, v.location_name,
         h.fee, h.travel_mode, h.travel_fixed_fee, d.km,
         case when h.travel_mode = 'fixed' then h.travel_fixed_fee else public.hv_travel_fee(h.travel_mode, h.travel_fixed_fee, d.km) end
  from public.vet_home_visit h
  join public.vet_profiles v on v.user_id = h.vet_id
  join public.profiles p on p.id = h.vet_id
  cross join lateral (
    select case when auth.uid() is not null and p_lat is not null and p_lng is not null
                then public.hv_distance_km(v.location_lat, v.location_lng, p_lat, p_lng) end as km
  ) d
  where h.is_accepting and public.hv_is_ready(h.vet_id) and not v.is_hidden
  order by d.km nulls last, h.fee
$$;


-- ------------------------------------------------------------
-- 9) เจ้าของสัตว์ส่งคำขอ — ราคาคิดฝั่ง DB และล็อกไว้กับคำขอ
-- ------------------------------------------------------------
create or replace function public.create_home_visit_request(
  p_vet_id uuid, p_pet_id uuid, p_pet_name text, p_pet_type text, p_pet_age text, p_pet_photo_url text,
  p_symptoms text, p_had_before boolean, p_session_number int, p_datetime timestamptz,
  p_lat float8, p_lng float8, p_address text, p_expected_total numeric)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; h public.vet_home_visit; v_lat float8; v_lng float8; v_km numeric; v_travel numeric;
begin
  if auth.uid() is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  if p_vet_id = auth.uid() then raise exception 'นัดตัวเองไม่ได้'; end if;
  if coalesce(trim(p_pet_name), '') = '' or coalesce(trim(p_symptoms), '') = '' or coalesce(trim(p_address), '') = ''
     or p_lat is null or p_lng is null or p_datetime is null then raise exception 'กรุณากรอกข้อมูลให้ครบ'; end if;
  if p_datetime < now() then raise exception 'กรุณาเลือกวันเวลาในอนาคต'; end if;
  if p_pet_id is not null and not exists (select 1 from public.pets where id = p_pet_id and owner_id = auth.uid()) then
    raise exception 'ไม่พบสัตว์เลี้ยง';
  end if;

  select x.* into h from public.vet_home_visit x join public.vet_profiles v on v.user_id = x.vet_id
   where x.vet_id = p_vet_id and x.is_accepting and public.hv_is_ready(x.vet_id) and not v.is_hidden;
  if not found then raise exception 'หมอท่านนี้ปิดรับงานอยู่ กรุณาเลือกหมอท่านอื่น'; end if;

  select location_lat, location_lng into v_lat, v_lng from public.vet_profiles where user_id = p_vet_id;
  v_km := public.hv_distance_km(v_lat, v_lng, p_lat, p_lng);
  v_travel := public.hv_travel_fee(h.travel_mode, h.travel_fixed_fee, v_km);
  if p_expected_total is distinct from h.fee + v_travel then raise exception 'ราคาเปลี่ยนแล้ว กรุณาตรวจสอบราคาอีกครั้ง'; end if;

  insert into public.appointments (owner_id, pet_id, pet_name, pet_type, pet_age, pet_photo_url, symptoms,
      had_acupuncture_before, session_number, preferred_datetime, location_lat, location_lng, location_address,
      preferred_vet_id, quoted_fee, quoted_travel_fee, quoted_distance_km)
  values (auth.uid(), p_pet_id, trim(p_pet_name), p_pet_type, nullif(trim(p_pet_age), ''), p_pet_photo_url, trim(p_symptoms),
      coalesce(p_had_before, false), greatest(coalesce(p_session_number, 1), 1), p_datetime, p_lat, p_lng, trim(p_address),
      p_vet_id, h.fee, v_travel, v_km)
  returning id into v_id;

  perform public.hv_notify(p_vet_id, '🐾 คำขอนัดฝังเข็มใหม่', trim(p_pet_name) || ' · ' || left(trim(p_symptoms), 80), '/vet/dashboard');
  return v_id;
end; $$;


-- ------------------------------------------------------------
-- 10) หมอรับ / ไม่รับงาน
-- ------------------------------------------------------------
create or replace function public.respond_home_visit(p_appointment_id uuid, p_accept boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.appointments; v_total numeric;
begin
  if p_accept is null then raise exception 'invalid decision'; end if;
  select * into a from public.appointments where id = p_appointment_id and preferred_vet_id = auth.uid() for update;
  if not found then raise exception 'ไม่พบคำขอนี้'; end if;
  if a.status <> 'open' or a.quoted_fee is null then raise exception 'คำขอนี้ถูกดำเนินการไปแล้ว'; end if;

  if not p_accept then
    update public.appointments set status = 'declined', decline_reason = nullif(trim(coalesce(p_reason, '')), '') where id = a.id;
    perform public.hv_notify(a.owner_id, 'หมอไม่สะดวกรับงานนี้',
      a.pet_name || coalesce(' — ' || nullif(trim(coalesce(p_reason, '')), ''), '') || ' ลองเลือกหมอท่านอื่นได้เลย', '/owner/dashboard');
    return;
  end if;

  if not public.hv_is_ready(auth.uid()) then raise exception 'บัญชีหรือใบ certificate ยังไม่ผ่านการอนุมัติ'; end if;
  if a.preferred_datetime < now() then raise exception 'เลยเวลานัดแล้ว กรุณาเสนอเวลาใหม่ในแชทก่อน'; end if;

  v_total := a.quoted_fee + a.quoted_travel_fee;
  insert into public.bookings (appointment_id, vet_id, acupuncture_fee, travel_fee, distance_km, total_fee, deposit_amount)
  values (a.id, auth.uid(), a.quoted_fee, a.quoted_travel_fee, a.quoted_distance_km, v_total, round(v_total / 2));
  update public.appointments set status = 'accepted' where id = a.id;
  perform public.hv_notify(a.owner_id, '✅ หมอรับงานแล้ว', a.pet_name || ' — โอนมัดจำเพื่อยืนยันนัด', '/owner/dashboard');
end; $$;


-- ------------------------------------------------------------
-- 11) มัดจำ: เจ้าของดูเลขบัญชี → ส่งสลิป → หมอยืนยันว่าได้รับเงิน
-- ------------------------------------------------------------
create or replace function public.get_home_visit_bank(p_booking_id uuid)
returns table (bank_name text, bank_account_no text, bank_account_name text)
language sql stable security definer set search_path = '' as $$
  select h.bank_name, h.bank_account_no, h.bank_account_name
  from public.bookings b
  join public.appointments a on a.id = b.appointment_id
  join public.vet_home_visit h on h.vet_id = b.vet_id
  where b.id = p_booking_id and a.owner_id = auth.uid()
    and b.status in ('pending_payment', 'deposit_submitted', 'confirmed', 'awaiting_confirmation')
    and h.bank_status = 'approved'
$$;

create or replace function public.submit_home_visit_slip(p_booking_id uuid, p_slip_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare b public.bookings; a public.appointments;
begin
  select * into b from public.bookings where id = p_booking_id for update;
  select * into a from public.appointments where id = b.appointment_id and owner_id = auth.uid();
  if not found then raise exception 'ไม่พบนัดนี้'; end if;
  if b.status <> 'pending_payment' then raise exception 'ส่งสลิปไปแล้ว หรือนัดนี้ถูกยกเลิก'; end if;
  if p_slip_path is null or p_slip_path not like auth.uid()::text || '/%' then raise exception 'กรุณาแนบสลิป'; end if;
  update public.bookings set status = 'deposit_submitted', deposit_slip_path = p_slip_path,
         deposit_submitted_at = now(), deposit_reject_reason = null where id = b.id;
  perform public.hv_notify(b.vet_id, '💰 เจ้าของส่งสลิปมัดจำแล้ว', a.pet_name || ' — ตรวจยอดเงินแล้วกดยืนยัน', '/vet/dashboard');
end; $$;

create or replace function public.confirm_home_visit_deposit(p_booking_id uuid, p_received boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare b public.bookings; a public.appointments;
begin
  if p_received is null then raise exception 'invalid decision'; end if;
  select * into b from public.bookings where id = p_booking_id and vet_id = auth.uid() for update;
  if not found then raise exception 'ไม่พบงานนี้'; end if;
  if b.status <> 'deposit_submitted' then raise exception 'สถานะเปลี่ยนไปแล้ว กรุณาโหลดหน้าใหม่'; end if;
  select * into a from public.appointments where id = b.appointment_id;
  if p_received then
    update public.bookings set status = 'confirmed', deposit_paid = true, deposit_paid_at = now() where id = b.id;
    perform public.hv_notify(a.owner_id, '✅ ยืนยันนัดแล้ว', a.pet_name || ' — หมอได้รับมัดจำแล้ว', '/owner/dashboard');
  else
    if nullif(trim(coalesce(p_reason, '')), '') is null then raise exception 'กรุณาระบุเหตุผล'; end if;
    update public.bookings set status = 'pending_payment', deposit_reject_reason = trim(p_reason) where id = b.id;
    perform public.hv_notify(a.owner_id, 'หมอยังไม่ได้รับมัดจำ', a.pet_name || ' — ' || trim(p_reason), '/owner/dashboard');
  end if;
end; $$;


-- ------------------------------------------------------------
-- 12) ปิดงาน: หมอกดรักษาเสร็จ → เจ้าของยืนยัน + ชำระส่วนที่เหลือ
-- ------------------------------------------------------------
create or replace function public.finish_home_visit(p_booking_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare b public.bookings; a public.appointments;
begin
  select * into b from public.bookings where id = p_booking_id and vet_id = auth.uid() for update;
  if not found then raise exception 'ไม่พบงานนี้'; end if;
  if b.status <> 'confirmed' then raise exception 'สถานะเปลี่ยนไปแล้ว กรุณาโหลดหน้าใหม่'; end if;
  select * into a from public.appointments where id = b.appointment_id;
  update public.bookings set status = 'awaiting_confirmation' where id = b.id;
  perform public.hv_notify(a.owner_id, 'รักษาเสร็จแล้ว', a.pet_name || ' — กรุณายืนยันและชำระส่วนที่เหลือ', '/owner/dashboard');
end; $$;

create or replace function public.complete_home_visit(p_booking_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare b public.bookings; a public.appointments;
begin
  select * into b from public.bookings where id = p_booking_id for update;
  select * into a from public.appointments where id = b.appointment_id and owner_id = auth.uid();
  if not found then raise exception 'ไม่พบนัดนี้'; end if;
  if b.status <> 'awaiting_confirmation' then raise exception 'สถานะเปลี่ยนไปแล้ว กรุณาโหลดหน้าใหม่'; end if;
  -- เงินโอนตรงเข้าบัญชีหมอ ระบบไม่ได้หักค่าธรรมเนียม
  update public.bookings set status = 'completed', remaining_paid = true, remaining_paid_at = now(),
         platform_fee = 0, vet_payout = total_fee where id = b.id;
  update public.appointments set status = 'completed' where id = a.id;
  perform public.hv_notify(b.vet_id, '🎉 ปิดงานเรียบร้อย', a.pet_name || ' — เจ้าของยืนยันและแจ้งว่าชำระครบแล้ว', '/vet/history');
end; $$;


-- ------------------------------------------------------------
-- 13) ยกเลิก — เจ้าของยกเลิกหลังโอนมัดจำ: มัดจำเป็นของหมอ / หมอยกเลิก: หมอต้องโอนคืนเต็มจำนวน
-- ------------------------------------------------------------
create or replace function public.cancel_home_visit(p_appointment_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.appointments; b public.bookings; v_by text; v_paid boolean;
begin
  select * into a from public.appointments where id = p_appointment_id for update;
  v_by := case when a.owner_id = auth.uid() then 'owner' when a.preferred_vet_id = auth.uid() then 'vet' end;
  if v_by is null then raise exception 'ไม่พบนัดนี้'; end if;
  select * into b from public.bookings where appointment_id = a.id for update;

  if not found then
    if v_by <> 'owner' or a.status <> 'open' then raise exception 'ยกเลิกไม่ได้แล้ว'; end if;
    update public.appointments set status = 'cancelled' where id = a.id;
    if a.preferred_vet_id is not null then
      perform public.hv_notify(a.preferred_vet_id, 'เจ้าของยกเลิกคำขอ', a.pet_name, '/vet/dashboard');
    end if;
    return;
  end if;

  if b.status not in ('pending_payment', 'deposit_submitted', 'confirmed') then raise exception 'ยกเลิกไม่ได้แล้ว'; end if;
  v_paid := b.status in ('deposit_submitted', 'confirmed');
  update public.bookings set status = 'cancelled', cancelled_by = v_by, cancelled_at = now(), platform_fee = 0,
         vet_payout = case when v_by = 'owner' and b.deposit_paid then b.deposit_amount else 0 end where id = b.id;
  update public.appointments set status = 'cancelled' where id = a.id;

  if v_by = 'owner' then
    perform public.hv_notify(b.vet_id, '❌ เจ้าของยกเลิกนัด', a.pet_name, '/vet/history');
  else
    perform public.hv_notify(a.owner_id, '❌ หมอยกเลิกนัด',
      a.pet_name || case when v_paid then ' — หมอต้องโอนมัดจำคืนให้คุณเต็มจำนวน' else '' end, '/owner/dashboard');
  end if;
end; $$;


-- ------------------------------------------------------------
-- 14) ยอมรับเวลาใหม่ที่หมอเสนอในแชท / เบอร์ติดต่อของคู่นัด
-- ------------------------------------------------------------
create or replace function public.accept_home_visit_time(p_message_id uuid)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare m public.appointment_messages; a public.appointments;
begin
  select * into m from public.appointment_messages where id = p_message_id and type = 'time_proposal';
  select * into a from public.appointments where id = m.appointment_id and owner_id = auth.uid() for update;
  if not found or m.sender_id is distinct from a.preferred_vet_id or m.proposed_datetime is null then raise exception 'ไม่พบข้อเสนอนี้'; end if;
  if a.status not in ('open', 'accepted') then raise exception 'นัดนี้ปิดไปแล้ว'; end if;
  if m.proposed_datetime < now() then raise exception 'เวลาที่เสนอผ่านไปแล้ว'; end if;
  update public.appointments set preferred_datetime = m.proposed_datetime, proposed_datetime = m.proposed_datetime where id = a.id;
  insert into public.appointment_messages (appointment_id, sender_id, content, type)
  values (a.id, auth.uid(), '✅ ยอมรับเวลาใหม่: ' || to_char(m.proposed_datetime at time zone 'Asia/Bangkok', 'DD/MM/YYYY HH24:MI') || ' น.', 'time_accepted');
  perform public.hv_notify(a.preferred_vet_id, 'เจ้าของยอมรับเวลาใหม่', a.pet_name, '/vet/dashboard');
  return m.proposed_datetime;
end; $$;

-- เบอร์ของอีกฝ่าย เฉพาะนัดที่ยืนยันมัดจำแล้วและยังไม่ปิดงาน (เบอร์หมอตามสวิตช์ show_phone)
create or replace function public.get_home_visit_contacts()
returns table (appointment_id uuid, phone text)
language sql stable security definer set search_path = '' as $$
  select a.id, case when b.vet_id = auth.uid() then o.phone when v.show_phone then d.phone end
  from public.bookings b
  join public.appointments a on a.id = b.appointment_id
  join public.profiles o on o.id = a.owner_id
  join public.profiles d on d.id = b.vet_id
  left join public.vet_profiles v on v.user_id = b.vet_id
  where auth.uid() in (b.vet_id, a.owner_id) and b.status in ('confirmed', 'awaiting_confirmation')
$$;


-- ------------------------------------------------------------
-- 15) สิทธิ์เรียกฟังก์ชัน — Supabase แจก execute ให้ anon อัตโนมัติ ต้องถอนทีละตัว
-- ------------------------------------------------------------
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in (
      'save_home_visit_settings', 'set_home_visit_accepting', 'submit_home_visit_bank', 'submit_home_visit_cert',
      'admin_decide_home_visit_doc', 'get_home_visit_vets', 'create_home_visit_request', 'respond_home_visit',
      'get_home_visit_bank', 'submit_home_visit_slip', 'confirm_home_visit_deposit', 'finish_home_visit',
      'complete_home_visit', 'cancel_home_visit', 'accept_home_visit_time', 'get_home_visit_contacts')
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
-- ราคาบนหน้าโปรไฟล์หมอ คนที่ยังไม่ล็อกอินก็เห็นได้ (ไม่มีข้อมูลบัญชีในนี้)
grant execute on function public.get_home_visit_vets(float8, float8) to anon;

commit;

notify pgrst, 'reload schema';
