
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

export default async function StudentTeacherLiveTutorialPage({ params }: Props) {
  const { tutorialId } = await params;

  if (!UUID.test(tutorialId)) notFound();

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect("/student/sign-in");

  const admin = createAdminClient();

  const { data: student } = await admin
    .from("students")
    .select("id, school_id, class_id, full_name, status, must_change_password")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (!student || student.status !== "active") redirect("/student/sign-in");
  if (student.must_change_password) redirect("/student/change-password");

  if (!student.class_id) notFound();

  const { data: tutorial } = await admin
    .from("teacher_live_tutorials")
    .select("id, title, subject, topic, description, status, school_id, class_id")
    .eq("id", tutorialId)
    .eq("school_id", student.school_id)
    .eq("class_id", student.class_id)
    .maybeSingle();

  if (!tutorial) notFound();

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-6xl">
        <Link href="/student/dashboard" className="text-sm text-blue-400">
          ← Back to Student Dashboard
        </Link>

        <header className="my-6 rounded-2xl border border-slate-700 bg-slate-900 p-6">
          <p className="text-xs font-bold tracking-widest text-blue-400">
            YOUR SCHOOL CLASSROOM
          </p>
          <h1 className="mt-3 text-2xl font-bold">{tutorial.title}</h1>
          <p className="mt-2 text-slate-400">
            {tutorial.subject} · {tutorial.topic}
          </p>
          {tutorial.description && (
            <p className="mt-3 text-sm leading-6 text-slate-300">
              {tutorial.description}
            </p>
          )}
        </header>

        {tutorial.status === "live" ? (
          <TeacherLiveClassroom tutorialId={tutorial.id} role="student" />
        ) : (
          <section className="rounded-2xl border border-slate-700 bg-slate-900 p-6">
            <h2 className="text-xl font-bold">This lesson is not live yet</h2>
            <p className="mt-2 text-slate-400">
              Your teacher will make the classroom available when the lesson starts.
            </p>
          </section>
        )}
      </div>
    </main>
  );
}
