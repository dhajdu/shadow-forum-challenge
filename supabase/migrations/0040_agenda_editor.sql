-- Agenda notes editor: forum admins write meeting_doc_sources from the meeting page
-- (and the MCP connector), so a new forum no longer needs the Lark import.
--
-- The write policies came over from 0012 when 0035 renamed meeting_docs to
-- meeting_doc_sources. They are replaced here with ones that also keep an admin
-- to meetings they can see (the join-date rule applies to admins too). Only
-- forum admins write; members, hosts included, read through the meeting_docs view.
-- Postgres TRUNCATE ignores RLS, so authenticated loses it (and TRIGGER and
-- REFERENCES, which it never needed); inserts and updates narrow to columns.

drop policy if exists "docs admin insert" on public.meeting_doc_sources;
drop policy if exists "docs admin update" on public.meeting_doc_sources;
drop policy if exists "docs admin delete" on public.meeting_doc_sources;

create policy "agenda docs admin insert" on public.meeting_doc_sources for insert to authenticated
  with check (
    public.is_forum_admin()
    and exists (select 1 from public.meetings m where m.id = meeting_id and public.can_see_date(m.held_on))
  );
create policy "agenda docs admin update" on public.meeting_doc_sources for update to authenticated
  using (public.is_forum_admin())
  with check (
    public.is_forum_admin()
    and exists (select 1 from public.meetings m where m.id = meeting_id and public.can_see_date(m.held_on))
  );
create policy "agenda docs admin delete" on public.meeting_doc_sources for delete to authenticated
  using (public.is_forum_admin());

-- Admins write the text and its title, never ids or dates the indexer relies on.
revoke insert, update, truncate, trigger, references on table public.meeting_doc_sources from authenticated;
grant insert (meeting_id, title, body_md, source_updated_at), update (title, body_md, source_updated_at)
  on table public.meeting_doc_sources to authenticated;

comment on table public.meeting_doc_sources is
  'Agenda text, whole: the Lark import or the agenda editor (forum admins) writes it. Members read it through the meeting_docs view, never directly.';
