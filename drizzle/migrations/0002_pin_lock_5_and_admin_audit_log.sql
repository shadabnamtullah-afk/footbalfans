CREATE OR REPLACE FUNCTION public.team_auth(p_phone text, p_pin text, p_name text, p_register boolean, p_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE u public.users; r text; a public.auth_attempts; first_user boolean;
BEGIN
 INSERT INTO public.auth_attempts(key) VALUES(p_key) ON CONFLICT DO NOTHING;
 SELECT * INTO a FROM public.auth_attempts WHERE key=p_key FOR UPDATE;
 IF a.window_start < now()-interval '15 minutes' THEN UPDATE public.auth_attempts SET attempts=0,window_start=now() WHERE key=p_key; a.attempts:=0; END IF;
 IF a.attempts >= 5 THEN RETURN jsonb_build_object('error','تلاش‌های زیادی انجام شده؛ ۱۵ دقیقه دیگر دوباره امتحان کن.'); END IF;
 UPDATE public.auth_attempts SET attempts=attempts+1 WHERE key=p_key;
 IF p_phone !~ '^[1-9][0-9]{7,14}$' THEN RETURN jsonb_build_object('error','شماره واتساپ را با کد کشور وارد کن.'); END IF;
 IF p_register THEN
  PERFORM pg_advisory_xact_lock(918273);
  IF EXISTS(SELECT 1 FROM public.users WHERE whatsapp_number=p_phone) THEN RETURN jsonb_build_object('error','این شماره قبلاً ثبت‌نام کرده است.'); END IF;
  IF length(trim(p_name)) NOT BETWEEN 2 AND 80 THEN RETURN jsonb_build_object('error','نام و نام خانوادگی را وارد کن.'); END IF;
  first_user:=NOT EXISTS(SELECT 1 FROM public.users);
  INSERT INTO public.users(full_name,whatsapp_number,pin_hash,status) VALUES(trim(p_name),p_phone,extensions.crypt(p_pin,extensions.gen_salt('bf',10)),CASE WHEN first_user THEN 'approved' ELSE 'pending' END) RETURNING * INTO u;
  INSERT INTO public.user_roles(user_id,role) VALUES(u.id,CASE WHEN first_user THEN 'admin' ELSE 'member' END);
 ELSE
  SELECT * INTO u FROM public.users WHERE whatsapp_number=p_phone;
  IF u.id IS NULL OR u.pin_hash <> extensions.crypt(p_pin,u.pin_hash) THEN RETURN jsonb_build_object('error','شماره واتساپ یا رمز درست نیست.'); END IF;
 END IF;
 UPDATE public.auth_attempts SET attempts=0 WHERE key=p_key;
 SELECT role INTO r FROM public.user_roles WHERE user_id=u.id;
 RETURN (to_jsonb(u)-'pin_hash') || jsonb_build_object('role',r);
END $function$;

CREATE TABLE public.admin_audit_log (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 actor_id uuid NOT NULL REFERENCES public.users(id),
 action text NOT NULL,
 target_user_id uuid,
 detail jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_audit_log_actor_id_idx ON public.admin_audit_log(actor_id);
ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_audit_log FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.admin_audit_log TO service_role;
CREATE POLICY "service role only" ON public.admin_audit_log FOR ALL TO service_role USING (true) WITH CHECK (true);