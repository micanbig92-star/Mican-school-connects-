
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import CreateRoomForm from "./create-room-form";

export const dynamic = "force-dynamic";

export default async function TeacherPortalPage() {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) redirect("/sign-in");

  const admin = createAdminClient();

  const { data: teacher, error: teacherError } = await admin
    .from("teachers")
    .select(
      "id, school_id, full_name, staff_number, subject_specialisation, status, must_change_password"
    )
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (teacherError || !teacher || teacher.status !== "active") {
    redirect("/sign-in");
  }

  if (teacher.must_change_password) {
    redirect("/teacher/change-password");
  }

  const { data: school, error: schoolError } = await admin
    .from("schools")
    .select("id, school_name")
    .eq("id", teacher.school_id)
    .eq("status", "approved")
    .maybeSingle();

  if (schoolError || !school) redirect("/sign-in");

  const { data: membership, error: membershipError } = await admin
    .from("school_memberships")
    .select("id")
    .eq("user_id", user.id)
    .eq("school_id", teacher.school_id)
    .eq("role", "teacher")
    .eq("status", "active")
    .maybeSingle();

  if (membershipError || !membership) redirect("/sign-in");

  const { data: assignments, error: assignmentsError } = await admin
    .from("teacher_class_assignments")
    .select("class_id")
    .eq("school_id", teacher.school_id)
    .eq("teacher_id", teacher.id);

  if (assignmentsError) {
    throw new Error("Unable to load your assigned classes.");
  }

  const classIds = [
    ...new Set((assignments || []).map((item) => item.class_id)),
  ];

  let classes: {
    id: string;
    class_name: string;
    arm: string | null;
    academic_year: string;
  }[] = [];

  if (classIds.length > 0) {
    const { data, error } = await admin
      .from("school_classes")
      .select("id, class_name, arm, academic_year")
      .eq("school_id", teacher.school_id)
      .in("id", classIds)
      .is("archived_at", null)
      .is("deleted_at", null)
      .order("class_name", { ascending: true });

    if (error) throw new Error("Unable to load your classes.");

    classes = data || [];
  }

  const { data: rooms, error: roomsError } = await admin
    .from("classroom_rooms")
    .select(
      "id, class_id, title, description, join_code, status, created_at"
    )
    .eq("school_id", teacher.school_id)
    .eq("teacher_id", teacher.id)
    .order("created_at", { ascending: false });

  if (roomsError) {
    throw new Error("Unable to load your classrooms.");
  }

  const roomIds = (rooms || []).map((room) => room.id);

  let materialsCount = 0;
  let assignmentsCount = 0;
  let quizzesCount = 0;

  if (roomIds.length > 0) {
    const [materials, tasks, quizzes] = await Promise.all([
      admin
        .from("classroom_materials")
        .select("id", { count: "exact", head: true })
        .eq("school_id", teacher.school_id)
        .eq("teacher_id", teacher.id)
        .in("room_id", roomIds),

      admin
        .from("classroom_assignments")
        .select("id", { count: "exact", head: true })
        .eq("school_id", teacher.school_id)
        .eq("teacher_id", teacher.id)
        .in("room_id", roomIds),

      admin
        .from("classroom_quizzes")
        .select("id", { count: "exact", head: true })
        .eq("school_id", teacher.school_id)
        .eq("teacher_id", teacher.id)
        .in("room_id", roomIds),
    ]);

    materialsCount = materials.count || 0;
    assignmentsCount = tasks.count || 0;
    quizzesCount = quizzes.count || 0;
  }

  const className = (classId: string) => {
    const item = classes.find((entry) => entry.id === classId);

    return item
      ? `${item.class_name} ${item.arm || ""}`.trim()
      : "Class unavailable";
  };

  const firstName = teacher.full_name.trim().split(/\s+/)[0] || "Teacher";

  return (
    <main className="min-h-screen bg-[#f4f6fa] text-slate-900">
      {/* Top navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#10213f] text-lg font-black text-white">
              M
            </div>

            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold tracking-wide text-[#10213f]">
                MICAN SCHOOLS CONNECT
              </p>
              <p className="text-xs text-slate-500">
                School Teacher Workspace
              </p>
            </div>
          </div>

          <form action="/auth/sign-out" method="post">
            <button
              type="submit"
              className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-red-300 hover:bg-red-50 hover:text-red-700"
            >
              Sign out
            </button>
          </form>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-7 sm:px-8 sm:py-10">
        {/* Welcome section */}
        <section className="relative overflow-hidden rounded-3xl bg-[#10213f] p-6 text-white shadow-xl sm:p-9">
          <div className="pointer-events-none absolute -right-20 -top-28 h-80 w-80 rounded-full border-[35px] border-white/5" />
          <div className="pointer-events-none absolute -bottom-36 right-40 h-72 w-72 rounded-full border-[25px] border-amber-300/10" />

          <div className="relative z-10 flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.22em] text-amber-300">
                Teacher dashboard
              </p>

              <h1 className="mt-4 text-3xl font-bold leading-tight sm:text-4xl">
                Welcome back, {firstName}.
              </h1>

              <p className="mt-3 max-w-xl text-sm leading-7 text-slate-300 sm:text-base">
                Manage your classrooms, organise learning materials,
                create assignments and prepare quizzes from one workspace.
              </p>

              <div className="mt-6 flex flex-wrap gap-3">
                <a
                  href="#my-classrooms"
                  className="rounded-xl bg-amber-300 px-5 py-3 text-sm font-bold text-[#10213f] transition hover:bg-amber-200"
                >
                  View my classrooms →
                </a>

                <a
                  href="#create-classroom"
                  className="rounded-xl border border-white/30 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
                >
                  Create classroom
                </a>
              </div>
            </div>

            <div className="min-w-[190px] rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Your school
              </p>
              <p className="mt-2 text-lg font-bold">
                {school.school_name}
              </p>
              <div className="mt-4 h-px bg-white/15" />
              <p className="mt-3 text-xs text-slate-300">
                Staff number
              </p>
              <p className="mt-1 font-semibold text-amber-200">
                {teacher.staff_number}
              </p>
            </div>
          </div>
        </section>

        {/* Overview statistics */}
        <section className="mt-7">
          <div className="mb-4">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">
              At a glance
            </p>
            <h2 className="mt-1 text-xl font-bold text-[#10213f]">
              Your teaching overview
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-500">
                  Assigned classes
                </p>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-lg text-blue-800">
                  C
                </span>
              </div>
              <p className="mt-4 text-3xl font-extrabold text-[#10213f]">
                {classes.length}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Classes assigned by your school
              </p>
            </article>

            <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-500">
                  Classrooms
                </p>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-lg font-bold text-amber-800">
                  R
                </span>
              </div>
              <p className="mt-4 text-3xl font-extrabold text-[#10213f]">
                {rooms?.length || 0}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Your teaching spaces
              </p>
            </article>

            <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-500">
                  Learning materials
                </p>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-lg font-bold text-emerald-800">
                  M
                </span>
              </div>
              <p className="mt-4 text-3xl font-extrabold text-[#10213f]">
                {materialsCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Resources you have created
              </p>
            </article>

            <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-500">
                  Assessments
                </p>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-lg font-bold text-violet-800">
                  A
                </span>
              </div>
              <p className="mt-4 text-3xl font-extrabold text-[#10213f]">
                {assignmentsCount + quizzesCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {assignmentsCount} assignments · {quizzesCount} quizzes
              </p>
            </article>
          </div>
        </section>

        {/* Quick navigation */}
        <section className="mt-9">
          <div className="mb-4">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">
              Workspace
            </p>
            <h2 className="mt-1 text-xl font-bold text-[#10213f]">
              Quick access
            </h2>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <a
              href="#my-classes"
              className="group rounded-2xl border border-slate-200 bg-white p-5 transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
            >
              <p className="text-sm font-bold text-[#10213f]">
                My assigned classes
              </p>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                View the classes allocated to your teacher account.
              </p>
              <p className="mt-4 text-sm font-bold text-blue-700">
                View classes →
              </p>
            </a>

            <a
              href="#create-classroom"
              className="group rounded-2xl border border-slate-200 bg-white p-5 transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
            >
              <p className="text-sm font-bold text-[#10213f]">
                Create a classroom
              </p>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Set up a new teaching space for an assigned class.
              </p>
              <p className="mt-4 text-sm font-bold text-blue-700">
                Get started →
              </p>
            </a>

            <a
              href="#my-classrooms"
              className="group rounded-2xl border border-slate-200 bg-white p-5 transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
            >
              <p className="text-sm font-bold text-[#10213f]">
                Manage classrooms
              </p>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Open a classroom to manage materials, assignments and quizzes.
              </p>
              <p className="mt-4 text-sm font-bold text-blue-700">
                Open workspace →
              </p>
            </a>
          </div>
        </section>

        {/* Assigned classes */}
        <section id="my-classes" className="mt-9 scroll-mt-24">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">
                Teaching allocation
              </p>
              <h2 className="mt-1 text-xl font-bold text-[#10213f]">
                My assigned classes
              </h2>
            </div>

            <span className="rounded-full bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800">
              {classes.length} assigned
            </span>
          </div>

          {classes.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-7 text-center">
              <h3 className="font-bold text-[#10213f]">
                No assigned classes yet
              </h3>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Please contact your school administrator to assign
                classes to your teacher account.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {classes.map((item) => (
                <article
                  key={item.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                    Assigned class
                  </p>
                  <h3 className="mt-3 text-xl font-bold text-[#10213f]">
                    {item.class_name} {item.arm || ""}
                  </h3>
                  <p className="mt-2 text-sm text-slate-500">
                    Academic year: {item.academic_year}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Create classroom */}
        <section id="create-classroom" className="mt-9 scroll-mt-24">
          <div className="mb-4">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">
              Classroom setup
            </p>
            <h2 className="mt-1 text-xl font-bold text-[#10213f]">
              Create a new classroom
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              Create a classroom under one of the classes assigned to you.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <CreateRoomForm classes={classes} />
          </div>
        </section>

        {/* Classrooms */}
        <section id="my-classrooms" className="mt-9 scroll-mt-24">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">
                Your teaching spaces
              </p>
              <h2 className="mt-1 text-xl font-bold text-[#10213f]">
                My classrooms
              </h2>
              <p className="mt-2 text-sm text-slate-500">
                Open a classroom to manage its learning activities.
              </p>
            </div>

            <span className="rounded-full bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800">
              {rooms?.length || 0} classrooms
            </span>
          </div>

          {!rooms || rooms.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-7 text-center">
              <h3 className="font-bold text-[#10213f]">
                Your classrooms will appear here
              </h3>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Create your first classroom above after your school
                administrator assigns you a class.
              </p>
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              {rooms.map((room) => (
                <article
                  key={room.id}
                  className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md"
                >
                  <div className="border-b border-slate-100 p-5 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                          Classroom
                        </p>
                        <h3 className="mt-2 text-xl font-bold text-[#10213f]">
                          {room.title}
                        </h3>
                      </div>

                      <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold capitalize text-emerald-800">
                        {room.status}
                      </span>
                    </div>

                    <p className="mt-2 text-sm text-slate-500">
                      Class: {className(room.class_id)}
                    </p>

                    {room.description && (
                      <p className="mt-3 text-sm leading-6 text-slate-600">
                        {room.description}
                      </p>
                    )}
                  </div>

                  <div className="bg-slate-50 p-5 sm:p-6">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Student classroom join code
                    </p>

                    <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
                      <span className="font-mono text-xl font-extrabold tracking-[0.18em] text-[#10213f]">
                        {room.join_code}
                      </span>
                      <span className="text-xs font-semibold text-emerald-700">
                        Active code
                      </span>
                    </div>

                    <Link
                      href={`/teacher-portal/classrooms/${room.id}`}
                      className="mt-4 flex w-full items-center justify-center rounded-xl bg-[#10213f] px-5 py-3.5 text-sm font-bold text-white transition hover:bg-blue-900"
                    >
                      Open Classroom Workspace
                      <span className="ml-2" aria-hidden="true">
                        →
                      </span>
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <footer className="mt-12 border-t border-slate-200 py-7 text-center">
          <p className="text-sm font-bold tracking-wide text-[#10213f]">
            MICAN SCHOOLS CONNECT
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Independent School Teacher Workspace
          </p>
        </footer>
      </div>
    </main>
  );
}
