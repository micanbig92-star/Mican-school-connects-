
import { redirect } from "next/navigation";
import Link from "next/link";
import { getPlatformAdmin } from "@/lib/supabase/platform-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  approveLiveTeacher,
  rejectLiveTeacher,
  archiveLiveTeacher,
  moveLiveTeacherToTrash,
  restoreLiveTeacher,
} from "./actions";

export const dynamic = "force-dynamic";

type TeacherApplication = {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  subject_specialisation: string | null;
  status: string;
  created_at: string;
  approved_at: string | null;
  archived_at: string | null;
  deleted_at: string | null;
};

function formatDate(value: string) {
  return new Date(value).toLocaleString("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  });
}

function statusStyle(status: string) {
  if (status === "approved") return "bg-emerald-100 text-emerald-700";
  if (status === "rejected" || status === "suspended") {
    return "bg-rose-100 text-rose-700";
  }
  return "bg-amber-100 text-amber-800";
}

function TeacherCard({
  teacher,
  mode,
}: {
  teacher: TeacherApplication;
  mode: "active" | "archived" | "trash";
}) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-slate-900">
            {teacher.full_name}
          </h3>
          <p className="mt-1 text-sm text-teal-700">
            {teacher.subject_specialisation || "Subject not specified"}
          </p>
        </div>

        <span
          className={`rounded-full px-3 py-1 text-xs font-bold ${statusStyle(
            teacher.status
          )}`}
        >
          {teacher.status.toUpperCase()}
        </span>
      </div>

      <div className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-sm">
        <p>
          <strong>Email:</strong>{" "}
          <a
            href={`mailto:${teacher.email}`}
            className="break-all text-teal-700 underline"
          >
            {teacher.email}
          </a>
        </p>

        <p>
          <strong>Phone:</strong>{" "}
          {teacher.phone ? (
            <a
              href={`tel:${teacher.phone}`}
              className="text-teal-700 underline"
            >
              {teacher.phone}
            </a>
          ) : (
            "Not provided"
          )}
        </p>

        <p>
          <strong>Applied:</strong> {formatDate(teacher.created_at)}
        </p>

        {teacher.approved_at && (
          <p>
            <strong>Approved:</strong> {formatDate(teacher.approved_at)}
          </p>
        )}
      </div>

      {mode === "active" && (
        <>
          {teacher.status === "pending" && (
            <div className="mt-5 grid grid-cols-2 gap-3">
              <form action={approveLiveTeacher}>
                <input
                  type="hidden"
                  name="teacherId"
                  value={teacher.id}
                />
                <button className="w-full rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white">
                  Approve
                </button>
              </form>

              <form action={rejectLiveTeacher}>
                <input
                  type="hidden"
                  name="teacherId"
                  value={teacher.id}
                />
                <button className="w-full rounded-xl bg-rose-700 px-4 py-3 text-sm font-bold text-white">
                  Reject
                </button>
              </form>
            </div>
          )}

          <div className="mt-5 flex flex-wrap gap-3 border-t border-slate-100 pt-4">
            <form action={archiveLiveTeacher}>
              <input
                type="hidden"
                name="teacherId"
                value={teacher.id}
              />
              <button className="rounded-lg border border-amber-300 px-4 py-2 text-sm font-semibold text-amber-800">
                Archive
              </button>
            </form>

            <form action={moveLiveTeacherToTrash}>
              <input
                type="hidden"
                name="teacherId"
                value={teacher.id}
              />
              <button className="rounded-lg border border-rose-300 px-4 py-2 text-sm font-semibold text-rose-700">
                Move to Trash
              </button>
            </form>
          </div>
        </>
      )}

      {mode !== "active" && (
        <form action={restoreLiveTeacher} className="mt-5 border-t border-slate-100 pt-4">
          <input
            type="hidden"
            name="teacherId"
            value={teacher.id}
          />
          <button className="rounded-xl bg-teal-700 px-5 py-3 text-sm font-bold text-white">
            Restore teacher
          </button>
        </form>
      )}
    </article>
  );
}

