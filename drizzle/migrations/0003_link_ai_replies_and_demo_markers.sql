ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS reply_to_message_id uuid REFERENCES public.messages(id);
CREATE UNIQUE INDEX IF NOT EXISTS messages_reply_source_unique ON public.messages(reply_to_message_id);
ALTER TABLE public.classrooms ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE public.student_data ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE public.survey_responses ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION public.protect_demo_markers() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF auth.role() IS DISTINCT FROM 'service_role' AND NEW.is_demo THEN RAISE EXCEPTION 'Demo markers are service-managed'; END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.protect_demo_markers() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER protect_demo_responses BEFORE INSERT OR UPDATE ON public.survey_responses FOR EACH ROW EXECUTE FUNCTION public.protect_demo_markers();
CREATE TRIGGER protect_demo_classrooms BEFORE INSERT OR UPDATE ON public.classrooms FOR EACH ROW EXECUTE FUNCTION public.protect_demo_markers();
CREATE OR REPLACE FUNCTION public.notify_survey_safety() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text,0));
UPDATE public.student_data SET risk_level=NEW.overall_risk,last_survey_date=NEW.completed_at WHERE user_id=NEW.user_id AND (last_survey_date IS NULL OR last_survey_date<=NEW.completed_at);
IF NEW.overall_risk IN ('HIGH','CRITICAL') AND NOT NEW.is_demo THEN INSERT INTO public.alerts(student_id,type,message,survey_response_id) VALUES(NEW.user_id,CASE WHEN NEW.overall_risk='CRITICAL' THEN 'survey_critical' ELSE 'survey_high' END,'Опрос: требуется рассмотрение психологом. Сигнал не является диагнозом.',NEW.id) ON CONFLICT DO NOTHING; END IF; RETURN NEW; END $$;
CREATE OR REPLACE FUNCTION public.survey_signal_status(p_response uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM public.alerts a WHERE a.survey_response_id=r.id) THEN 'failed' WHEN EXISTS(SELECT 1 FROM public.student_data sd JOIN public.classrooms c ON c.id=sd.classroom_id JOIN public.classroom_members cm ON cm.classroom_id=c.id AND cm.student_id=sd.user_id WHERE sd.user_id=r.user_id AND c.is_active AND public.has_role(c.psychologist_id,'psychologist')) THEN 'available' ELSE 'unassigned' END FROM public.survey_responses r WHERE r.id=p_response AND r.user_id=auth.uid(); $$;
REVOKE ALL ON FUNCTION public.survey_signal_status(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.survey_signal_status(uuid) TO authenticated,service_role;