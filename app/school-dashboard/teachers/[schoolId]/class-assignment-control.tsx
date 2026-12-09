"use client";

import { useState, useTransition } from "react";
import { saveTeacherClassAssignments } from "./class-assignment-actions";

type SchoolClass = {
  id: string;
  class_name: string;
  arm: string | null;
  academic_year: string;
};

type Props = {
  schoolId: string;
  teacherId: string;
  classes: SchoolClass[];
  assignedClassIds: string[];
};

export default function ClassAssignmentControl({
  schoolId,
  teacherId,
  classes,
  assignedClassIds,
}: Props) {
  const [selected, setSelected] = useState<string[]>(assignedClassIds);
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  function toggleClass(classId: string, checked: boolean) {
    setSelected((current) =>
      checked
        ? [...current, classId]
        : current.filter((id) => id !== classId)
    );
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");

    const formData = new FormData();
    formData.set("schoolId", schoolId);
    formData.set("teacherId", teacherId);

    selected.forEach((classId) => {
      formData.append("classIds", classId);
    });

    startTransition(async () => {
      const result = await saveTeacherClassAssignments(formData);
      setMessage(result.message);

      if (result.success) {
        window.location.reload();
      }
    });
  }

  return (
    <details className="mt-4 rounded-xl border border-slate-200 p-4">
      <summary className="cursor-pointer font-semibold">
        Assign Classes ({selected.length} selected)
      </summary>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        {classes.length === 0 ? (
          <p className="text-sm text-slate-500">
            No active classes are available. Create classes in Class
            Management first.
          </p>
        ) : (
          <div className="space-y-3">
            {classes.map((item) => (
              <label
                key={item.id}
                className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3"
              >
                <input
                  type="checkbox"
                  checked={selected.includes(item.id)}
                  onChange={(event) =>
                    toggleClass(item.id, event.target.checked)
                  }
                  className="mt-1"
                />

                <span>
                  <span className="block font-semibold">
                    {item.class_name} {item.arm || ""}
                  </span>

                  <span className="block text-sm text-slate-500">
                    Academic year: {item.academic_year}
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}

        <button
          type="submit"
          disabled={isPending}
          className="rounded-lg bg-blue-600 px-5 py-3 font-semibold text-white disabled:opacity-50"
        >
          {isPending ? "Saving..." : "Save Class Assignments"}
        </button>

        {message && (
          <p className="text-sm font-medium" aria-live="polite">
            {message}
          </p>
        )}
      </form>
    </details>
  );
}