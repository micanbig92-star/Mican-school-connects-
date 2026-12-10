
import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import GradingForm from "./grading-form";
import MaterialManager from "./material-manager";
import AssignmentManager from "./assignment-manager";
import QuizManager from "./quiz-manager";
import StudentRoster from "./student-roster";
import StudentProgress from "./student-progress";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ roomId: string }>;
};

export default async function TeacherClassroomPage({ params }: PageProps) {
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

  const { data: room, error: roomError } = await admin
    .from("classroom_rooms")
    .select("id, title, description, class_id, status, created_at")
    .eq("id", roomId)
    .eq("school_id", teacher.school_id)
    .eq("teacher_id", teacher.id)
    .maybeSingle();

  if (roomError || !room) notFound();

  // Load enrolments belonging only to this teacher's classroom and school.
  const { data: enrolments, error: enrolmentsError } = await admin
    .from("classroom_room_enrolments")
    .select("student_id, status, enrolled_at, enrolled_via")
    .eq("school_id", teacher.school_id)
    .eq("room_id", room.id)
    .order("enrolled_at", { ascending: false });

  if (enrolmentsError) {
    throw new Error("Unable to load classroom student enrolments.");
  }

  const enrolledStudentIds = [
    ...new Set((enrolments || []).map((item) => item.student_id)),
  ];

  // Fetch student details only from the teacher's own school.
  const { data: rosterStudentRecords, error: rosterStudentsError } =
    enrolledStudentIds.length > 0
      ? await admin
          .from("students")
          .select("id, full_name, admission_number")
          .eq("school_id", teacher.school_id)
          .in("id", enrolledStudentIds)
      : { data: [], error: null };

  if (rosterStudentsError) {
    throw new Error("Unable to load classroom student details.");
  }

  const rosterStudentById = new Map(
    (rosterStudentRecords || []).map((student) => [student.id, student])
  );

  const rosterStudents = (enrolments || [])
    .map((enrolment) => {
      const student = rosterStudentById.get(enrolment.student_id);

      // Do not display an enrolment if its student record cannot
      // be confirmed as belonging to this school.
      if (!student) return null;

      return {
        id: enrolment.student_id,
        full_name: student.full_name || "Student",
        admission_number: student.admission_number || "Unavailable",
        status: enrolment.status,
        enrolled_at: enrolment.enrolled_at,
        enrolled_via: enrolment.enrolled_via,
      };
    })
    .filter((student): student is NonNullable<typeof student> => student !== null);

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

  // Load quiz attempts only for quizzes in this classroom and this school.
  const quizIds = (quizzes || []).map((quiz) => quiz.id);

  const { data: quizAttempts, error: quizAttemptsError } =
    quizIds.length > 0
      ? await admin
          .from("classroom_quiz_attempts")
          .select("quiz_id, student_id, score, status")
          .eq("school_id", teacher.school_id)
          .in("quiz_id", quizIds)
      : { data: [], error: null };

  if (quizAttemptsError) {
    throw new Error("Unable to load student quiz progress.");
  }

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

  const submissionStudentIds = [
    ...new Set((submissions || []).map((item) => item.student_id)),
  ];

  const { data: submissionStudents, error: submissionStudentsError } =
    submissionStudentIds.length > 0
      ? await admin
          .from("students")
          .select("id, full_name, admission_number")
          .eq("school_id", teacher.school_id)
          .in("id", submissionStudentIds)
      : { data: [], error: null };

  if (submissionStudentsError) {
    throw new Error("Unable to load student details.");
  }

  const studentById = new Map(
    (submissionStudents || []).map((student) => [student.id, student])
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
    <main className="min-h-screen bg-[#f4f6fa] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#10213f] text-lg font-black text-white">
              M
            </div>
            <div>
              <p className="text-sm font-extrabold tracking-wide text-[#10213f]">
                MICAN SCHOOLS CONNECT
              </p>
              <p className="text-xs text-slate-500">
                Teacher Classroom Workspace
              </p>
            </div>
          </div>

          <Link
            href="/teacher-portal"
            className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            ← Dashboard
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-7 sm:px-8 sm:py-10">
        <section className="relative overflow-hidden rounded-3xl bg-[#10213f] p-6 text-white shadow-xl sm:p-9">
          <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full border-[35px] border-white/5" />

          <div className="relative">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-300">
              Classroom workspace
            </p>
            <h1 className="mt-4 text-3xl font-bold sm:text-4xl">
              {room.title}
            </h1>
            <p className="mt-3 text-sm text-slate-300">
              {school.school_name}
            </p>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-300">
              {room.description ||
                "Manage learning activities and student work in this classroom."}
            </p>
            <div className="mt-6 flex flex-wrap gap-3 text-sm">
              <span className="rounded-lg border border-white/20 bg-white/10 px-4 py-2">
                Teacher: {teacher.full_name}
              </span>
              <span className="rounded-lg border border-white/20 bg-white/10 px-4 py-2 capitalize">
                Status: {room.status}
              </span>
            </div>
          </div>
        </section>

        <section className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-semibold text-slate-500">
              Learning materials
            </p>
            <p className="mt-2 text-3xl font-extrabold text-[#10213f]">
              {materials?.length || 0}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-semibold text-slate-500">Assignments</p>
            <p className="mt-2 text-3xl font-extrabold text-[#10213f]">
              {assignments?.length || 0}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-semibold text-slate-500">Quizzes</p>
            <p className="mt-2 text-3xl font-extrabold text-[#10213f]">
              {quizzes?.length || 0}
            </p>
          </div>
        </section>

        <section className="mt-8 space-y-8">
          <StudentRoster students={rosterStudents} />

          <StudentProgress
            students={rosterStudents}
            assignments={assignments || []}
            submissions={(submissions || []).map((submission) => ({
              assignment_id: submission.assignment_id,
              student_id: submission.student_id,
              score: submission.score,
              status: submission.status,
            }))}
            quizzes={quizzes || []}
            attempts={quizAttempts || []}
          />

          <div>
            <div className="mb-4">
              <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                Learning resources
              </p>
              <h2 className="mt-1 text-xl font-bold text-[#10213f]">
                Learning materials
              </h2>
            </div>
            <MaterialManager roomId={room.id} materials={materials || []} />
          </div>

          <div>
            <div className="mb-4">
              <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                Class activities
              </p>
              <h2 className="mt-1 text-xl font-bold text-[#10213f]">
                Assignments
              </h2>
            </div>
            <AssignmentManager
              roomId={room.id}
              assignments={assignments || []}
            />
          </div>

          <div>
            <div className="mb-4">
              <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                Assessment tools
              </p>
              <h2 className="mt-1 text-xl font-bold text-[#10213f]">
                Quizzes and tests
              </h2>
            </div>
            <QuizManager roomId={room.id} quizzes={quizzes || []} />
          </div>
        </section>

        <section className="mt-9 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
              Student assessment
            </p>
            <h2 className="mt-1 text-xl font-bold text-[#10213f]">
              Student submissions and grading
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              Review student work, open uploaded attachments, award scores,
              provide feedback or return work for correction.
            </p>
          </div>

          {!assignments || assignments.length === 0 ? (
            <p className="mt-5 rounded-xl bg-slate-50 p-5 text-sm text-slate-500">
              No assignments have been created for this classroom yet.
            </p>
          ) : (
            <div className="mt-6 space-y-5">
              {assignments.map((assignment) => {
                const assignmentSubmissions =
                  submissionsByAssignment.get(assignment.id) || [];

                return (
                  <article
                    key={assignment.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50 p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-bold text-[#10213f]">
                          {assignment.title}
                        </h3>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-slate-600">
                          {assignment.instructions}
                        </p>
                      </div>
                      <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold capitalize text-blue-800">
                        {assignment.status}
                      </span>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-500">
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
                      <span>
                        Submissions: {assignmentSubmissions.length}
                      </span>
                    </div>

                    <div className="mt-5 border-t border-slate-200 pt-5">
                      <h4 className="font-bold text-[#10213f]">
                        Student work
                      </h4>

                      {assignmentSubmissions.length === 0 ? (
                        <p className="mt-3 rounded-xl bg-white p-4 text-sm text-slate-500">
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
                                className="rounded-xl border border-slate-200 bg-white p-4"
                              >
                                <div className="flex flex-wrap justify-between gap-2">
                                  <div>
                                    <p className="font-bold text-[#10213f]">
                                      {student?.full_name || "Student"}
                                    </p>
                                    <p className="text-xs text-slate-500">
                                      Admission number:{" "}
                                      {student?.admission_number ||
                                        "Unavailable"}
                                    </p>
                                  </div>
                                  <span className="text-xs font-semibold capitalize text-blue-700">
                                    {submission.status}
                                  </span>
                                </div>

                                <p className="mt-4 text-xs text-slate-500">
                                  Submitted:{" "}
                                  {submission.submitted_at
                                    ? new Date(
                                        submission.submitted_at
                                      ).toLocaleString("en-NG", {
                                        timeZone: "Africa/Lagos",
                                      })
                                    : "Not available"}
                                </p>

                                <div className="mt-3 whitespace-pre-wrap rounded-xl bg-slate-50 p-4 text-sm leading-7 text-slate-700">
                                  {submission.answer_text ||
                                    "No written answer provided."}
                                </div>

                                {submission.attachment_signed_url && (
                                  <a
                                    href={submission.attachment_signed_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="mt-3 inline-flex rounded-lg bg-[#10213f] px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-900"
                                  >
                                    Open student's attachment
                                  </a>
                                )}

                                {submission.attachment_url &&
                                  !submission.attachment_signed_url && (
                                    <p className="mt-3 text-sm text-amber-700">
                                      This attachment is temporarily unavailable.
                                    </p>
                                  )}

                                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                                  <p className="rounded-lg bg-slate-50 p-3 text-sm">
                                    <strong>Score:</strong>{" "}
                                    {submission.score === null
                                      ? "Not marked"
                                      : `${submission.score} / ${assignment.max_score}`}
                                  </p>
                                  <p className="rounded-lg bg-slate-50 p-3 text-sm">
                                    <strong>Feedback:</strong>{" "}
                                    {submission.feedback || "No feedback yet"}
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

        <footer className="mt-12 border-t border-slate-200 py-7 text-center">
          <p className="text-sm font-bold text-[#10213f]">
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
