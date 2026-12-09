
"use client";

import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  createAssignmentUploadUrl,
  saveClassroomAssignment,
  deleteClassroomAssignment,
} from "./assignment-actions";

type Assignment = {
  id: string;
  title: string;
  instructions: string | null;
  due_at: string | null;
  max_score: number;
  attachment_url: string | null;
  status: string;
  created_at?: string;
};

type Props = {
  roomId: string;
  assignments: Assignment[];
};

const MAX_FILE_SIZE = 20 * 1024 * 1024;

const ALLOWED_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
  "text/plain",
];

function toLocalDateTime(value: string | null) {
  if (!value) return "";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const pad = (number: number) => String(number).padStart(2, "0");

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function AssignmentManager({
  roomId,
  assignments,
}: Props) {
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [editingId, setEditingId] = useState("");
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [maxScore, setMaxScore] = useState("100");
  const [status, setStatus] = useState("draft");
  const [file, setFile] = useState<File | null>(null);

  function resetForm() {
    setEditingId("");
    setTitle("");
    setInstructions("");
    setDueAt("");
    setMaxScore("100");
    setStatus("draft");
    setFile(null);

    const input = document.getElementById(
      "assignment-attachment"
    ) as HTMLInputElement | null;

    if (input) input.value = "";
  }

  function editAssignment(assignment: Assignment) {
    setEditingId(assignment.id);
    setTitle(assignment.title);
    setInstructions(assignment.instructions || "");
    setDueAt(toLocalDateTime(assignment.due_at));
    setMaxScore(String(assignment.max_score));
    setStatus(assignment.status);
    setFile(null);
    setMessage("");

    const input = document.getElementById(
      "assignment-attachment"
    ) as HTMLInputElement | null;

    if (input) input.value = "";

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function uploadAttachment(): Promise<string> {
    if (!file) return "";

    if (!ALLOWED_TYPES.includes(file.type)) {
      throw new Error("This file type is not allowed.");
    }

    if (file.size < 1 || file.size > MAX_FILE_SIZE) {
      throw new Error("Attachment must not exceed 20 MB.");
    }

    const uploadData = new FormData();
    uploadData.set("roomId", roomId);
    uploadData.set("fileName", file.name);
    uploadData.set("contentType", file.type);
    uploadData.set("fileSize", String(file.size));

    const prepared = await createAssignmentUploadUrl(uploadData);

    if (!prepared.success || !prepared.path || !prepared.token) {
      throw new Error(prepared.message || "Could not prepare file upload.");
    }

    const supabase = createClient();

    const { error } = await supabase.storage
      .from("teacher-learning-materials")
      .uploadToSignedUrl(prepared.path, prepared.token, file, {
        contentType: file.type,
      });

    if (error) {
      throw new Error(error.message || "File upload failed.");
    }

    return prepared.path;
  }

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");

    if (!title.trim()) {
      setMessage("Enter an assignment title.");
      return;
    }

    const score = Number(maxScore);

    if (!Number.isFinite(score) || score <= 0) {
      setMessage("Enter a valid maximum score.");
      return;
    }

    startTransition(async () => {
      try {
        const attachmentPath = await uploadAttachment();

        const formData = new FormData();
        formData.set("roomId", roomId);
        formData.set("assignmentId", editingId);
        formData.set("title", title.trim());
        formData.set("instructions", instructions);
        formData.set("dueAt", dueAt);
        formData.set("maxScore", maxScore);
        formData.set("status", status);
        formData.set("attachmentPath", attachmentPath);

        const result = await saveClassroomAssignment(formData);

        setMessage(result.message || "Action completed.");

        if (result.success) {
          resetForm();
          window.location.reload();
        }
      } catch (error) {
        setMessage(
          error instanceof Error
            ? error.message
            : "Something went wrong. Please try again."
        );
      }
    });
  }

  function handleDelete(assignmentId: string) {
    const confirmed = window.confirm(
      "Delete this assignment? Assignments with student submissions cannot be deleted."
    );

    if (!confirmed) return;

    setMessage("");

    startTransition(async () => {
      try {
        const formData = new FormData();
        formData.set("roomId", roomId);
        formData.set("assignmentId", assignmentId);

        const result = await deleteClassroomAssignment(formData);
        setMessage(result.message || "Action completed.");

        if (result.success) {
          window.location.reload();
        }
      } catch {
        setMessage("Could not delete this assignment.");
      }
    });
  }

  return (
    <section className="space-y-5 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div>
        <h2 className="text-xl font-bold text-gray-900">
          Assignment Manager
        </h2>
        <p className="mt-1 text-sm text-gray-600">
          Create assignments, set deadlines, attach learning files,
          and publish work for your students.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        <div>
          <label className="mb-1 block text-sm font-medium">
            Assignment title
          </label>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={180}
            required
            className="w-full rounded-lg border p-3"
            placeholder="e.g. Mathematics — Algebra Exercise"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium">
            Instructions
          </label>
          <textarea
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
            maxLength={30000}
            rows={5}
            className="w-full rounded-lg border p-3"
            placeholder="Explain what students should do..."
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium">
              Deadline
            </label>
            <input
              type="datetime-local"
              value={dueAt}
              onChange={(event) => setDueAt(event.target.value)}
              className="w-full rounded-lg border p-3"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">
              Maximum score
            </label>
            <input
              type="number"
              min="1"
              max="100000"
              step="any"
              value={maxScore}
              onChange={(event) => setMaxScore(event.target.value)}
              required
              className="w-full rounded-lg border p-3"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium">
            Attachment (optional, maximum 20 MB)
          </label>
          <input
            id="assignment-attachment"
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.txt"
            onChange={(event) =>
              setFile(event.target.files?.[0] || null)
            }
            className="w-full rounded-lg border p-3"
          />
          {editingId && (
            <p className="mt-1 text-xs text-gray-500">
              Leave this empty to keep the existing attachment.
              Selecting a new file replaces it.
            </p>
          )}
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium">
            Publishing status
          </label>
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="w-full rounded-lg border p-3"
          >
            <option value="draft">Save as draft</option>
            <option value="published">Publish for students</option>
          </select>
        </div>

        {message && (
          <p className="rounded-lg bg-gray-100 p-3 text-sm text-gray-800">
            {message}
          </p>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={isPending}
            className="rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white disabled:opacity-50"
          >
            {isPending
              ? "Please wait..."
              : editingId
              ? "Update Assignment"
              : status === "published"
              ? "Publish Assignment"
              : "Save Draft"}
          </button>

          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              disabled={isPending}
              className="rounded-lg border px-5 py-3"
            >
              Cancel Editing
            </button>
          )}
        </div>
      </form>

      <div className="border-t pt-5">
        <h3 className="mb-3 font-bold text-gray-900">
          Existing Assignments ({assignments.length})
        </h3>

        {assignments.length === 0 ? (
          <p className="text-sm text-gray-500">
            No assignments have been created in this classroom yet.
          </p>
        ) : (
          <div className="space-y-3">
            {assignments.map((assignment) => (
              <article
                key={assignment.id}
                className="rounded-xl border p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h4 className="font-semibold text-gray-900">
                      {assignment.title}
                    </h4>

                    <p className="mt-1 text-sm text-gray-600">
                      Maximum score: {assignment.max_score}
                    </p>

                    <p className="text-sm text-gray-600">
                      Status: {assignment.status}
                    </p>

                    {assignment.due_at && (
                      <p className="text-sm text-gray-600">
                        Deadline:{" "}
                        {new Date(assignment.due_at).toLocaleString()}
                      </p>
                    )}

                    {assignment.attachment_url && (
                      <p className="mt-1 text-xs text-gray-500">
                        Attachment added
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => editAssignment(assignment)}
                      disabled={isPending}
                      className="rounded-lg border px-3 py-2 text-sm"
                    >
                      Edit
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(assignment.id)}
                      disabled={isPending}
                      className="rounded-lg border border-red-300 px-3 py-2 text-sm text-red-700"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
