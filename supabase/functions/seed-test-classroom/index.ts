import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { demoAnswers, demoPupils } from "../_shared/demoData.ts";

const bodySchema = z.object({ ownerId: z.string().uuid().optional() });
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) return response({ error: "Service unavailable" }, 503);
    const db = createClient(url, key);
    const token = req.headers.get("Authorization")?.replace(/^Bearer /, "");
    if (!token) return response({ error: "Unauthorized" }, 401);
    const { data: { user }, error: authError } = await db.auth.getUser(token);
    if (authError || !user) return response({ error: "Unauthorized" }, 401);
    const { data: admin, error: roleError } = await db.rpc("has_role", { _user_id: user.id, _role: "admin" });
    if (roleError || !admin) return response({ error: "Administrator access required" }, 403);
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return response({ error: "Invalid request" }, 400);
    const ownerId = parsed.data.ownerId ?? user.id;
    const { data: ownerRoles, error: ownerError } = await db.from("user_roles").select("role").eq("user_id", ownerId).in("role", ["admin", "psychologist"]);
    if (ownerError || !ownerRoles?.length) return response({ error: "Specialist not found" }, 400);

    let { data: classroom, error: classReadError } = await db.from("classrooms").select("id").eq("psychologist_id", ownerId).eq("is_demo", true).maybeSingle();
    if (classReadError) throw classReadError;
    if (!classroom) {
      const code = crypto.randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();
      const created = await db.from("classrooms").insert({ name: "[ТЕСТ] Пример для графиков", description: "Вымышленные ученики и ответы. Не использовать как исследовательские данные или для обучения модели.", psychologist_id: ownerId, join_code: code, is_demo: true }).select("id").single();
      if (created.error) throw created.error;
      classroom = created.data;
    }
    if (!classroom) throw new Error("Classroom unavailable");
    const allUsers = [];
    for (let page = 1; ; page++) {
      const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw error;
      allUsers.push(...data.users);
      if (data.users.length < 1000) break;
    }
    const now = new Date();
    for (let index = 0; index < demoPupils.length; index++) {
      const email = `demo-${ownerId}-${index + 1}@example.invalid`;
      let pupil = allUsers.find(u => u.email === email);
      if (!pupil) {
        // No emails are sent, no shared passwords, and confirmation is NOT disabled.
        const created = await db.auth.admin.createUser({ email, password: crypto.randomUUID() + crypto.randomUUID(), email_confirm: false, user_metadata: { full_name: demoPupils[index].name } });
        if (created.error) throw created.error;
        pupil = created.data.user ?? undefined;
      }
      if (!pupil) throw new Error("Demo pupil unavailable");
      const { error: studentError } = await db.from("student_data").update({ is_demo: true, classroom_id: classroom.id, grade: 9, class: "ТЕСТ" }).eq("user_id", pupil.id);
      if (studentError) throw studentError;
      const { error: memberError } = await db.from("classroom_members").upsert({ classroom_id: classroom.id, student_id: pupil.id }, { onConflict: "classroom_id,student_id", ignoreDuplicates: true });
      if (memberError) throw memberError;
      const { data: existing, error: countError } = await db.from("survey_responses").select("id").eq("user_id", pupil.id).eq("is_demo", true);
      if (countError) throw countError;
      for (let visit = existing?.length ?? 0; visit < 3; visit++) {
        const completedAt = new Date(now.getTime() - [28, 14, 0][visit] * 86400000).toISOString();
        const inserted = await db.from("survey_responses").insert({ user_id: pupil.id, survey_id: "comprehensive", survey_type: "comprehensive", answers: demoAnswers(index, visit), is_demo: true }).select("id,overall_risk").single();
        if (inserted.error) throw inserted.error;
        // Only these explicitly synthetic records receive simulated visit dates.
        const dated = await db.from("survey_responses").update({ completed_at: completedAt }).eq("id", inserted.data.id).eq("is_demo", true);
        if (dated.error) throw dated.error;
      }
    }
    return response({ classroomId: classroom.id, pupils: 6, responses: 18, synthetic: true });
  } catch {
    return response({ error: "Не удалось завершить создание тестового класса. Повторный запуск продолжит заполнение." }, 500);
  }
});