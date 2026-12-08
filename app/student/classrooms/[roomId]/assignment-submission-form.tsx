"use client";

import { useState, useTransition } from "react";
import { submitClassroomAssignment } from "./submission-actions";

type Props = {
  roomId: string;
  assignmentId: string;
  existingAnswer?: string | null;
  submittedAt?: string | null;
  score?: number | null;
  feedback?: string | null;
  status?: string | null;
};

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

  function handleSubmit(formData: FormData) {
    setMessage("");
    setSuccess(false);

    startTransition(async () => {
      const result = await submitClassroomAssignment(formData);
      setMessage(result.message);
      setSuccess(result.success);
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

      <form action={handleSubmit} className="space-y-3">
        <input type="hidden" name="roomId" value={roomId} />
        <input type="hidden" name="assignmentId" value={assignmentId} />

        <label
          htmlFor={`answer-${assignmentId}`}
          className="block text-sm font-semibold text-white"
        >
          {existingAnswer ? "Update your answer" : "Submit your answer"}
        </label>

        <textarea
          id={`answer-${assignmentId}`}
          name="answerText"
          required
          maxLength={20000}
          rows={6}
          defaultValue={existingAnswer || ""}
          placeholder="Type your assignment answer here..."
          className="w-full rounded-lg border border-slate-600 bg-slate-800 px-4 py-3 text-white placeholder:text-slate-500"
        />

        <button
          type="submit"
          disabled={isPending}
          className="rounded-lg bg-blue-600 px-5 py-3 font-bold text-white hover:bg-blue-500 disabled:opacity-60"
        >
          {isPending
            ? "Submitting..."
            : existingAnswer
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