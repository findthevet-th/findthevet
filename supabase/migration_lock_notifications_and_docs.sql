-- ============================================================
-- FindTheVet — 2026-12-25
-- 1) แจ้งเตือน: ผู้ใช้ทั่วไปเขียนข้อความเข้ากล่องคนอื่นเองไม่ได้
--    ข้อความแชทใหม่ / คำขอเชื่อมสัตว์เลี้ยง ให้ฐานข้อมูลสร้างแจ้งเตือนให้
-- 2) ไฟล์ใบอนุญาต: ปิดการไล่ดูรายชื่อไฟล์ใน clinic-docs
--
-- รันซ้ำได้
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1) แจ้งเตือน
-- ------------------------------------------------------------
do $$
declare p record;
begin
  for p in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'notifications' and cmd in ('INSERT', 'ALL')
  loop
    execute format('drop policy %I on public.notifications', p.policyname);
  end loop;
end $$;

create policy notifications_insert_admin on public.notifications
  for insert to authenticated with check (public.is_admin_user());
revoke insert on public.notifications from anon;

-- Telegram ส่งต่อได้เฉพาะแจ้งเตือนที่ระบบสร้าง และแต่ละอันส่งครั้งเดียว
alter table public.notifications add column if not exists telegram_sent_at timestamptz;

create or replace function public.notify_direct_message()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_to uuid; v_name text;
begin
  select case when c.user_a = new.sender_id then c.user_b else c.user_a end into v_to
  from public.conversations c where c.id = new.conversation_id;
  select full_name into v_name from public.profiles where id = new.sender_id;
  insert into public.notifications (user_id, title, body, link)
  values (v_to, 'ข้อความใหม่จาก ' || left(coalesce(v_name, 'ผู้ใช้'), 60),
          case when length(new.content) > 60 then left(new.content, 60) || '...' else new.content end,
          '/messages/' || new.conversation_id);
  return new;
end; $$;

drop trigger if exists direct_messages_notify on public.direct_messages;
create trigger direct_messages_notify after insert on public.direct_messages
  for each row execute function public.notify_direct_message();

create or replace function public.notify_pet_link_request()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.vet_initiator_id is not null and new.vet_initiator_id = auth.uid() and public.is_vet_user()
     and new.target_owner_id is not null then
    insert into public.notifications (user_id, title, body, link)
    values (new.target_owner_id, 'สัตวแพทย์ขอเชื่อมสัตว์เลี้ยงกับคุณ',
            'สัตวแพทย์ส่งคำขอเชื่อมสัตว์เลี้ยง "' || left(coalesce((select name from public.pets where id = new.pet_id), ''), 40)
              || '" กับบัญชีของคุณ กรุณายืนยันในหน้าสัตว์เลี้ยง', '/owner/pets');
  end if;
  return new;
end; $$;

drop trigger if exists pet_link_request_notify on public.pet_ownership_requests;
create trigger pet_link_request_notify after insert on public.pet_ownership_requests
  for each row execute function public.notify_pet_link_request();

revoke all on function public.notify_direct_message()   from public, anon, authenticated;
revoke all on function public.notify_pet_link_request() from public, anon, authenticated;


-- ------------------------------------------------------------
-- 2) clinic-docs: ห้ามไล่ดูรายชื่อไฟล์ ห้ามแก้/ลบไฟล์จาก browser
--    (restrictive = บังคับทับ policy เดิมทุกตัว / รูปคลินิกบนเว็บยังเปิดได้ปกติ)
-- ------------------------------------------------------------
drop policy if exists clinic_docs_no_list_anon on storage.objects;
create policy clinic_docs_no_list_anon on storage.objects
  as restrictive for select to anon using (bucket_id <> 'clinic-docs');
drop policy if exists clinic_docs_no_list_user on storage.objects;
create policy clinic_docs_no_list_user on storage.objects
  as restrictive for select to authenticated using (bucket_id <> 'clinic-docs' or public.is_admin_user());
drop policy if exists clinic_docs_no_update on storage.objects;
create policy clinic_docs_no_update on storage.objects
  as restrictive for update to anon, authenticated using (bucket_id <> 'clinic-docs');
drop policy if exists clinic_docs_no_delete on storage.objects;
create policy clinic_docs_no_delete on storage.objects
  as restrictive for delete to anon, authenticated using (bucket_id <> 'clinic-docs');

commit;

notify pgrst, 'reload schema';
