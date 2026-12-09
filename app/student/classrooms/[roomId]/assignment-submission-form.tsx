
"use client";

import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  createSubmissionUploadUrl,
  submitClassroomAssignment,
} from "./submission-actions";

type Props = {
  roomId: string;
  assignmentId: string;
  existingAnswer?: string | null;
  submittedAt?: string | null;
  score?: number | null;
  feedback?: string | null;
  status?: string | null;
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

export default function AssignmentSubmissionForm({
  roomId,
  assignmentId,
  existingAnswer,
  submittedAt,
  score,
  feedback,
  status,
}: Props) {
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [file, setFile] = useState<File | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setSuccess(false);

    const form = event.currentTarget;
    const answerInput = form.elements.namedItem(
      "answerText"
    ) as HTMLTextAreaElement | null;

    const answerText = answerInput?.value.trim() || "";

    if (!answerText && !file) {
      setMessage("Write an answer or attach a file before submitting.");
      return;
    }

    if (file) {
      if (!ALLOWED_TYPES.includes(file.type)) {
        setMessage("This file type is not allowed.");
        return;
      }

      if (file.size < 1 || file.size > MAX_FILE_SIZE) {
        setMessage("Your attachment must be between 1 byte and 20 MB.");
        return;
      }
    }

    startTransition(async () => {
      try {
        let attachmentPath = "";

        if (file) {
          setMessage("Preparing your file upload...");

          const uploadData = new FormData();
          uploadData.set("roomId", roomId);
          uploadData.set("assignmentId", assignmentId);
          uploadData.set("fileName", file.name);
          uploadData.set("contentType", file.type);
          uploadData.set("fileSize", String(file.size));

          const prepared = await createSubmissionUploadUrl(uploadData);

          if (!prepared.success || !prepared.path || !prepared.token) {
            throw new Error(
              prepared.message || "Could not prepare your file upload."
            );
          }

          setMessage("Uploading your attachment...");

          const supabase = createClient();

          const { error } = await supabase.storage
            .from("teacher-learning-materials")
            .uploadToSignedUrl(
              prepared.path,
              prepared.token,
              file,
              { contentType: file.type }
            );

          if (error) {
            throw new Error(error.message || "File upload failed.");
          }

          attachmentPath = prepared.path;
        }

        setMessage("Submitting your assignment...");

        const submissionData = new FormData();
        submissionData.set("roomId", roomId);
        submissionData.set("assignmentId", assignmentId);
        submissionData.set("answerText", answerText);
        submissionData.set("attachmentPath", attachmentPath);

        const result = await submitClassroomAssignment(submissionData);

        setMessage(result.message || "Action completed.");
        setSuccess(result.success);

        if (result.success) {
          setFile(null);
          form.reset();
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

  return (
    <div className="mt-5 rounded-xl border border-slate-700 bg-slate-900 p-4">
      {submittedAt && (
        <div className="mb-4 rounded-lg bg-slate-800 p-3">
          <p className="text-sm font-semibold text-green-300">
            Work submitted
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {new Date(submittedAt).toLocaleString("en-NG", {
              timeZone: "Africa/Lagos",
            })}
          </p>

          {score !== null && score !== undefined && (
            <p className="mt-3 text-sm font-semibold text-blue-300">
              Teacher's score: {score}
            </p>
          )}

          {feedback && (
            <p className="mt-2 whitespace-pre-wrap text-sm text-slate-300">
              Teacher's feedback: {feedback}
            </p>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3">
        <label
          htmlFor={`answer-${assignmentId}`}
          className="block text-sm font-semibold text-white"
        >
          {existingAnswer ? "Update your answer" : "Submit your answer"}
        </label>

        <textarea
          id={`answer-${assignmentId}`}
          name="answerText"
          maxLength={20000}
          rows={6}
          defaultValue={existingAnswer || ""}
          placeholder="Type your assignment answer here..."
          className="w-full rounded-lg border border-slate-600 bg-slate-800 px-4 py-3 text-white placeholder:text-slate-500"
        />

        <div>
          <label
            htmlFor={`submission-file-${assignmentId}`}
            className="mb-2 block text-sm font-semibold text-white"
          >
            Attach your completed work (optional)
          </label>

          <input
            id={`submission-file-${assignmentId}`}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.txt"
            onChange={(event) =>
              setFile(event.target.files?.[0] || null)
            }
            className="w-full rounded-lg border border-slate-600 bg-slate-800 p-3 text-sm text-white"
          />

          <p className="mt-1 text-xs text-slate-400">
            PDF, Word, JPG, PNG, WebP or TXT. Maximum 20 MB.
          </p>

          {file && (
            <p className="mt-2 text-xs text-green-300">
              Selected: {file.name}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="rounded-lg bg-blue-600 px-5 py-3 font-bold text-white hover:bg-blue-500 disabled:opacity-60"
        >
          {isPending
            ? "Please wait..."
            : existingAnswer || submittedAt
              ? "Update submission"
              : "Submit assignment"}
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
    </div>
  );
}