function TeacherSection({
  title,
  teachers,
  mode,
  emptyMessage,
}: {
  title: string;
  teachers: TeacherApplication[];
  mode: "active" | "archived" | "trash";
  emptyMessage: string;
}) {
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-slate-900">
          {title} ({teachers.length})
        </h2>
      </div>

      {teachers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          {emptyMessage}
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {teachers.map((teacher) => (
            <TeacherCard
              key={teacher.id}
              teacher={teacher}
              mode={mode}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export default async function LiveTeacherApplicationsPage() {
  const user = await getPlatformAdmin();

  if (!user) redirect("/school-access");

  const admin = createAdminClient();

  const { data, error } = await admin
    .from("platform_live_teachers")
    .select(
      "id, full_name, email, phone, subject_specialisation, status, created_at, approved_at, archived_at, deleted_at"
    )
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Teacher applications loading failed:", error.message);

    return (
      <main className="min-h-screen bg-slate-100 p-6">
        <h1 className="text-2xl font-bold text-slate-900">
          Unable to load teacher applications
        </h1>
        <p className="mt-3 text-slate-600">
          Please refresh the page and try again.
        </p>
        <Link
          href="/platform-admin/live-learning"
          className="mt-5 inline-block text-teal-700 underline"
        >
          Return to Live Learning
        </Link>
      </main>
    );
  }

  const teachers = (data || []) as TeacherApplication[];

  const active = teachers.filter(
    (teacher) => !teacher.archived_at && !teacher.deleted_at
  );

  const archived = teachers.filter(
    (teacher) => teacher.archived_at && !teacher.deleted_at
  );

  const trash = teachers.filter((teacher) => !!teacher.deleted_at);

  const pending = active.filter((teacher) => teacher.status === "pending");
  const approved = active.filter((teacher) => teacher.status === "approved");
  const rejected = active.filter((teacher) => teacher.status === "rejected");

  return (
    <main className="min-h-screen bg-slate-100 text-slate-800">
      <div className="mx-auto max-w-6xl space-y-9 p-5 md:p-9">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-teal-700">
              MICAN TECHNOLOGIES
            </p>
            <h1 className="mt-2 text-2xl font-black text-slate-900 md:text-3xl">
              Teacher Management
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Manage applications, approved teachers, archived accounts and Trash.
            </p>
          </div>

          <Link
            href="/platform-admin/live-learning"
            className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold"
          >
            ← Back to Live Learning
          </Link>
        </header>

        <section className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
          <div className="rounded-2xl border bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Active teachers</p>
            <p className="mt-2 text-3xl font-black">{active.length}</p>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Pending review</p>
            <p className="mt-2 text-3xl font-black text-amber-600">
              {pending.length}
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Approved teachers</p>
            <p className="mt-2 text-3xl font-black text-emerald-600">
              {approved.length}
            </p>
          </div>

          <div className="rounded-2xl border border-rose-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">In Trash</p>
            <p className="mt-2 text-3xl font-black text-rose-600">
              {trash.length}
            </p>
          </div>
        </section>

        <TeacherSection
          title="Pending applications"
          teachers={pending}
          mode="active"
          emptyMessage="No pending applications."
        />

        <TeacherSection
          title="Approved teachers"
          teachers={approved}
          mode="active"
          emptyMessage="No active approved teachers."
        />

        <TeacherSection
          title="Rejected applications"
          teachers={rejected}
          mode="active"
          emptyMessage="No active rejected applications."
        />

        <TeacherSection
          title="Archived teachers"
          teachers={archived}
          mode="archived"
          emptyMessage="No archived teachers."
        />

        <TeacherSection
          title="Trash"
          teachers={trash}
          mode="trash"
          emptyMessage="Trash is empty."
        />

        <footer className="border-t border-slate-200 py-6 text-center text-xs text-slate-500">
          MICAN TECHNOLOGIES · One Network. Many Schools. One Connected Future.
        </footer>
      </div>
    </main>
  );
}
