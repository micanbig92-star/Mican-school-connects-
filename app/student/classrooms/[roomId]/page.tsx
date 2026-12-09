
import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import AssignmentSubmissionForm from "./assignment-submission-form";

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

  // Create temporary links only for assignment files in this
  // student's own school and this exact classroom.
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
    <main className="min-h-screen bg-slate-950 px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/student/classrooms"
          className="text-sm font-medium text-blue-400 hover:text-blue-300"
        >
          ← Back to My Classrooms
        </Link>

        <header className="mt-5 rounded-2xl border border-slate-700 bg-slate-900 p-6">
          <p className="text-sm font-bold tracking-widest text-blue-400">
            MICAN SCHOOLS CONNECT
          </p>

          <h1 className="mt-3 text-3xl font-bold">{room.title}</h1>

          <p className="mt-2 text-sm text-slate-400">
            {school.school_name}
          </p>

          <p className="mt-4 text-slate-300">
            {room.description || "Welcome to your classroom."}
          </p>

          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-800 p-4">
              <p className="text-sm text-slate-400">Learning materials</p>
              <p className="mt-2 text-2xl font-bold">
                {materials.length}
              </p>
            </div>

            <div className="rounded-xl bg-slate-800 p-4">
              <p className="text-sm text-slate-400">Assignments</p>
              <p className="mt-2 text-2xl font-bold">
                {assignments.length}
              </p>
            </div>

            <div className="rounded-xl bg-slate-800 p-4">
              <p className="text-sm text-slate-400">Quizzes</p>
              <p className="mt-2 text-2xl font-bold">
                {quizzes.length}
              </p>
            </div>
          </div>
        </header>

        <section className="mt-6 rounded-2xl border border-slate-700 bg-slate-900 p-6">
          <h2 className="text-xl font-bold">Learning Materials</h2>

          <p className="mt-2 text-sm text-slate-400">
            Notes and resources published by your teacher.
          </p>

          {materialsWithSignedUrls.length === 0 ? (
            <p className="mt-5 rounded-xl bg-slate-800 p-5 text-slate-400">
              Your teacher has not published any learning materials yet.
            </p>
          ) : (
            <div className="mt-5 space-y-4">
              {materialsWithSignedUrls.map((material) => (
                <article
                  key={material.id}
                  className="rounded-xl border border-slate-700 bg-slate-800 p-5"
                >
                  <h3 className="text-lg font-semibold">
                    {material.title}
                  </h3>

                  <div className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-300">
                    {material.body}
                  </div>

                  {material.attachment_signed_url && (
                    <a
                      href={material.attachment_signed_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-4 inline-flex text-sm font-semibold text-blue-300 hover:text-blue-200"
                    >
                      Open learning attachment →
                    </a>
                  )}

                  {material.attachment_url &&
                    !material.attachment_signed_url && (
                      <p className="mt-4 text-sm text-amber-300">
                        This attachment is temporarily unavailable. Please
                        contact your teacher.
                      </p>
                    )}

                  <p className="mt-4 text-xs text-slate-500">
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

        <section className="mt-6 rounded-2xl border border-slate-700 bg-slate-900 p-6">
          <h2 className="text-xl font-bold">My Assignments</h2>

          <p className="mt-2 text-sm text-slate-400">
            Read each assignment and submit your answer before the deadline.
          </p>

          {assignmentsWithSignedUrls.length === 0 ? (
            <p className="mt-5 rounded-xl bg-slate-800 p-5 text-slate-400">
              There are no published assignments yet.
            </p>
          ) : (
            <div className="mt-5 space-y-4">
              {assignmentsWithSignedUrls.map((assignment) => {
                const submission = submissionByAssignment.get(
                  assignment.id
                );

                return (
                  <article
                    key={assignment.id}
                    className="rounded-xl border border-slate-700 bg-slate-800 p-5"
                  >
                    <h3 className="text-lg font-semibold">
                      {assignment.title}
                    </h3>

                    <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-300">
                      {assignment.instructions}
                    </p>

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
                    </div>

                    {assignment.attachment_signed_url && (
                      <a
                        href={assignment.attachment_signed_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-4 inline-flex text-sm font-semibold text-blue-300 hover:text-blue-200"
                      >
                        Open assignment attachment →
                      </a>
                    )}

                    {assignment.attachment_url &&
                      !assignment.attachment_signed_url && (
                        <p className="mt-4 text-sm text-amber-300">
                          This assignment attachment is temporarily
                          unavailable. Please contact your teacher.
                        </p>
                      )}

                    <AssignmentSubmissionForm
                      roomId={room.id}
                      assignmentId={assignment.id}
                      existingAnswer={submission?.answer_text}
                      submittedAt={submission?.submitted_at}
                      score={submission?.score}
                      feedback={submission?.feedback}
                      status={submission?.status}
                    />
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="mt-6 rounded-2xl border border-slate-700 bg-slate-900 p-6">
          <h2 className="text-xl font-bold">Classroom Quizzes</h2>

          <p className="mt-2 text-sm text-slate-400">
            Quizzes published by your teacher.
          </p>

          {quizzes.length === 0 ? (
            <p className="mt-5 rounded-xl bg-slate-800 p-5 text-slate-400">
              No quizzes have been published yet.
            </p>
          ) : (
            <div className="mt-5 space-y-4">
              {quizzes.map((quiz) => (
                <article
                  key={quiz.id}
                  className="rounded-xl border border-slate-700 bg-slate-800 p-5"
                >
                  <h3 className="text-lg font-semibold">{quiz.title}</h3>

                  <p className="mt-2 whitespace-pre-wrap text-sm text-slate-300">
                    {quiz.instructions || "No additional instructions."}
                  </p>

                  <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-400">
                    <span>
                      Duration: {quiz.duration_minutes} minutes
                    </span>
                    <span>Maximum score: {quiz.max_score}</span>
                  </div>

                  <p className="mt-3 text-xs text-slate-400">
                    Opens:{" "}
                    {quiz.opens_at
                      ? new Date(quiz.opens_at).toLocaleString("en-NG", {
                          timeZone: "Africa/Lagos",
                        })
                      : "Not specified"}
                  </p>

                  <p className="mt-1 text-xs text-slate-400">
                    Closes:{" "}
                    {quiz.closes_at
                      ? new Date(quiz.closes_at).toLocaleString("en-NG", {
                          timeZone: "Africa/Lagos",
                        })
                      : "Not specified"}
                  </p>

                  <p className="mt-4 rounded-lg bg-slate-900 p-3 text-xs text-amber-300">
                    Quiz-taking and automatic marking will be added in a
                    later classroom update.
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>

        <footer className="py-8 text-center text-sm text-slate-500">
          MICAN SCHOOLS CONNECT · Student Classroom
        </footer>
      </div>
    </main>
  );
}
