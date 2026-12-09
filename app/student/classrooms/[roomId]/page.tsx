
import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import AssignmentSubmissionForm from "./assignment-submission-form";
import QuizTaking from "./quiz-taking";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ roomId: string }>;
};

export default async function StudentClassroomWorkspace({
  params,
}: PageProps) {
  const { roomId } = await params;

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      roomId
    )
  ) {
    notFound();
  }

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

  const { data: enrolment } = await admin
    .from("classroom_room_enrolments")
    .select("id")
    .eq("school_id", student.school_id)
    .eq("student_id", student.id)
    .eq("room_id", roomId)
    .eq("status", "active")
    .maybeSingle();

  if (!enrolment) {
    notFound();
  }

  const { data: room, error: roomError } = await admin
    .from("classroom_rooms")
    .select("id, title, description, teacher_id, class_id")
    .eq("id", roomId)
    .eq("school_id", student.school_id)
    .eq("status", "active")
    .maybeSingle();

  if (roomError || !room) {
    notFound();
  }

  const [materialsResult, assignmentsResult, quizzesResult] =
    await Promise.all([
      admin
        .from("classroom_materials")
        .select("id, title, body, attachment_url, created_at")
        .eq("school_id", student.school_id)
        .eq("room_id", room.id)
        .eq("published", true)
        .order("created_at", { ascending: false }),

      admin
        .from("classroom_assignments")
        .select(
          "id, title, instructions, due_at, max_score, attachment_url, status, created_at"
        )
        .eq("school_id", student.school_id)
        .eq("room_id", room.id)
        .eq("status", "published")
        .order("created_at", { ascending: false }),

      admin
        .from("classroom_quizzes")
        .select(
          "id, title, instructions, duration_minutes, max_score, opens_at, closes_at"
        )
        .eq("school_id", student.school_id)
        .eq("room_id", room.id)
        .eq("status", "published")
        .order("created_at", { ascending: false }),
    ]);

  if (
    materialsResult.error ||
    assignmentsResult.error ||
    quizzesResult.error
  ) {
    throw new Error("Unable to load classroom learning content.");
  }

  const materials = materialsResult.data || [];

  const materialsWithSignedUrls = await Promise.all(
    materials.map(async (material) => {
      const path = material.attachment_url;

      if (!path || !path.startsWith(`${student.school_id}/${room.id}/`)) {
        return {
          ...material,
          attachment_signed_url: null as string | null,
        };
      }

      const { data, error } = await admin.storage
        .from("teacher-learning-materials")
        .createSignedUrl(path, 3600);

      return {
        ...material,
        attachment_signed_url: error ? null : data.signedUrl,
      };
    })
  );

  const assignments = assignmentsResult.data || [];

  const assignmentsWithSignedUrls = await Promise.all(
    assignments.map(async (assignment) => {
      const path = assignment.attachment_url;

      if (!path || !path.startsWith(`${student.school_id}/${room.id}/`)) {
        return {
          ...assignment,
          attachment_signed_url: null as string | null,
        };
      }

      const { data, error } = await admin.storage
        .from("teacher-learning-materials")
        .createSignedUrl(path, 3600);

      return {
        ...assignment,
        attachment_signed_url: error ? null : data.signedUrl,
      };
    })
  );

  const quizzes = quizzesResult.data || [];

  const assignmentIds = assignments.map((assignment) => assignment.id);

  const { data: submissions, error: submissionsError } =
    assignmentIds.length
      ? await admin
          .from("classroom_submissions")
          .select(
            "assignment_id, answer_text, submitted_at, score, feedback, status"
          )
          .eq("school_id", student.school_id)
          .eq("student_id", student.id)
          .in("assignment_id", assignmentIds)
      : { data: [], error: null };

  if (submissionsError) {
    throw new Error("Unable to load your assignment submissions.");
  }

  const submissionByAssignment = new Map(
    (submissions || []).map((submission) => [
      submission.assignment_id,
      submission,
    ])
  );

  return (
    <main className="min-h-screen bg-[#f4f6f9] text-slate-900">
      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-8">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-800">
              MICAN SCHOOLS CONNECT
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Student Learning Workspace
            </p>
          </div>

          <Link
            href="/student/classrooms"
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            ← My Classrooms
          </Link>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-4 py-7 sm:px-8">
        <header className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 bg-[#10233f] px-6 py-8 text-white sm:px-8">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-200">
              Classroom
            </p>

            <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
              {room.title}
            </h1>

            <p className="mt-2 text-sm text-slate-300">
              {school.school_name}
            </p>

            <p className="mt-5 max-w-3xl text-sm leading-7 text-slate-200">
              {room.description || "Welcome to your classroom workspace."}
            </p>
          </div>

          <div className="grid divide-y divide-slate-200 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Learning materials
              </p>
              <p className="mt-2 text-3xl font-bold text-slate-900">
                {materials.length}
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Assignments
              </p>
              <p className="mt-2 text-3xl font-bold text-slate-900">
                {assignments.length}
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Published quizzes
              </p>
              <p className="mt-2 text-3xl font-bold text-slate-900">
                {quizzes.length}
              </p>
            </div>
          </div>
        </header>

        <section className="mt-8">
          <div className="mb-4">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-800">
              Study resources
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight">
              Learning Materials
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Notes and resources published by your teacher.
            </p>
          </div>

          {materialsWithSignedUrls.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 shadow-sm">
              Your teacher has not published any learning materials yet.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {materialsWithSignedUrls.map((material) => (
                <article
                  key={material.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <h3 className="text-lg font-bold text-slate-900">
                    {material.title}
                  </h3>

                  <div className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-600">
                    {material.body}
                  </div>

                  {material.attachment_signed_url && (
                    <a
                      href={material.attachment_signed_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-4 inline-flex rounded-lg border border-blue-200 px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50"
                    >
                      Open learning attachment →
                    </a>
                  )}

                  {material.attachment_url &&
                    !material.attachment_signed_url && (
                      <p className="mt-4 text-sm text-amber-700">
                        This attachment is temporarily unavailable. Please
                        contact your teacher.
                      </p>
                    )}

                  <p className="mt-4 text-xs text-slate-400">
                    Published:{" "}
                    {new Date(material.created_at).toLocaleDateString(
                      "en-NG",
                      { timeZone: "Africa/Lagos" }
                    )}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="mt-9">
          <div className="mb-4">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-800">
              Coursework
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight">
              My Assignments
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Complete your work and submit it before the deadline.
            </p>
          </div>

          {assignmentsWithSignedUrls.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 shadow-sm">
              There are no published assignments yet.
            </div>
          ) : (
            <div className="space-y-4">
              {assignmentsWithSignedUrls.map((assignment) => {
                const submission = submissionByAssignment.get(
                  assignment.id
                );

                return (
                  <article
                    key={assignment.id}
                    className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                  >
                    <h3 className="text-lg font-bold text-slate-900">
                      {assignment.title}
                    </h3>

                    <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-600">
                      {assignment.instructions}
                    </p>

                    <div className="mt-4 flex flex-wrap gap-5 text-xs text-slate-500">
                      <span>Maximum score: {assignment.max_score}</span>
                      <span>
                        Deadline:{" "}
                        {assignment.due_at
                          ? new Date(assignment.due_at).toLocaleString(
                              "en-NG",
                              { timeZone: "Africa/Lagos" }
                            )
                          : "Not specified"}
                      </span>
                    </div>

                    {assignment.attachment_signed_url && (
                      <a
                        href={assignment.attachment_signed_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-4 inline-flex rounded-lg border border-blue-200 px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50"
                      >
                        Open assignment attachment →
                      </a>
                    )}

                    {assignment.attachment_url &&
                      !assignment.attachment_signed_url && (
                        <p className="mt-4 text-sm text-amber-700">
                          This assignment attachment is temporarily
                          unavailable. Please contact your teacher.
                        </p>
                      )}

                    <div className="mt-5 border-t border-slate-100 pt-4">
                      <AssignmentSubmissionForm
                        roomId={room.id}
                        assignmentId={assignment.id}
                        existingAnswer={submission?.answer_text}
                        submittedAt={submission?.submitted_at}
                        score={submission?.score}
                        feedback={submission?.feedback}
                        status={submission?.status}
                      />
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="mt-9">
          <div className="mb-4">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-800">
              Assessment centre
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight">
              Classroom Quizzes
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Take quizzes published by your teacher. Your objective answers
              are marked automatically.
            </p>
          </div>

          {quizzes.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 shadow-sm">
              No quizzes have been published yet.
            </div>
          ) : (
            <div className="space-y-5">
              {quizzes.map((quiz) => (
                <article
                  key={quiz.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-bold text-slate-900">
                        {quiz.title}
                      </h3>
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                        {quiz.instructions || "No additional instructions."}
                      </p>
                    </div>

                    <span className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
                      Published
                    </span>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-5 border-y border-slate-100 py-3 text-sm text-slate-600">
                    <span>
                      Duration:{" "}
                      <strong className="text-slate-900">
                        {quiz.duration_minutes} minutes
                      </strong>
                    </span>
                    <span>
                      Maximum score:{" "}
                      <strong className="text-slate-900">
                        {quiz.max_score}
                      </strong>
                    </span>
                  </div>

                  <div className="mt-3 grid gap-2 text-xs text-slate-500 sm:grid-cols-2">
                    <p>
                      Opens:{" "}
                      {quiz.opens_at
                        ? new Date(quiz.opens_at).toLocaleString("en-NG", {
                            timeZone: "Africa/Lagos",
                          })
                        : "Not specified"}
                    </p>
                    <p>
                      Closes:{" "}
                      {quiz.closes_at
                        ? new Date(quiz.closes_at).toLocaleString("en-NG", {
                            timeZone: "Africa/Lagos",
                          })
                        : "Not specified"}
                    </p>
                  </div>

                  <QuizTaking
                    roomId={room.id}
                    quizId={quiz.id}
                    title={quiz.title}
                    durationMinutes={quiz.duration_minutes}
                    maxScore={Number(quiz.max_score)}
                    opensAt={quiz.opens_at}
                    closesAt={quiz.closes_at}
                  />
                </article>
              ))}
            </div>
          )}
        </section>

        <footer className="mt-10 border-t border-slate-200 py-6 text-center text-xs text-slate-400">
          MICAN SCHOOLS CONNECT · Student Learning Workspace
        </footer>
      </div>
    </main>
  );
}
