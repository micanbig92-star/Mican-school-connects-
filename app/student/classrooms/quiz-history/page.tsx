
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type QuizRecord = {
  id: string;
  title: string;
  max_score: number;
  room_id: string;
};

type RoomRecord = {
  id: string;
  title: string;
};

export default async function StudentQuizHistoryPage() {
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

  const { data: attempts, error: attemptsError } = await admin
    .from("classroom_quiz_attempts")
    .select(
      "id, quiz_id, score, started_at, submitted_at, status"
    )
    .eq("school_id", student.school_id)
    .eq("student_id", student.id)
    .order("started_at", { ascending: false });

  if (attemptsError) {
    throw new Error("Unable to load your quiz history.");
  }

  const quizIds = [
    ...new Set((attempts || []).map((attempt) => attempt.quiz_id)),
  ];

  let quizzes: QuizRecord[] = [];

  if (quizIds.length > 0) {
    const { data, error } = await admin
      .from("classroom_quizzes")
      .select("id, title, max_score, room_id")
      .eq("school_id", student.school_id)
      .in("id", quizIds);

    if (error) {
      throw new Error("Unable to load quiz details.");
    }

    quizzes = (data || []) as QuizRecord[];
  }

  const roomIds = [
    ...new Set(quizzes.map((quiz) => quiz.room_id)),
  ];

  let rooms: RoomRecord[] = [];

  if (roomIds.length > 0) {
    const { data, error } = await admin
      .from("classroom_rooms")
      .select("id, title")
      .eq("school_id", student.school_id)
      .in("id", roomIds);

    if (error) {
      throw new Error("Unable to load classroom details.");
    }

    rooms = (data || []) as RoomRecord[];
  }

  const quizById = new Map(
    quizzes.map((quiz) => [quiz.id, quiz])
  );

  const roomById = new Map(
    rooms.map((room) => [room.id, room])
  );

  const history = (attempts || []).map((attempt) => {
    const quiz = quizById.get(attempt.quiz_id);
    const room = quiz ? roomById.get(quiz.room_id) : null;

    return {
      ...attempt,
      quizTitle: quiz?.title || "Quiz",
      roomTitle: room?.title || "Classroom",
      maxScore: quiz ? Number(quiz.max_score) : null,
    };
  });

  const completedCount = history.filter(
    (item) => item.status === "marked" || item.status === "submitted"
  ).length;

  const inProgressCount = history.filter(
    (item) => item.status === "in_progress"
  ).length;

  return (
    <main className="min-h-screen bg-[#f4f6f9] text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-8">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-800">
              MICAN SCHOOLS CONNECT
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Student Assessment Records
            </p>
          </div>

          <Link
            href="/student/classrooms"
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            ← My Classrooms
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8">
        <section className="rounded-2xl bg-[#10233f] p-6 text-white sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-200">
            My learning records
          </p>

          <h1 className="mt-3 text-3xl font-bold">
            Quiz History
          </h1>

          <p className="mt-2 text-sm text-slate-300">
            {school.school_name}
          </p>

          <p className="mt-4 max-w-2xl text-sm leading-6 text-slate-300">
            Review your classroom quiz attempts, submission dates
            and automatically marked scores.
          </p>
        </section>

        <section className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">
              Completed quizzes
            </p>
            <p className="mt-2 text-3xl font-bold text-[#10233f]">
              {completedCount}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">
              In-progress attempts
            </p>
            <p className="mt-2 text-3xl font-bold text-[#10233f]">
              {inProgressCount}
            </p>
          </div>
        </section>

        <section className="mt-8">
          <div className="mb-4">
            <h2 className="text-xl font-bold text-slate-900">
              Your quiz records
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Only your own quiz attempts are displayed here.
            </p>
          </div>

          {history.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
              <h3 className="font-semibold text-slate-800">
                No quiz history yet
              </h3>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                When you start and submit a classroom quiz,
                your result will appear here.
              </p>
              <Link
                href="/student/classrooms"
                className="mt-5 inline-flex rounded-lg bg-[#10233f] px-5 py-3 text-sm font-semibold text-white hover:bg-[#1b3a62]"
              >
                Open My Classrooms
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {history.map((item) => {
                const completed =
                  item.status === "marked" ||
                  item.status === "submitted";

                return (
                  <article
                    key={item.id}
                    className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-bold text-slate-900">
                          {item.quizTitle}
                        </h3>
                        <p className="mt-1 text-sm text-slate-500">
                          {item.roomTitle}
                        </p>
                      </div>

                      <span
                        className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                          completed
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : "border-amber-200 bg-amber-50 text-amber-800"
                        }`}
                      >
                        {item.status === "marked"
                          ? "Marked"
                          : item.status === "submitted"
                            ? "Submitted"
                            : item.status === "in_progress"
                              ? "In progress"
                              : item.status}
                      </span>
                    </div>

                    <div className="mt-5 grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Score
                        </p>
                        <p className="mt-1 text-xl font-bold text-[#10233f]">
                          {item.score === null
                            ? "Not available"
                            : `${item.score}${item.maxScore !== null ? ` / ${item.maxScore}` : ""}`}
                        </p>
                      </div>

                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Started
                        </p>
                        <p className="mt-1 text-sm font-medium text-slate-700">
                          {new Date(item.started_at).toLocaleString(
                            "en-NG",
                            { timeZone: "Africa/Lagos" }
                          )}
                        </p>
                      </div>

                      <div className="sm:col-span-2">
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Submitted
                        </p>
                        <p className="mt-1 text-sm text-slate-700">
                          {item.submitted_at
                            ? new Date(item.submitted_at).toLocaleString(
                                "en-NG",
                                { timeZone: "Africa/Lagos" }
                              )
                            : "Not submitted yet"}
                        </p>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <footer className="mt-10 border-t border-slate-200 py-6 text-center text-xs text-slate-400">
          MICAN SCHOOLS CONNECT · Student Quiz History
        </footer>
      </div>
    </main>
  );
}
