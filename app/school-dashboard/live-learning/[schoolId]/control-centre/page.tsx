import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSchoolManager } from "@/lib/supabase/school-manager";
import ControlCentreAutoRefresh from "./auto-refresh";

type Props = {
  params: Promise<{ schoolId: string }>;
};

function formatDate(value: string | null) {
  if (!value) return "Still connected";

  return new Date(value).toLocaleString("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  });
}

function formatDuration(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const remaining = safe % 60;

  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${remaining}s`;
  return `${remaining}s`;
}

export const dynamic = "force-dynamic";

export default async function LiveTutorialControlCentre({
  params,
}: Props) {
  const { schoolId } = await params;

  const { admin, school } = await requireSchoolManager(schoolId);

  const { data: enrolments, error: enrolmentError } = await admin
    .from("live_tutorial_school_enrolments")
    .select("tutorial_id, status")
    .eq("school_id", schoolId)
    .eq("status", "participating");

  if (enrolmentError || !enrolments) {
    notFound();
  }

  const tutorialIds = [
    ...new Set(enrolments.map((item) => item.tutorial_id)),
  ];

  const [
    { data: tutorials, error: tutorialError },
    { data: students, error: studentError },
  ] = await Promise.all([
    tutorialIds.length
      ? admin
          .from("live_tutorials")
          .select(
            "id, title, subject, topic, scheduled_start, scheduled_end, status"
          )
          .in("id", tutorialIds)
          .eq("status", "published")
          .order("scheduled_start", { ascending: false })
      : Promise.resolve({ data: [], error: null }),

    admin
      .from("students")
      .select("id, full_name, admission_number, class_id")
      .eq("school_id", schoolId)
      .eq("status", "active")
      .is("archived_at", null)
      .is("deleted_at", null)
      .order("full_name", { ascending: true }),
  ]);

  if (tutorialError || studentError || !tutorials || !students) {
    notFound();
  }

  const [
    { data: attendance, error: attendanceError },
    { data: classes, error: classesError },
  ] = await Promise.all([
    tutorialIds.length
      ? admin
          .from("live_tutorial_attendance")
          .select(
            "id, tutorial_id, student_id, participant_sid, joined_at, left_at"
          )
          .eq("school_id", schoolId)
          .in("tutorial_id", tutorialIds)
          .order("joined_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),

    admin
      .from("school_classes")
      .select("id, class_name, arm")
      .eq("school_id", schoolId),
  ]);

  if (attendanceError || classesError || !attendance || !classes) {
    notFound();
  }

  const studentById = new Map(
    students.map((student) => [student.id, student])
  );

  const classById = new Map(
    classes.map((item) => [
      item.id,
      `${item.class_name} ${item.arm}`,
    ])
  );

  const attendanceByTutorial = new Map<string, typeof attendance>();

  for (const record of attendance) {
    const existing = attendanceByTutorial.get(record.tutorial_id) || [];
    existing.push(record);
    attendanceByTutorial.set(record.tutorial_id, existing);
  }

  const totalOnline = attendance.filter(
    (record) => record.left_at === null
  ).length;

  const totalAttendedStudents = new Set(
    attendance.map((record) => record.student_id)
  ).size;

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
              LIVE TUTORIAL CONTROL CENTRE
            </span>
          </div>

          <Link
            href={`/school-dashboard/live-learning/${schoolId}`}
            className="dashboard-signout"
          >
            Back to Live Learning
          </Link>
        </header>

        <section className="dashboard-welcome">
          <p className="dashboard-kicker">SCHOOL LIVE LEARNING</p>
          <h1>Live Tutorial Control Centre</h1>
          <p>{school.school_name}</p>
          <p>
            Monitor your school's tutorial attendance and student
            connections. This dashboard only displays records belonging
            to your school.
          </p>
        </section>

        {/* AUTOMATIC ATTENDANCE REFRESH */}
        <ControlCentreAutoRefresh />

        <section className="dashboard-stats">
          <article className="dashboard-stat">
            <span className="stat-icon">🎥</span>
            <p>Available tutorials</p>
            <strong>{tutorials.length}</strong>
          </article>

          <article className="dashboard-stat">
            <span className="stat-icon">🟢</span>
            <p>Currently connected</p>
            <strong>{totalOnline}</strong>
          </article>

          <article className="dashboard-stat">
            <span className="stat-icon">🎓</span>
            <p>Students who attended</p>
            <strong>{totalAttendedStudents}</strong>
          </article>

          <article className="dashboard-stat">
            <span className="stat-icon">👥</span>
            <p>Active school students</p>
            <strong>{students.length}</strong>
          </article>
        </section>

        <section className="dashboard-section">
          <div className="dashboard-section-heading">
            <div>
              <p className="dashboard-kicker">ATTENDANCE MONITOR</p>
              <h2>Your school's tutorials</h2>
            </div>
          </div>

          <p>
            Connection information is based on verified LiveKit attendance
            events. Attendance refreshes automatically while this page is open.
          </p>

          {tutorials.length === 0 ? (
            <div className="dashboard-module">
              <h3>No active tutorial access</h3>
              <p>
                Tutorials your school has joined will appear here when
                they are published.
              </p>
            </div>
          ) : (
            <div className="dashboard-modules">
              {tutorials.map((tutorial) => {
                const records =
                  attendanceByTutorial.get(tutorial.id) || [];

                const onlineRecords = records.filter(
                  (record) => record.left_at === null
                );

                const attendedIds = new Set(
                  records.map((record) => record.student_id)
                );

                const notAttended = students.filter(
                  (student) => !attendedIds.has(student.id)
                );

                return (
                  <article
                    className="dashboard-module"
                    key={tutorial.id}
                  >
                    <p className="dashboard-kicker">
                      {tutorial.subject}
                    </p>

                    <h3>{tutorial.title}</h3>
                    <p>{tutorial.topic}</p>

                    <p>
                      <strong>Starts:</strong>{" "}
                      {dateTime(tutorial.scheduled_start)}
                    </p>

                    <p>
                      <strong>Ends:</strong>{" "}
                      {dateTime(tutorial.scheduled_end)}
                    </p>

                    <div className="dashboard-stats">
                      <article className="dashboard-stat">
                        <p>Online connections</p>
                        <strong>{onlineRecords.length}</strong>
                      </article>

                      <article className="dashboard-stat">
                        <p>Students attended</p>
                        <strong>{attendedIds.size}</strong>
                      </article>

                      <article className="dashboard-stat">
                        <p>Not attended</p>
                        <strong>{notAttended.length}</strong>
                      </article>
                    </div>

                    <h4>Currently connected students</h4>

                    {onlineRecords.length === 0 ? (
                      <p>No active student connections recorded.</p>
                    ) : (
                      onlineRecords.map((record) => {
                        const student = studentById.get(record.student_id);

                        return (
                          <div
                            className="dashboard-module"
                            key={record.id}
                          >
                            <p>
                              <strong>
                                {student?.full_name ||
                                  "Student record unavailable"}
                              </strong>
                            </p>

                            <p>
                              Admission number:{" "}
                              {student?.admission_number || "Not available"}
                            </p>

                            <p>
                              Class:{" "}
                              {student?.class_id
                                ? classById.get(student.class_id) ||
                                  "Unassigned"
                                : "Unassigned"}
                            </p>

                            <p>
                              <span className="dashboard-approved">
                                Connected
                              </span>
                            </p>

                            <p>Joined: {formatDate(record.joined_at)}</p>
                          </div>
                        );
                      })
                    )}

                    <details>
                      <summary>View attendance history</summary>

                      {records.length === 0 ? (
                        <p>No attendance sessions recorded yet.</p>
                      ) : (
                        records.map((record) => {
                          const student = studentById.get(record.student_id);

                          const joined = new Date(record.joined_at).getTime();
                          const left = record.left_at
                            ? new Date(record.left_at).getTime()
                            : Date.now();

                          const duration = Math.max(
                            0,
                            Math.floor((left - joined) / 1000)
                          );

                          return (
                            <div
                              className="dashboard-module"
                              key={record.id}
                            >
                              <h4>
                                {student?.full_name ||
                                  "Student record unavailable"}
                              </h4>

                              <p>
                                Admission number:{" "}
                                {student?.admission_number || "Not available"}
                              </p>

                              <p>
                                Joined: {formatDate(record.joined_at)}
                              </p>

                              <p>Left: {formatDate(record.left_at)}</p>

                              <p>
                                Duration: {formatDuration(duration)}
                              </p>

                              <p>
                                Status:{" "}
                                {record.left_at
                                  ? "Disconnected"
                                  : "Currently connected"}
                              </p>
                            </div>
                          );
                        })
                      )}
                    </details>

                    <details>
                      <summary>
                        View students who have not attended
                      </summary>

                      {notAttended.length === 0 ? (
                        <p>
                          All active students have at least one recorded
                          attendance session.
                        </p>
                      ) : (
                        notAttended.map((student) => (
                          <div
                            className="dashboard-module"
                            key={student.id}
                          >
                            <p>
                              <strong>{student.full_name}</strong>
                            </p>

                            <p>
                              Admission number: {student.admission_number}
                            </p>

                            <p>
                              Class:{" "}
                              {student.class_id
                                ? classById.get(student.class_id) ||
                                  "Unassigned"
                                : "Unassigned"}
                            </p>

                            <p>Attendance: Not recorded</p>
                          </div>
                        ))
                      )}
                    </details>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <footer className="dashboard-footer">
          School attendance monitoring
          <br />
          © MICAN Technologies
        </footer>
      </div>
    </main>
  );
}