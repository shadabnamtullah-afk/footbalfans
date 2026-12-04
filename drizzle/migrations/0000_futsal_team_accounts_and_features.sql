CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE TABLE public.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), full_name text NOT NULL CHECK(length(full_name) BETWEEN 2 AND 80), whatsapp_number text UNIQUE NOT NULL, pin_hash text NOT NULL, avatar_url text, position text NOT NULL DEFAULT 'بازیکن', jersey_number integer CHECK(jersey_number BETWEEN 0 AND 99), status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','inactive')), session_version integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.users TO service_role;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.user_roles (user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE, role text NOT NULL DEFAULT 'member' CHECK(role IN ('admin','member')));
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.auth_attempts (key text PRIMARY KEY, attempts integer NOT NULL DEFAULT 0, window_start timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.auth_attempts TO service_role;
ALTER TABLE public.auth_attempts ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.matches (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL DEFAULT 'بازی هفتگی', starts_at timestamptz NOT NULL, location text NOT NULL, max_players integer NOT NULL CHECK(max_players BETWEEN 2 AND 30), cost integer NOT NULL CHECK(cost >= 0), created_by uuid NOT NULL REFERENCES public.users(id), created_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.matches TO service_role;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
CREATE INDEX matches_created_by_idx ON public.matches(created_by);
CREATE INDEX matches_starts_at_idx ON public.matches(starts_at DESC);
CREATE TABLE public.attendance (match_id uuid REFERENCES public.matches(id) ON DELETE CASCADE, user_id uuid REFERENCES public.users(id), response text NOT NULL CHECK(response IN ('in','out')), created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(match_id,user_id));
GRANT ALL ON public.attendance TO service_role;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
CREATE INDEX attendance_user_idx ON public.attendance(user_id);
CREATE TABLE public.transactions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), member_id uuid REFERENCES public.users(id), created_by uuid NOT NULL REFERENCES public.users(id), kind text NOT NULL CHECK(kind IN ('income','expense')), amount integer NOT NULL CHECK(amount > 0), description text NOT NULL CHECK(length(description) BETWEEN 1 AND 300), occurred_at date NOT NULL DEFAULT current_date, created_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.transactions TO service_role;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
CREATE INDEX transactions_member_idx ON public.transactions(member_id);
CREATE INDEX transactions_creator_idx ON public.transactions(created_by);
CREATE TABLE public.tasks (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES public.users(id), created_by uuid NOT NULL REFERENCES public.users(id), title text NOT NULL CHECK(length(title) BETWEEN 1 AND 200), due_date date NOT NULL, completed boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.tasks TO service_role;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
CREATE INDEX tasks_user_idx ON public.tasks(user_id);
CREATE INDEX tasks_creator_idx ON public.tasks(created_by);
CREATE TABLE public.posts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES public.users(id), kind text NOT NULL CHECK(kind IN ('announcement','photo')), body text NOT NULL CHECK(length(body) BETWEEN 1 AND 2000), image_path text, created_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.posts TO service_role;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
CREATE INDEX posts_user_idx ON public.posts(user_id);
CREATE TABLE public.likes (post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE, user_id uuid NOT NULL REFERENCES public.users(id), PRIMARY KEY(post_id,user_id));
GRANT ALL ON public.likes TO service_role;
ALTER TABLE public.likes ENABLE ROW LEVEL SECURITY;
CREATE INDEX likes_user_idx ON public.likes(user_id);
CREATE TABLE public.messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES public.users(id), body text NOT NULL CHECK(length(body) BETWEEN 1 AND 1000), created_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.messages TO service_role;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
CREATE INDEX messages_user_idx ON public.messages(user_id);
CREATE INDEX messages_created_idx ON public.messages(created_at DESC);
CREATE FUNCTION public.team_auth(p_phone text,p_pin text,p_name text,p_register boolean,p_key text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public,extensions AS $$
DECLARE u public.users; r text; a public.auth_attempts; first_user boolean;
BEGIN
 INSERT INTO public.auth_attempts(key) VALUES(p_key) ON CONFLICT DO NOTHING;
 SELECT * INTO a FROM public.auth_attempts WHERE key=p_key FOR UPDATE;
 IF a.window_start < now()-interval '15 minutes' THEN UPDATE public.auth_attempts SET attempts=0,window_start=now() WHERE key=p_key; a.attempts:=0; END IF;
 IF a.attempts >= 8 THEN RETURN jsonb_build_object('error','تلاش‌های زیادی انجام شده؛ ۱۵ دقیقه دیگر دوباره امتحان کن.'); END IF;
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
END $$;
REVOKE ALL ON FUNCTION public.team_auth(text,text,text,boolean,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.team_auth(text,text,text,boolean,text) TO service_role;
CREATE FUNCTION public.team_rsvp(p_user uuid,p_match uuid,p_response text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE m public.matches;
BEGIN
 SELECT * INTO m FROM public.matches WHERE id=p_match FOR UPDATE;
 IF m.id IS NULL OR m.starts_at <= now() THEN RAISE EXCEPTION 'ثبت‌نام این بازی بسته شده است.'; END IF;
 IF p_response NOT IN ('in','out') OR NOT EXISTS(SELECT 1 FROM public.users WHERE id=p_user AND status='approved') THEN RAISE EXCEPTION 'دسترسی مجاز نیست'; END IF;
 INSERT INTO public.attendance(match_id,user_id,response) VALUES(p_match,p_user,p_response) ON CONFLICT(match_id,user_id) DO UPDATE SET response=excluded.response,created_at=CASE WHEN attendance.response<>excluded.response THEN now() ELSE attendance.created_at END;
END $$;
REVOKE ALL ON FUNCTION public.team_rsvp(uuid,uuid,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.team_rsvp(uuid,uuid,text) TO service_role;
CREATE FUNCTION public.team_pin_change(p_user uuid,p_current text,p_next text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE ok boolean;
BEGIN
 SELECT pin_hash=extensions.crypt(p_current,pin_hash) INTO ok FROM public.users WHERE id=p_user;
 IF NOT coalesce(ok,false) THEN RETURN false; END IF;
 UPDATE public.users SET pin_hash=extensions.crypt(p_next,extensions.gen_salt('bf',10)),session_version=session_version+1 WHERE id=p_user;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.team_pin_change(uuid,text,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.team_pin_change(uuid,text,text) TO service_role;
CREATE FUNCTION public.team_summary() RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 SELECT jsonb_build_object('balance',coalesce((SELECT sum(CASE WHEN kind='income' THEN amount ELSE -amount END) FROM transactions),0),'income',coalesce((SELECT sum(amount) FROM transactions WHERE kind='income'),0),'expense',coalesce((SELECT sum(amount) FROM transactions WHERE kind='expense'),0),'past_matches',(SELECT count(*) FROM matches WHERE starts_at<now()),'stats',coalesce((SELECT jsonb_agg(s) FROM (SELECT u.id, count(a.match_id) FILTER(WHERE a.response='in' AND m.starts_at<now() AND (SELECT count(*) FROM attendance a2 WHERE a2.match_id=m.id AND a2.response='in' AND (a2.created_at,a2.user_id)<=(a.created_at,a.user_id))<=m.max_players) AS games FROM users u LEFT JOIN attendance a ON a.user_id=u.id LEFT JOIN matches m ON m.id=a.match_id WHERE u.status='approved' GROUP BY u.id) s),'[]'::jsonb));
$$;
REVOKE ALL ON FUNCTION public.team_summary() FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.team_summary() TO service_role;
ALTER PUBLICATION supabase_realtime ADD TABLE public.messages,public.attendance,public.posts,public.tasks,public.users,public.matches,public.transactions,public.likes,public.user_roles;