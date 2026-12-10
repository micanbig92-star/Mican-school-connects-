
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import JoinClassroomForm from "./join-classroom-form";

export const dynamic = "force-dynamic";

export default async function StudentClassroomsPage() {
  const supabase = await createClient();
  const { data: userData, error: userError } =
    await supabase.auth.getUser();

  if (userError || !userData.user) {
    redirect("/student/sign-in");
  }

  const admin = createAdminClient();

  const { data: student, error: studentError } = await admin
    .from("students")
    .select("id, school_id, status, must_change_password")
    .eq("auth_user_id", userData.user.id)
    .maybeSingle();

  if (studentError || !student || student.status !== "active") {
    redirect("/student/sign-in");
  }

  if (student.must_change_password) {
    redirect("/student/change-password");
  }

  const { data: school } = await admin
    .from("schools")
    .select("id, school_name")
    .eq("id", student.school_id)
    .eq("status", "approved")
    .maybeSingle();

  if (!school) {
    redirect("/student/sign-in");
  }

  const { data: enrolments, error: enrolmentError } = await admin
    .from("classroom_room_enrolments")
    .select("room_id, enrolled_at")
    .eq("school_id", student.school_id)
    .eq("student_id", student.id)
    .eq("status", "active")
    .order("enrolled_at", { ascending: false });

  if (enrolmentError) {
    console.error(
      "Student classroom lookup failed:",
      enrolmentError.message
    );
  }

  const roomIds = (enrolments || []).map((item) => item.room_id);

  let rooms: {
    id: string;
    title: string;
    description: string | null;
    join_code: string;
  }[] = [];

  if (roomIds.length > 0) {
    const { data: roomData } = await admin
      .from("classroom_rooms")
      .select("id, title, description, join_code")
      .in("id", roomIds)
      .eq("school_id", student.school_id)
      .eq("status", "active")
      .order("created_at", { ascending: false });

    rooms = roomData || [];
  }

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-4xl">
        <Link
          href="/student/dashboard"
          className="text-sm font-medium text-blue-400 hover:text-blue-300"
        >
          ← Back to Student Dashboard
        </Link>

        <header className="mt-5 rounded-2xl border border-slate-700 bg-slate-900 p-6">
          <p className="text-sm font-bold tracking-widest text-blue-400">
            MICAN SCHOOLS CONNECT
          </p>

          <h1 className="mt-3 text-3xl font-bold">
            My Classrooms
          </h1>

          <p className="mt-2 text-sm text-slate-400">
            {school.school_name}
          </p>

          <p className="mt-2 text-sm text-slate-400">
            Access classroom notes, assignments and quizzes shared by your
            school teachers.
          </p>
        </header>

        <section className="mt-6 rounded-2xl border border-blue-700/50 bg-slate-900 p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-blue-400">
                Assessment records
              </p>
              <h2 className="mt-2 text-xl font-bold">
                My Quiz History
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                View your submitted quizzes, scores and assessment dates.
              </p>
            </div>

            <Link
              href="/student/classrooms/quiz-history"
              className="inline-flex shrink-0 items-center justify-center rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-500"
            >
              View Quiz History →
            </Link>
          </div>
        </section>

        <section className="mt-6 rounded-2xl border border-slate-700 bg-slate-900 p-6">
          <h2 className="text-xl font-bold">Join a Classroom</h2>

          <p className="mb-5 mt-2 text-sm text-slate-400">
            Enter the classroom code provided by your teacher.
          </p>

          <JoinClassroomForm />
        </section>

        <section className="mt-6 rounded-2xl border border-slate-700 bg-slate-900 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold">
              Your Enrolled Classrooms
            </h2>

            <span className="rounded-full bg-slate-800 px-3 py-1 text-sm text-blue-300">
              {rooms.length} classroom{rooms.length === 1 ? "" : "s"}
            </span>
          </div>

          {rooms.length === 0 ? (
            <div className="mt-5 rounded-xl bg-slate-800 p-5 text-sm text-slate-400">
              You have not joined any classrooms yet. Ask your teacher for a
              classroom code.
            </div>
          ) : (
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {rooms.map((room) => (
                <article
                  key={room.id}
                  className="rounded-xl border border-slate-700 bg-slate-800 p-5"
                >
                  <h3 className="text-lg font-semibold">
                    {room.title}
                  </h3>

                  <p className="mt-2 text-sm text-slate-400">
                    {room.description || "No classroom description provided."}
                  </p>

                  <p className="mt-4 text-xs text-slate-500">
                    Classroom code: {room.join_code}
                  </p>

                  <p className="mt-3 text-xs text-blue-300">
                    Classroom access is active
                  </p>

                  <Link
                    href={`/student/classrooms/${room.id}`}
                    className="mt-5 inline-flex w-full items-center justify-center rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-500"
                  >
                    Open Classroom →
                  </Link>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
