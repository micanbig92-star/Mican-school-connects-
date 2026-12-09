
"use client";

import { useState, useTransition } from "react";
import {
  gradeClassroomSubmission,
  returnClassroomSubmission,
} from "./grading-actions";

type Props = {
  submissionId: string;
  roomId: string;
  maxScore: number;
  status: string;
};

export default function GradingForm({
  submissionId,
  roomId,
  maxScore,
  status,
}: Props) {
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [score, setScore] = useState("");
  const [feedback, setFeedback] = useState("");

  if (status !== "submitted" && status !== "returned") {
    return null;
  }

  function handleGrade(formData: FormData) {
    formData.set("submissionId", submissionId);
    formData.set("roomId", roomId);

    startTransition(async () => {
      try {
        const result = await gradeClassroomSubmission(formData);
        setMessage(result.message || "Action completed.");
      } catch {
        setMessage("Unable to save the grade. Please try again.");
      }
    });
  }

  function handleReturn(formData: FormData) {
    formData.set("submissionId", submissionId);
    formData.set("roomId", roomId);

    startTransition(async () => {
      try {
        const result = await returnClassroomSubmission(formData);
        setMessage(result.message || "Action completed.");
      } catch {
        setMessage("Unable to return this assignment. Please try again.");
      }
    });
  }

  return (
    <div className="mt-5 space-y-4 border-t border-slate-700 pt-5">
      <form action={handleGrade} className="space-y-3">
        <h5 className="font-semibold text-blue-300">
          Grade this assignment
        </h5>

        <div>
          <label className="mb-1 block text-sm text-slate-300">
            Score (maximum: {maxScore})
          </label>

          <input
            type="number"
            name="score"
            min="0"
            max={maxScore}
            step="any"
            required
            value={score}
            onChange={(event) => setScore(event.target.value)}
            className="w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-3 text-white"
            placeholder="Enter student's score"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm text-slate-300">
            Feedback (optional)
          </label>

          <textarea
            name="feedback"
            rows={3}
            maxLength={5000}
            value={feedback}
            onChange={(event) => setFeedback(event.target.value)}
            className="w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-3 text-white"
            placeholder="Write feedback for the student"
          />
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="rounded-lg bg-blue-600 px-5 py-3 font-semibold text-white disabled:opacity-50"
        >
          {isPending ? "Saving..." : "Save Grade"}
        </button>
      </form>

      <form action={handleReturn} className="space-y-3">
        <h5 className="font-semibold text-amber-300">
          Return for correction
        </h5>

        <textarea
          name="feedback"
          rows={3}
          minLength={3}
          maxLength={5000}
          required
          className="w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-3 text-white"
          placeholder="Explain what the student should correct"
        />

        <button
          type="submit"
          disabled={isPending}
          className="rounded-lg bg-amber-600 px-5 py-3 font-semibold text-white disabled:opacity-50"
        >
          {isPending ? "Processing..." : "Return to Student"}
        </button>
      </form>

      {message && (
        <p
          aria-live="polite"
          className="rounded-lg bg-slate-800 p-3 text-sm text-slate-200"
        >
          {message}
        </p>
      )}
    </div>
  );
}
