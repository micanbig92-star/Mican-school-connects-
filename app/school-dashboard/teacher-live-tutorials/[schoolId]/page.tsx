
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSchoolManager } from "@/lib/supabase/school-manager";

type Props = {
  params: Promise<{ schoolId: string }>;
};

export const dynamic = "force-dynamic";

export default async function SchoolTeacherLiveAttendance({ params }: Props) {
  const { schoolId } = await params;
  const { admin, school } = await requireSchoolManager(schoolId);

  const { data: sessions, error: sessionsError } = await admin
    .from("teacher_live_tutorials")
    .select(
      "id, title, subject, topic, class_id, teacher_id, scheduled_start, scheduled_end, status"
    )
    .eq("school_id", schoolId)
    .order("scheduled_start", { ascending: false });

  if (sessionsError) notFound();

  const sessionIds = (sessions || []).map((session) => session.id);

  const { data: attendance, error: attendanceError } =
    sessionIds.length > 0
      ? await admin
          .from("teacher_live_tutorial_attendance")
          .select(
            "id, tutorial_id, student_id, joined_at, left_at"
          )
          .eq("school_id", schoolId)
          .in("tutorial_id", sessionIds)
          .order("joined_at", { ascending: false })
      : { data: [], error: null };

  if (attendanceError) notFound();

  const studentIds = [
    ...new Set((attendance || []).map((item) => item.student_id)),
  ];

  const teacherIds = [
    ...new Set((sessions || []).map((item) => item.teacher_id)),
  ];

  const classIds = [
    ...new Set((sessions || []).map((item) => item.class_id)),
  ];

  const [{ data: students }, { data: teachers }, { data: classes }] =
    await Promise.all([
      studentIds.length
        ? admin
            .from("students")
            .select("id, full_name, admission_number")
            .eq("school_id", schoolId)
            .in("id", studentIds)
        : Promise.resolve({ data: [] }),

      teacherIds.length
        ? admin
            .from("teachers")
            .select("id, full_name")
            .eq("school_id", schoolId)
            .in("id", teacherIds)
        : Promise.resolve({ data: [] }),

      classIds.length
        ? admin
            .from("school_classes")
            .select("id, class_name, arm")
            .eq("school_id", schoolId)
            .in("id", classIds)
        : Promise.resolve({ data: [] }),
    ]);

  const studentMap = new Map(
    (students || []).map((item) => [item.id, item])
  );

  const teacherMap = new Map(
    (teachers || []).map((item) => [item.id, item])
  );

  const classMap = new Map(
    (classes || []).map((item) => [item.id, item])
  );

  const attendanceBySession = new Map<string, typeof attendance>();

  for (const record of attendance || []) {
    const current = attendanceBySession.get(record.tutorial_id) || [];
    current.push(record);
    attendanceBySession.set(record.tutorial_id, current);
  }

  const dateTime = (value: string) =>
    new Date(value).toLocaleString("en-NG", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Africa/Lagos",
    });

  return (
    <main className="school-dashboard-page">
      <div className="dashboard-container">
        <header className="dashboard-header">
          <div>
            <p className="dashboard-brand">MICAN SCHOOLS CONNECT</p>
            <span className="dashboard-label">
              TEACHER LIVE TUTORIAL ATTENDANCE
            </span>
          </div>
          <Link href="/school-dashboard" className="dashboard-signout">
            Back to dashboard
          </Link>
        </header>

        <section className="dashboard-welcome">
          <p className="dashboard-kicker">SCHOOL ATTENDANCE CONTROL</p>
          <h1>Teacher Live Tutorial Attendance</h1>
          <p>
            {school.school_name} — view students who joined your school's
            teacher-created live lessons.
          </p>
        </section>

        {!sessions?.length ? (
          <section className="dashboard-section">
            <h2>No teacher live tutorials yet</h2>
            <p>No sessions have been scheduled by your school's teachers.</p>
          </section>
        ) : (
          sessions.map((session) => {
            const records = attendanceBySession.get(session.id) || [];
            const classItem = classMap.get(session.class_id);
            const teacher = teacherMap.get(session.teacher_id);

            return (
              <section className="dashboard-section" key={session.id}>
                <div className="dashboard-section-heading">
                  <div>
                    <p className="dashboard-kicker">
                      {session.subject} · {session.topic}
                    </p>
                    <h2>{session.title}</h2>
                    <p>
                      Class: {classItem
                        ? `${classItem.class_name} ${classItem.arm || ""}`
                        : "Unavailable"}
                      {" · "}Teacher: {teacher?.full_name || "Unavailable"}
                    </p>
                    <p>
                      {dateTime(session.scheduled_start)} –{" "}
                      {dateTime(session.scheduled_end)}
                    </p>
                  </div>
                  <span className="dashboard-approved">
                    {session.status}
                  </span>
                </div>

                <div className="dashboard-stats">
                  <article className="dashboard-stat">
                    <p>Recorded student connections</p>
                    <strong>{records.length}</strong>
                  </article>
                  <article className="dashboard-stat">
                    <p>Currently connected</p>
                    <strong>
                      {records.filter((record) => !record.left_at).length}
                    </strong>
                  </article>
                </div>

                {!records.length ? (
                  <p className="live-notice">
                    No student attendance has been recorded for this session.
                  </p>
                ) : (
                  <div className="mt-5 overflow-x-auto">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr>
                          <th className="border-b p-3">Student</th>
                          <th className="border-b p-3">Admission number</th>
                          <th className="border-b p-3">Joined</th>
                          <th className="border-b p-3">Left</th>
                          <th className="border-b p-3">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {records.map((record) => {
                          const student = studentMap.get(record.student_id);

                          return (
                            <tr key={record.id}>
                              <td className="border-b p-3">
                                {student?.full_name || "Student unavailable"}
                              </td>
                              <td className="border-b p-3">
                                {student?.admission_number || "—"}
                              </td>
                              <td className="border-b p-3">
                                {dateTime(record.joined_at)}
                              </td>
                              <td className="border-b p-3">
                                {record.left_at
                                  ? dateTime(record.left_at)
                                  : "—"}
                              </td>
                              <td className="border-b p-3">
                                {record.left_at ? "Left" : "Connected"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            );
          })
        )}
      </div>
    </main>
  );
}
