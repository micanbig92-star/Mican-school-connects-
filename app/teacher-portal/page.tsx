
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

  if (authError || !user) {
    redirect("/sign-in");
  }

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

  if (schoolError || !school) {
    redirect("/sign-in");
  }

  const { data: membership, error: membershipError } = await admin
    .from("school_memberships")
    .select("id")
    .eq("user_id", user.id)
    .eq("school_id", teacher.school_id)
    .eq("role", "teacher")
    .eq("status", "active")
    .maybeSingle();

  if (membershipError || !membership) {
    redirect("/sign-in");
  }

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

    if (error) {
      throw new Error("Unable to load your classes.");
    }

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

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-700 bg-slate-900 p-6">
          <div>
            <p className="text-sm font-bold tracking-widest text-blue-400">
              MICAN SCHOOLS CONNECT
            </p>

            <h1 className="mt-3 text-3xl font-bold">
              Teacher Portal
            </h1>

            <p className="mt-2 text-slate-400">
              Welcome, {teacher.full_name}
            </p>
          </div>

          <form action="/auth/sign-out" method="post">
            <button
              type="submit"
              className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-semibold hover:bg-slate-800"
            >
              Sign out
            </button>
          </form>
        </header>

        <section className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <article className="rounded-xl border border-slate-700 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">School</p>
            <h2 className="mt-2 font-semibold">
              {school.school_name}
            </h2>
          </article>

          <article className="rounded-xl border border-slate-700 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Staff number</p>
            <h2 className="mt-2 font-semibold">
              {teacher.staff_number}
            </h2>
          </article>

          <article className="rounded-xl border border-slate-700 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Assigned classes</p>
            <h2 className="mt-2 text-3xl font-bold">
              {classes.length}
            </h2>
          </article>

          <article className="rounded-xl border border-slate-700 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Classrooms</p>
            <h2 className="mt-2 text-3xl font-bold">
              {rooms?.length || 0}
            </h2>
          </article>
        </section>

        <section className="mb-8 rounded-2xl border border-slate-700 bg-slate-900 p-6">
          <h2 className="text-xl font-bold">
            Teaching overview
          </h2>

          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-800 p-5">
              <p className="text-sm text-slate-400">
                Learning materials
              </p>
              <p className="mt-2 text-3xl font-bold">
                {materialsCount}
              </p>
            </div>

            <div className="rounded-xl bg-slate-800 p-5">
              <p className="text-sm text-slate-400">
                Assignments
              </p>
              <p className="mt-2 text-3xl font-bold">
                {assignmentsCount}
              </p>
            </div>

            <div className="rounded-xl bg-slate-800 p-5">
              <p className="text-sm text-slate-400">
                Quizzes
              </p>
              <p className="mt-2 text-3xl font-bold">
                {quizzesCount}
              </p>
            </div>
          </div>

          <p className="mt-4 text-sm text-slate-400">
            Your teaching materials and classroom activities will be
            organised around the classes assigned to you.
          </p>
        </section>

        <section className="mb-8 rounded-2xl border border-slate-700 bg-slate-900 p-6">
          <h2 className="text-xl font-bold">
            My assigned classes
          </h2>

          <p className="mt-2 text-sm text-slate-400">
            Only classes assigned to your teacher account are shown here.
          </p>

          {classes.length === 0 ? (
            <div className="mt-5 rounded-xl bg-slate-800 p-5 text-slate-400">
              No classes have been assigned to you yet.
              Please contact your school administrator.
            </div>
          ) : (
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {classes.map((item) => (
                <article
                  key={item.id}
                  className="rounded-xl border border-slate-700 bg-slate-800 p-5"
                >
                  <h3 className="text-lg font-bold">
                    {item.class_name} {item.arm || ""}
                  </h3>

                  <p className="mt-2 text-sm text-slate-400">
                    Academic year: {item.academic_year}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>

        <CreateRoomForm classes={classes} />

        <section className="mb-8 rounded-2xl border border-slate-700 bg-slate-900 p-6">
          <h2 className="text-xl font-bold">
            My classrooms
          </h2>

          <p className="mt-2 text-sm text-slate-400">
            Classrooms created for your assigned teaching work.
          </p>

          {!rooms || rooms.length === 0 ? (
            <div className="mt-5 rounded-xl bg-slate-800 p-5 text-slate-400">
              You do not have any classrooms yet.
              Create your first classroom above after your school
              administrator assigns you a class.
            </div>
          ) : (
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {rooms.map((room) => (
                <article
                  key={room.id}
                  className="rounded-xl border border-slate-700 bg-slate-800 p-5"
                >
                  <h3 className="text-lg font-bold">
                    {room.title}
                  </h3>

                  <p className="mt-2 text-sm text-slate-400">
                    Class: {className(room.class_id)}
                  </p>

                  {room.description && (
                    <p className="mt-2 text-sm text-slate-300">
                      {room.description}
                    </p>
                  )}

                  <div className="mt-4 rounded-lg bg-slate-900 p-3">
                    <p className="text-xs text-slate-400">
                      Student join code
                    </p>

                    <p className="mt-1 font-mono font-bold tracking-wider text-blue-300">
                      {room.join_code}
                    </p>
                  </div>

                  <p className="mt-3 text-xs text-slate-400">
                    Status: {room.status}
                  </p>

                  <Link
                    href={`/teacher-portal/classrooms/${room.id}`}
                    className="mt-5 inline-flex items-center justify-center rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-500"
                  >
                    Open Classroom
                    <span className="ml-2" aria-hidden="true">
                      →
                    </span>
                  </Link>
                </article>
              ))}
            </div>
          )}
        </section>

        <footer className="py-6 text-center text-sm text-slate-500">
          MICAN SCHOOLS CONNECT · Teacher Workspace
        </footer>
      </div>
    </main>
  );
}
