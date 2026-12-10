
import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import GradingForm from "./grading-form";
import MaterialManager from "./material-manager";
import AssignmentManager from "./assignment-manager";
import QuizManager from "./quiz-manager";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ roomId: string }>;
};

export default async function TeacherClassroomPage({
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

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) redirect("/sign-in");

  const admin = createAdminClient();

  const { data: teacher, error: teacherError } = await admin
    .from("teachers")
    .select("id, school_id, full_name, status, must_change_password")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (teacherError || !teacher || teacher.status !== "active") {
    redirect("/sign-in");
  }

  if (teacher.must_change_password) {
    redirect("/teacher/change-password");
  }

  const { data: school } = await admin
    .from("schools")
    .select("id, school_name")
    .eq("id", teacher.school_id)
    .eq("status", "approved")
    .maybeSingle();

  if (!school) redirect("/sign-in");

  const { data: membership } = await admin
    .from("school_memberships")
    .select("id")
    .eq("user_id", user.id)
    .eq("school_id", teacher.school_id)
    .eq("role", "teacher")
    .eq("status", "active")
    .maybeSingle();

  if (!membership) redirect("/sign-in");

  // Teachers can access only their own classrooms.
  const { data: room, error: roomError } = await admin
    .from("classroom_rooms")
    .select("id, title, description, class_id, status, created_at")
    .eq("id", roomId)
    .eq("school_id", teacher.school_id)
    .eq("teacher_id", teacher.id)
    .maybeSingle();

  if (roomError || !room) notFound();

  // Load learning materials belonging to this teacher and classroom.
  const { data: materials, error: materialsError } = await admin
    .from("classroom_materials")
    .select("id, title, body, attachment_url, published, created_at")
    .eq("school_id", teacher.school_id)
    .eq("room_id", room.id)
    .eq("teacher_id", teacher.id)
    .order("created_at", { ascending: false });

  if (materialsError) {
    throw new Error("Unable to load classroom learning materials.");
  }

  // Load assignments belonging to this classroom.
  const { data: assignments, error: assignmentsError } = await admin
    .from("classroom_assignments")
    .select(
      "id, title, instructions, due_at, max_score, status, created_at, attachment_url"
    )
    .eq("school_id", teacher.school_id)
    .eq("room_id", room.id)
    .eq("teacher_id", teacher.id)
    .order("created_at", { ascending: false });

  if (assignmentsError) {
    throw new Error("Unable to load classroom assignments.");
  }

  // Load quizzes belonging only to this teacher and classroom.
  const { data: quizzes, error: quizzesError } = await admin
    .from("classroom_quizzes")
    .select(
      "id, title, instructions, questions, duration_minutes, max_score, opens_at, closes_at, status, created_at"
    )
    .eq("school_id", teacher.school_id)
    .eq("room_id", room.id)
    .eq("teacher_id", teacher.id)
    .order("created_at", { ascending: false });

  if (quizzesError) {
    throw new Error("Unable to load classroom quizzes.");
  }

  const assignmentIds = (assignments || []).map((item) => item.id);

  // Load submissions for assignments in this classroom.
  const { data: submissions, error: submissionsError } =
    assignmentIds.length > 0
      ? await admin
          .from("classroom_submissions")
          .select(
            "id, assignment_id, student_id, answer_text, attachment_url, submitted_at, score, feedback, status"
          )
          .eq("school_id", teacher.school_id)
          .in("assignment_id", assignmentIds)
          .order("submitted_at", { ascending: false })
      : { data: [], error: null };

  if (submissionsError) {
    throw new Error("Unable to load student submissions.");
  }

  // Create temporary links only for attachments belonging to
  // this school, classroom and submitting student.
  const submissionsWithSignedUrls = await Promise.all(
    (submissions || []).map(async (submission) => {
      const path = submission.attachment_url;

      const expectedPrefix =
        `${teacher.school_id}/${room.id}/${submission.student_id}/`;

      if (
        !path ||
        !path.startsWith(expectedPrefix) ||
        path.includes("..") ||
        path.startsWith("/")
      ) {
        return {
          ...submission,
          attachment_signed_url: null as string | null,
        };
      }

      const { data, error } = await admin.storage
        .from("teacher-learning-materials")
        .createSignedUrl(path, 3600);

      return {
        ...submission,
        attachment_signed_url: error ? null : data.signedUrl,
      };
    })
  );

  // Load only students from this teacher's school.
  const studentIds = [
    ...new Set((submissions || []).map((item) => item.student_id)),
  ];

  const { data: students, error: studentsError } =
    studentIds.length > 0
      ? await admin
          .from("students")
          .select("id, full_name, admission_number")
          .eq("school_id", teacher.school_id)
          .in("id", studentIds)
      : { data: [], error: null };

  if (studentsError) {
    throw new Error("Unable to load student details.");
  }

  const studentById = new Map(
    (students || []).map((student) => [student.id, student])
  );

  const submissionsByAssignment = new Map<
    string,
    typeof submissionsWithSignedUrls
  >();

  for (const submission of submissionsWithSignedUrls) {
    const current =
      submissionsByAssignment.get(submission.assignment_id) || [];

    current.push(submission);
    submissionsByAssignment.set(submission.assignment_id, current);
  }

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/teacher-portal"
          className="text-sm font-semibold text-blue-400 hover:text-blue-300"
        >
          ← Back to Teacher Portal
        </Link>

        <header className="mt-5 rounded-2xl border border-slate-700 bg-slate-900 p-6">
          <p className="text-sm font-bold tracking-widest text-blue-400">
            MICAN SCHOOLS CONNECT
          </p>

          <h1 className="mt-3 text-3xl font-bold">{room.title}</h1>

          <p className="mt-2 text-slate-400">{school.school_name}</p>

          <p className="mt-4 text-slate-300">
            {room.description || "Your classroom workspace."}
          </p>

          <p className="mt-3 text-sm text-slate-400">
            Teacher: {teacher.full_name}
          </p>
        </header>

        {/* Learning materials manager */}
        <div className="mt-6">
          <MaterialManager
            roomId={room.id}
            materials={materials || []}
          />
        </div>

        {/* Assignment creation and management */}
        <div className="mt-6">
          <AssignmentManager
            roomId={room.id}
            assignments={assignments || []}
          />
        </div>

        {/* Objective quiz creation and management */}
        <div className="mt-6">
          <QuizManager
            roomId={room.id}
            quizzes={quizzes || []}
          />
        </div>

        {/* Student submissions and grading */}
        <section className="mt-6 rounded-2xl border border-slate-700 bg-slate-900 p-6">
          <h2 className="text-xl font-bold">
            Student submissions and grading
          </h2>

          <p className="mt-2 text-sm text-slate-400">
            Review student work, open uploaded attachments, award scores,
            give feedback, or return work for correction.
          </p>

          {!assignments || assignments.length === 0 ? (
            <p className="mt-5 rounded-xl bg-slate-800 p-5 text-slate-400">
              No assignments have been created for this classroom yet.
            </p>
          ) : (
            <div className="mt-5 space-y-5">
              {assignments.map((assignment) => {
                const assignmentSubmissions =
                  submissionsByAssignment.get(assignment.id) || [];

                return (
                  <article
                    key={assignment.id}
                    className="rounded-xl border border-slate-700 bg-slate-800 p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-bold">
                          {assignment.title}
                        </h3>

                        <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-slate-300">
                          {assignment.instructions}
                        </p>
                      </div>

                      <span className="rounded-full bg-slate-900 px-3 py-1 text-xs text-blue-300">
                        {assignment.status}
                      </span>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-400">
                      <span>
                        Maximum score: {assignment.max_score}
                      </span>

                      <span>
                        Deadline:{" "}
                        {assignment.due_at
                          ? new Date(assignment.due_at).toLocaleString(
                              "en-NG",
                              { timeZone: "Africa/Lagos" }
                            )
                          : "Not specified"}
                      </span>

                      <span>
                        Submissions: {assignmentSubmissions.length}
                      </span>
                    </div>

                    <div className="mt-5 border-t border-slate-700 pt-5">
                      <h4 className="font-semibold">Student work</h4>

                      {assignmentSubmissions.length === 0 ? (
                        <p className="mt-3 rounded-lg bg-slate-900 p-4 text-sm text-slate-400">
                          No student has submitted this assignment yet.
                        </p>
                      ) : (
                        <div className="mt-4 space-y-4">
                          {assignmentSubmissions.map((submission) => {
                            const student = studentById.get(
                              submission.student_id
                            );

                            return (
                              <div
                                key={submission.id}
                                className="rounded-lg border border-slate-700 bg-slate-900 p-4"
                              >
                                <div className="flex flex-wrap justify-between gap-2">
                                  <div>
                                    <p className="font-semibold">
                                      {student?.full_name || "Student"}
                                    </p>

                                    <p className="text-xs text-slate-400">
                                      Admission number:{" "}
                                      {student?.admission_number ||
                                        "Unavailable"}
                                    </p>
                                  </div>

                                  <span className="text-xs text-blue-300">
                                    {submission.status}
                                  </span>
                                </div>

                                <p className="mt-4 text-xs text-slate-400">
                                  Submitted:{" "}
                                  {submission.submitted_at
                                    ? new Date(
                                        submission.submitted_at
                                      ).toLocaleString("en-NG", {
                                        timeZone: "Africa/Lagos",
                                      })
                                    : "Not available"}
                                </p>

                                <div className="mt-3 whitespace-pre-wrap rounded-lg bg-slate-800 p-4 text-sm leading-7 text-slate-200">
                                  {submission.answer_text ||
                                    "No written answer provided."}
                                </div>

                                {submission.attachment_signed_url && (
                                  <a
                                    href={submission.attachment_signed_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="mt-3 inline-flex rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-600"
                                  >
                                    Open student's attachment
                                  </a>
                                )}

                                {submission.attachment_url &&
                                  !submission.attachment_signed_url && (
                                    <p className="mt-3 text-sm text-amber-300">
                                      This attachment is temporarily
                                      unavailable.
                                    </p>
                                  )}

                                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                                  <p className="rounded-lg bg-slate-800 p-3 text-sm">
                                    Score:{" "}
                                    {submission.score === null
                                      ? "Not marked"
                                      : `${submission.score} / ${assignment.max_score}`}
                                  </p>

                                  <p className="rounded-lg bg-slate-800 p-3 text-sm">
                                    Feedback:{" "}
                                    {submission.feedback ||
                                      "No feedback yet"}
                                  </p>
                                </div>

                                <GradingForm
                                  submissionId={submission.id}
                                  roomId={room.id}
                                  maxScore={Number(assignment.max_score)}
                                  status={submission.status}
                                />
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <footer className="py-8 text-center text-sm text-slate-500">
          MICAN SCHOOLS CONNECT · Teacher Classroom
        </footer>
      </div>
    </main>
  );
}
