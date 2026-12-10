
"use client";

import { useState, useTransition } from "react";
import { createTeacherClassroom } from "./actions";

type TeacherClass = {
  id: string;
  class_name: string;
  arm: string | null;
};

export default function CreateRoomForm({
  classes,
}: {
  classes: TeacherClass[];
}) {
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(formData: FormData) {
    setMessage("");
    setSuccess(false);

    startTransition(async () => {
      const result = await createTeacherClassroom(formData);
      setMessage(result.message);
      setSuccess(result.success);

      if (result.success) {
        const form = document.getElementById(
          "create-classroom-form"
        ) as HTMLFormElement | null;

        form?.reset();
      }
    });
  }

  return (
    <section className="mb-8 rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-sm sm:p-7">
      <h2 className="text-xl font-bold text-slate-900">
        Create a classroom
      </h2>

      <p className="mt-2 text-sm leading-6 text-slate-600">
        Create a learning space for one of your assigned classes.
      </p>

      {classes.length === 0 ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
          You need an assigned class before you can create a classroom.
        </p>
      ) : (
        <form
          id="create-classroom-form"
          action={handleSubmit}
          className="mt-6 grid gap-5"
        >
          <div>
            <label
              htmlFor="classId"
              className="mb-2 block text-sm font-semibold text-slate-800"
            >
              Select class
            </label>

            <select
              id="classId"
              name="classId"
              required
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              defaultValue=""
            >
              <option value="" disabled>
                Choose an assigned class
              </option>

              {classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.class_name} {item.arm || ""}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="roomTitle"
              className="mb-2 block text-sm font-semibold text-slate-800"
            >
              Classroom name
            </label>

            <input
              id="roomTitle"
              name="title"
              type="text"
              required
              minLength={3}
              maxLength={100}
              placeholder="e.g. Mathematics Learning Room"
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 outline-none placeholder:text-slate-400 transition focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div>
            <label
              htmlFor="roomDescription"
              className="mb-2 block text-sm font-semibold text-slate-800"
            >
              Description (optional)
            </label>

            <textarea
              id="roomDescription"
              name="description"
              rows={4}
              maxLength={1000}
              placeholder="Describe what students will learn here..."
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 outline-none placeholder:text-slate-400 transition focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="w-full rounded-xl bg-blue-700 px-5 py-4 font-bold text-white shadow-sm transition hover:bg-blue-800 focus:outline-none focus:ring-4 focus:ring-blue-100 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isPending ? "Creating classroom..." : "Create classroom"}
          </button>

          {message && (
            <p
              role="status"
              className={
                success
                  ? "rounded-xl border border-green-200 bg-green-50 p-4 text-green-800"
                  : "rounded-xl border border-red-200 bg-red-50 p-4 text-red-800"
              }
            >
              {message}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
