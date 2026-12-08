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
    <section className="mb-8 rounded-2xl border border-slate-700 bg-slate-900 p-6">
      <h2 className="text-xl font-bold">Create a classroom</h2>

      <p className="mt-2 text-sm text-slate-400">
        Create a learning space for one of your assigned classes.
      </p>

      {classes.length === 0 ? (
        <p className="mt-5 rounded-xl bg-slate-800 p-4 text-slate-300">
          You need an assigned class before you can create a classroom.
        </p>
      ) : (
        <form
          id="create-classroom-form"
          action={handleSubmit}
          className="mt-5 grid gap-4"
        >
          <div>
            <label
              htmlFor="classId"
              className="mb-2 block text-sm font-semibold"
            >
              Select class
            </label>

            <select
              id="classId"
              name="classId"
              required
              className="w-full rounded-lg border border-slate-600 bg-slate-800 px-4 py-3 text-white"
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
              className="mb-2 block text-sm font-semibold"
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
              className="w-full rounded-lg border border-slate-600 bg-slate-800 px-4 py-3 text-white"
            />
          </div>

          <div>
            <label
              htmlFor="roomDescription"
              className="mb-2 block text-sm font-semibold"
            >
              Description (optional)
            </label>

            <textarea
              id="roomDescription"
              name="description"
              rows={3}
              maxLength={1000}
              placeholder="Describe what students will learn here..."
              className="w-full rounded-lg border border-slate-600 bg-slate-800 px-4 py-3 text-white"
            />
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="rounded-lg bg-blue-600 px-5 py-3 font-bold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isPending ? "Creating classroom..." : "Create classroom"}
          </button>

          {message && (
            <p
              role="status"
              className={
                success
                  ? "rounded-lg bg-green-900/40 p-3 text-green-300"
                  : "rounded-lg bg-red-900/40 p-3 text-red-300"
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