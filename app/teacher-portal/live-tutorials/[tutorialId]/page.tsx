
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import TeacherLiveClassroom from "@/components/teacher-live-classroom";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ tutorialId: string }>;
};

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function TeacherLiveTutorialRoom({ params }: Props) {
  const { tutorialId } = await params;

  if (!UUID.test(tutorialId)) notFound();

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect("/sign-in");

  const admin = createAdminClient();

  const { data: teacher } = await admin
    .from("teachers")
    .select("id, school_id, status, must_change_password")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (!teacher || teacher.status !== "active") redirect("/sign-in");
  if (teacher.must_change_password) redirect("/teacher/change-password");

  const { data: membership } = await admin
    .from("school_memberships")
    .select("id")
    .eq("user_id", user.id)
    .eq("school_id", teacher.school_id)
    .eq("role", "teacher")
    .eq("status", "active")
    .maybeSingle();

  if (!membership) redirect("/sign-in");

  const { data: tutorial } = await admin
    .from("teacher_live_tutorials")
    .select("id, title, subject, topic, class_id, status")
    .eq("id", tutorialId)
    .eq("teacher_id", teacher.id)
    .eq("school_id", teacher.school_id)
    .maybeSingle();

  if (!tutorial) notFound();

  if (tutorial.status !== "live") {
    return (
      <main className="min-h-screen bg-slate-950 p-6 text-white">
        <div className="mx-auto max-w-3xl rounded-2xl border border-slate-700 bg-slate-900 p-6">
          <h1 className="text-2xl font-bold">{tutorial.title}</h1>
          <p className="mt-3 text-slate-400">
            This session is not currently live. Start it from your teacher portal first.
          </p>
          <Link href="/teacher-portal" className="mt-5 inline-block text-blue-400">
            Back to teacher portal
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-6xl">
        <Link href="/teacher-portal" className="text-sm text-blue-400">
          ← Back to Teacher Portal
        </Link>

        <header className="my-6 rounded-2xl border border-slate-700 bg-slate-900 p-6">
          <p className="text-xs font-bold tracking-widest text-blue-400">
            TEACHER CLASS LIVE TUTORIAL
          </p>
          <h1 className="mt-3 text-2xl font-bold">{tutorial.title}</h1>
          <p className="mt-2 text-slate-400">
            {tutorial.subject} · {tutorial.topic}
          </p>
        </header>

        <TeacherLiveClassroom tutorialId={tutorial.id} role="teacher" />
      </div>
    </main>
  );
}
