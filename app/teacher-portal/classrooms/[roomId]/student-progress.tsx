
type ProgressStudent = {
  id: string;
  full_name: string;
  admission_number: string;
  status: string | null;
};

type ProgressAssignment = {
  id: string;
  title: string;
  status: string;
  max_score: number | string;
};

type ProgressSubmission = {
  assignment_id: string;
  student_id: string;
  score: number | string | null;
  status: string;
};

type ProgressQuiz = {
  id: string;
  title: string;
  status: string;
  max_score: number | string;
};

type ProgressAttempt = {
  quiz_id: string;
  student_id: string;
  score: number | string | null;
  status: string;
};

function percentage(score: number, maximum: number) {
  if (!Number.isFinite(score) || !Number.isFinite(maximum) || maximum <= 0) {
    return null;
  }

  return Math.round((score / maximum) * 100);
}

function average(values: number[]) {
  if (values.length === 0) return null;

  return Math.round(
    values.reduce((total, value) => total + value, 0) / values.length
  );
}

export default function StudentProgress({
  students,
  assignments,
  submissions,
  quizzes,
  attempts,
}: {
  students: ProgressStudent[];
  assignments: ProgressAssignment[];
  submissions: ProgressSubmission[];
  quizzes: ProgressQuiz[];
  attempts: ProgressAttempt[];
}) {
  const activeStudents = students.filter(
    (student) => student.status === "active"
  );

  const publishedAssignments = assignments.filter(
    (assignment) => assignment.status === "published"
  );

  const publishedQuizzes = quizzes.filter(
    (quiz) => quiz.status === "published"
  );

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
            Academic performance
          </p>
          <h2 className="mt-1 text-xl font-bold text-[#10213f]">
            Student Progress Overview
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
            Monitor assignment completion, marked work and quiz performance
            for students enrolled in this classroom.
          </p>
        </div>

        <div className="rounded-xl bg-blue-50 px-4 py-3 text-center">
          <p className="text-2xl font-extrabold text-blue-800">
            {activeStudents.length}
          </p>
          <p className="text-xs font-semibold text-blue-700">
            Active students
          </p>
        </div>
      </div>

      {activeStudents.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <p className="font-semibold text-slate-700">
            No active students to display.
          </p>
          <p className="mt-2 text-sm text-slate-500">
            Student progress will appear when students join this classroom.
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {activeStudents.map((student) => {
            const studentSubmissions = submissions.filter(
              (item) => item.student_id === student.id
            );

            const studentAttempts = attempts.filter(
              (item) => item.student_id === student.id
            );

            const assignmentSubmissionById = new Map(
              studentSubmissions.map((item) => [item.assignment_id, item])
            );

            const submittedAssignments = publishedAssignments.filter(
              (assignment) =>
                assignmentSubmissionById.has(assignment.id)
            );

            const markedAssignments = submittedAssignments.filter(
              (assignment) => {
                const submission = assignmentSubmissionById.get(
                  assignment.id
                );

                return (
                  submission?.status === "marked" &&
                  submission.score !== null
                );
              }
            );

            const assignmentPercentages = markedAssignments
              .map((assignment) => {
                const submission = assignmentSubmissionById.get(
                  assignment.id
                );

                return percentage(
                  Number(submission?.score),
                  Number(assignment.max_score)
                );
              })
              .filter((value): value is number => value !== null);

            const quizAttemptById = new Map(
              studentAttempts.map((item) => [item.quiz_id, item])
            );

            const attemptedQuizzes = publishedQuizzes.filter(
              (quiz) => quizAttemptById.has(quiz.id)
            );

            const markedQuizPercentages = attemptedQuizzes
              .map((quiz) => {
                const attempt = quizAttemptById.get(quiz.id);

                if (
                  !attempt ||
                  !["marked", "submitted"].includes(attempt.status) ||
                  attempt.score === null
                ) {
                  return null;
                }

                return percentage(
                  Number(attempt.score),
                  Number(quiz.max_score)
                );
              })
              .filter((value): value is number => value !== null);

            const assignmentAverage = average(assignmentPercentages);
            const quizAverage = average(markedQuizPercentages);

            const completedWork =
              markedAssignments.length + markedQuizPercentages.length;

            const totalWork =
              publishedAssignments.length + publishedQuizzes.length;

            const completionRate =
              totalWork > 0
                ? Math.round((completedWork / totalWork) * 100)
                : 0;

            return (
              <article
                key={student.id}
                className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-[#10213f]">
                      {student.full_name}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      Admission number: {student.admission_number}
                    </p>
                  </div>

                  <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-bold text-green-700">
                    Active
                  </span>
                </div>

                <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <p className="text-xs font-semibold text-slate-500">
                      Assignments submitted
                    </p>
                    <p className="mt-2 text-xl font-extrabold text-[#10213f]">
                      {submittedAssignments.length}/{publishedAssignments.length}
                    </p>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <p className="text-xs font-semibold text-slate-500">
                      Assignments marked
                    </p>
                    <p className="mt-2 text-xl font-extrabold text-[#10213f]">
                      {markedAssignments.length}/{publishedAssignments.length}
                    </p>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <p className="text-xs font-semibold text-slate-500">
                      Quizzes attempted
                    </p>
                    <p className="mt-2 text-xl font-extrabold text-[#10213f]">
                      {attemptedQuizzes.length}/{publishedQuizzes.length}
                    </p>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <p className="text-xs font-semibold text-slate-500">
                      Completed work
                    </p>
                    <p className="mt-2 text-xl font-extrabold text-[#10213f]">
                      {completionRate}%
                    </p>
                  </div>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg bg-white p-4">
                    <p className="text-xs font-semibold text-slate-500">
                      Assignment average
                    </p>
                    <p className="mt-2 text-2xl font-extrabold text-blue-800">
                      {assignmentAverage === null
                        ? "—"
                        : `${assignmentAverage}%`}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Based on marked assignments only
                    </p>
                  </div>

                  <div className="rounded-lg bg-white p-4">
                    <p className="text-xs font-semibold text-slate-500">
                      Quiz average
                    </p>
                    <p className="mt-2 text-2xl font-extrabold text-blue-800">
                      {quizAverage === null ? "—" : `${quizAverage}%`}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Based on completed, marked quizzes only
                    </p>
                  </div>
                </div>

                <div className="mt-4">
                  <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-600">
                    <span>Overall completed work</span>
                    <span>{completionRate}%</span>
                  </div>

                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all"
                      style={{ width: `${completionRate}%` }}
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <p className="mt-5 text-xs leading-5 text-slate-500">
        Performance percentages use the recorded marks. Unmarked submissions
        and unfinished quiz attempts are not included in score averages.
      </p>
    </section>
  );
}
