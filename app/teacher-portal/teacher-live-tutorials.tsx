
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createTeacherLiveTutorial,
  updateTeacherLiveTutorialStatus,
} from "./teacher-live-actions";

type TeacherClass = {
  id: string;
  class_name: string;
  arm: string | null;
};

export default async function TeacherLiveTutorials({
  classes,
  teacherId,
  schoolId,
}: {
  classes: TeacherClass[];
  teacherId: string;
  schoolId: string;
}) {
  const admin = createAdminClient();

  const { data: sessions } = await admin
    .from("teacher_live_tutorials")
    .select(
      "id, class_id, title, subject, topic, description, scheduled_start, scheduled_end, status"
    )
    .eq("teacher_id", teacherId)
    .eq("school_id", schoolId)
    .order("scheduled_start", { ascending: true });

  const classLabel = (classId: string) => {
    const item = classes.find((entry) => entry.id === classId);
    return item
      ? `${item.class_name} ${item.arm || ""}`.trim()
      : "Class unavailable";
  };

  const dateTime = (value: string) =>
    new Date(value).toLocaleString("en-NG", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Africa/Lagos",
    });

  return (
    <section
      id="teacher-live-tutorials"
      className="mt-10 scroll-mt-24"
    >
      <div className="mb-4">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">
          Separate school live lessons
        </p>
        <h2 className="mt-1 text-xl font-bold text-[#10213f]">
          My Class Live Tutorials
        </h2>
        <p className="mt-2 text-sm text-slate-500">
          Create and manage live lessons for your assigned classes.
          Only students in the selected class and your school can join.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        {classes.length === 0 ? (
          <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
            Your school administrator must assign a class to you first.
          </p>
        ) : (
          <form
            action={createTeacherLiveTutorial}
            className="grid gap-4 sm:grid-cols-2"
          >
            <label className="grid gap-2 text-sm font-semibold text-slate-700">
              Assigned class
              <select
                name="classId"
                required
                defaultValue=""
                className="rounded-xl border border-slate-300 bg-white px-3 py-3"
              >
                <option value="" disabled>Select your class</option>
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.class_name} {item.arm || ""}
                  </option>
                ))}
              </select>
            </label>

            <label className="grid gap-2 text-sm font-semibold text-slate-700">
              Tutorial title
              <input
                name="title"
                required
                minLength={3}
                maxLength={120}
                placeholder="e.g. Algebra revision"
                className="rounded-xl border border-slate-300 px-3 py-3"
              />
            </label>

            <label className="grid gap-2 text-sm font-semibold text-slate-700">
              Subject
              <input
                name="subject"
                required
                maxLength={80}
                placeholder="Mathematics"
                className="rounded-xl border border-slate-300 px-3 py-3"
              />
            </label>

            <label className="grid gap-2 text-sm font-semibold text-slate-700">
              Topic
              <input
                name="topic"
                required
                maxLength={120}
                placeholder="Linear equations"
                className="rounded-xl border border-slate-300 px-3 py-3"
              />
            </label>

            <label className="grid gap-2 text-sm font-semibold text-slate-700">
              Start date and time
              <input
                name="scheduledStart"
                type="datetime-local"
                required
                className="rounded-xl border border-slate-300 px-3 py-3"
              />
            </label>

            <label className="grid gap-2 text-sm font-semibold text-slate-700">
              End date and time
              <input
                name="scheduledEnd"
                type="datetime-local"
                required
                className="rounded-xl border border-slate-300 px-3 py-3"
              />
            </label>

            <label className="grid gap-2 text-sm font-semibold text-slate-700 sm:col-span-2">
              Lesson description
              <textarea
                name="description"
                rows={3}
                maxLength={1500}
                placeholder="What students should expect to learn"
                className="rounded-xl border border-slate-300 px-3 py-3"
              />
            </label>

            <button
              type="submit"
              className="rounded-xl bg-blue-700 px-5 py-3 font-bold text-white hover:bg-blue-800 sm:col-span-2"
            >
              Schedule Class Live Tutorial
            </button>
          </form>
        )}
      </div>

      <div className="mt-5 space-y-3">
        {!sessions?.length ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            Your scheduled live tutorials will appear here.
          </p>
        ) : (
          sessions.map((session) => (
            <article
              key={session.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold text-[#10213f]">
                    {session.title}
                  </h3>
                  <p className="mt-1 text-sm text-blue-700">
                    {session.subject} · {session.topic}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {classLabel(session.class_id)}
                  </p>
                </div>

                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold capitalize text-slate-700">
                  {session.status}
                </span>
              </div>

              <p className="mt-3 text-sm text-slate-600">
                {dateTime(session.scheduled_start)} –{" "}
                {dateTime(session.scheduled_end)}
              </p>

              {session.description && (
                <p className="mt-2 text-sm text-slate-500">
                  {session.description}
                </p>
              )}

              {session.status === "scheduled" && (
                <form
                  action={updateTeacherLiveTutorialStatus}
                  className="mt-4 flex flex-wrap gap-2"
                >
                  <input
                    type="hidden"
                    name="tutorialId"
                    value={session.id}
                  />
                  <button
                    name="status"
                    value="live"
                    className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white"
                  >
                    Start tutorial
                  </button>
                  <button
                    name="status"
                    value="cancelled"
                    className="rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700"
                  >
                    Cancel
                  </button>
                </form>
              )}

              {session.status === "live" && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link
                    href={`/teacher-portal/live-tutorials/${session.id}`}
                    className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white"
                  >
                    Enter live classroom
                  </Link>
                  <form action={updateTeacherLiveTutorialStatus}>
                    <input
                      type="hidden"
                      name="tutorialId"
                      value={session.id}
                    />
                    <button
                      name="status"
                      value="ended"
                      className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-bold text-white"
                    >
                      End tutorial
                    </button>
                  </form>
                </div>
              )}
            </article>
          ))
        )}
      </div>
    </section>
  );
}
