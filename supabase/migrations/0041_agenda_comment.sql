-- Neutral table comment: an install may never use the Lark import.
comment on table public.meeting_doc_sources is
  'Agenda text, whole: an import or the agenda editor (forum admins) writes it. Members read it through the meeting_docs view, never directly.';
