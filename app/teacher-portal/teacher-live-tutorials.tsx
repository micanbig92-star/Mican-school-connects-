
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

type FormActionResult = {
  success: boolean;
  message: string;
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

  const { data: sessions, error: sessionsError } = await admin
    .from("teacher_live_tutorials")
    .select(
      "id, class_id, title, subject, topic, description, scheduled_start, scheduled_end, status"
    )
    .eq("teacher_id", teacherId)
    .eq("school_id", schoolId)
    .order("scheduled_start", { ascending: true });

  if (sessionsError) {
    console.error(
      "Unable to load teacher live tutorials:",
      sessionsError.message
    );
  }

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

  async function createTutorialFormAction(
    formData: FormData
  ): Promise<void> {
    "use server";

    const result: FormActionResult =
      await createTeacherLiveTutorial(formData);

    if (!result.success) {
      console.error(
        "Create teacher live tutorial:",
        result.message
      );

      throw new Error(result.message);
    }
  }

  async function updateTutorialFormAction(
    formData: FormData
  ): Promise<void> {
    "use server";

    const result: FormActionResult =
      await updateTeacherLiveTutorialStatus(formData);

    if (!result.success) {
      console.error(
        "Update teacher live tutorial:",
        result.message
      );

      throw new Error(result.message);
    }
  }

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

      {/* CREATE TUTORIAL */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        {classes.length === 0 ? (
          <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
            Your school administrator must assign a class to you first.
          </p>
        ) : (
          <form
            action={createTutorialFormAction}
            className="grid gap-4 sm:grid-cols-2"
          >
            <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900 sm:col-span-2">
              <p className="font-bold">Choose how your lesson begins</p>
              <p className="mt-1">
                To start immediately, select the current time or an earlier
                time as the start time. The lesson will be created as LIVE.
              </p>
              <p className="mt-1">
                To schedule for later, select a future start time. The lesson
                will appear as SCHEDULED until you start it.
              </p>
            </div>

            <label className="grid gap-2 text-sm font-semibold text-slate-700">
              Assigned class

              <select
                name="classId"
                required
                defaultValue=""
                className="rounded-xl border border-slate-300 bg-white px-3 py-3"
              >
                <option value="" disabled>
                  Select your class
                </option>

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
                maxLength={150}
                placeholder="e.g. Algebra revision"
                className="rounded-xl border border-slate-300 px-3 py-3"
              />
            </label>

            <label className="grid gap-2 text-sm font-semibold text-slate-700">
              Subject

              <input
                name="subject"
                required
                maxLength={100}
                placeholder="Mathematics"
                className="rounded-xl border border-slate-300 px-3 py-3"
              />
            </label>

            <label className="grid gap-2 text-sm font-semibold text-slate-700">
              Topic

              <input
                name="topic"
                required
                maxLength={150}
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

              <span className="text-xs font-normal text-slate-500">
                Current or past time = start immediately. Future time =
                schedule for later.
              </span>
            </label>

            <label className="grid gap-2 text-sm font-semibold text-slate-700">
              Planned end date and time

              <input
                name="scheduledEnd"
                type="datetime-local"
                required
                className="rounded-xl border border-slate-300 px-3 py-3"
              />

              <span className="text-xs font-normal text-slate-500">
                This is the planned end time, not an automatic four-hour
                limit. The teacher ends the lesson manually.
              </span>
            </label>

            <label className="grid gap-2 text-sm font-semibold text-slate-700 sm:col-span-2">
              Lesson description

              <textarea
                name="description"
                rows={3}
                maxLength={2000}
                placeholder="What students should expect to learn"
                className="rounded-xl border border-slate-300 px-3 py-3"
              />
            </label>

            <button
              type="submit"
              className="rounded-xl bg-blue-700 px-5 py-3 font-bold text-white hover:bg-blue-800 sm:col-span-2"
            >
              Create / Schedule Class Live Tutorial
            </button>
          </form>
        )}
      </div>

      {/* TEACHER'S TUTORIAL LIST */}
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

                <span
                  className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${
                    session.status === "live"
                      ? "bg-emerald-100 text-emerald-800"
                      : session.status === "cancelled"
                        ? "bg-red-100 text-red-800"
                        : session.status === "ended"
                          ? "bg-slate-200 text-slate-700"
                          : "bg-amber-100 text-amber-800"
                  }`}
                >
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

              {/* START OR CANCEL */}
              {session.status === "scheduled" && (
                <form
                  action={updateTutorialFormAction}
                  className="mt-4 flex flex-wrap gap-2"
                >
                  <input
                    type="hidden"
                    name="tutorialId"
                    value={session.id}
                  />

                  <button
                    type="submit"
                    name="status"
                    value="live"
                    className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800"
                  >
                    Start tutorial
                  </button>

                  <button
                    type="submit"
                    name="status"
                    value="cancelled"
                    className="rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
                  >
                    Cancel
                  </button>
                </form>
              )}

              {/* LIVE CLASSROOM AND END */}
              {session.status === "live" && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link
                    href={`/teacher-portal/live-tutorials/${session.id}`}
                    className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800"
                  >
                    Enter live classroom
                  </Link>

                  <form action={updateTutorialFormAction}>
                    <input
                      type="hidden"
                      name="tutorialId"
                      value={session.id}
                    />

                    <button
                      type="submit"
                      name="status"
                      value="ended"
                      className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-bold text-white hover:bg-slate-900"
                    >
                      End tutorial
                    </button>
                  </form>
                </div>
              )}

              {session.status === "ended" && (
                <p className="mt-4 rounded-lg bg-slate-100 px-4 py-3 text-sm text-slate-600">
                  This tutorial has ended.
                </p>
              )}

              {session.status === "cancelled" && (
                <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
                  This tutorial was cancelled.
                </p>
              )}
            </article>
          ))
        )}
      </div>
    </section>
  );
}
