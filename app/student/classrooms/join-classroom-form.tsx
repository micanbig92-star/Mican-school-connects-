
"use client";

import { useState, useTransition } from "react";
import { joinClassroomWithCode } from "./actions";

export default function JoinClassroomForm() {
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(formData: FormData) {
    setMessage("");
    setSuccess(false);

    startTransition(async () => {
      const result = await joinClassroomWithCode(formData);
      setMessage(result.message);
      setSuccess(result.success);
    });
  }

  return (
    <form action={handleSubmit} className="space-y-4">
      <label className="block text-sm font-medium text-slate-200">
        Classroom join code
      </label>

      <input
        name="joinCode"
        type="text"
        required
        minLength={8}
        maxLength={8}
        pattern="[A-Fa-f0-9]{8}"
        placeholder="Enter your 8-character code"
        autoComplete="off"
        className="w-full rounded-lg border border-slate-600 bg-slate-950 px-4 py-3 text-white uppercase outline-none focus:border-blue-500"
      />

      <button
        type="submit"
        disabled={isPending}
        className="w-full rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
      >
        {isPending ? "Joining classroom..." : "Join Classroom"}
      </button>

      {message && (
        <p
          role="status"
          className={`text-sm ${
            success ? "text-green-400" : "text-amber-300"
          }`}
        >
          {message}
        </p>
      )}
    </form>
  );
}
