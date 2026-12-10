
"use client";

import { useState } from "react";
import Link from "next/link";
import {
  LiveKitRoom,
  VideoConference,
} from "@livekit/components-react";
import "@livekit/components-styles";

type Props = {
  tutorialId: string;
  role: "teacher" | "student";
};

export default function TeacherLiveClassroom({
  tutorialId,
  role,
}: Props) {
  const [credentials, setCredentials] = useState<{
    token: string;
    serverUrl: string;
    roomName: string;
  } | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function joinClassroom() {
    setLoading(true);
    setError("");

    try {
      const endpoint =
        role === "teacher"
          ? "/api/teacher-live-tutorials/teacher-token"
          : "/api/teacher-live-tutorials/student-token";

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({ tutorialId }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to join this classroom.");
      }

      if (
        typeof result.token !== "string" ||
        typeof result.serverUrl !== "string" ||
        typeof result.roomName !== "string"
      ) {
        throw new Error("The classroom service returned an invalid response.");
      }

      setCredentials({
        token: result.token,
        serverUrl: result.serverUrl,
        roomName: result.roomName,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  if (credentials) {
    return (
      <section className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700 p-4 text-white">
          <div>
            <h2 className="font-bold">
              {role === "teacher" ? "Teacher classroom" : "Class live lesson"}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Room: {credentials.roomName}
            </p>
          </div>
          <span className="rounded-full bg-emerald-950 px-3 py-1 text-xs font-semibold text-emerald-300">
            Connected
          </span>
        </div>

        <div className="min-h-[480px] bg-black">
          <LiveKitRoom
            token={credentials.token}
            serverUrl={credentials.serverUrl}
            connect={true}
            video={role === "teacher"}
            audio={role === "teacher"}
            onError={(err) => {
              console.error("Teacher class LiveKit error:", err);
              setError("The classroom connection encountered a problem.");
            }}
            onDisconnected={() => setCredentials(null)}
            data-lk-theme="default"
            style={{ height: "min(75vh, 760px)" }}
          >
            <VideoConference />
          </LiveKitRoom>
        </div>

        {error && (
          <p className="border-t border-red-900 bg-red-950/40 p-3 text-sm text-red-200">
            {error}
          </p>
        )}
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-700 bg-slate-900 p-6 text-center text-white sm:p-8">
      <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-blue-950 text-3xl">
        🎥
      </div>

      <h2 className="mt-5 text-2xl font-bold">
        {role === "teacher" ? "Start your live classroom" : "Join your class live lesson"}
      </h2>

      <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-slate-400">
        {role === "teacher"
          ? "Connect your camera and microphone to teach your assigned class live."
          : "Join your teacher's live lesson. Your student account starts with microphone and camera publishing disabled."}
      </p>

      {error && (
        <p role="alert" className="mt-5 rounded-lg bg-red-950 p-3 text-sm text-red-200">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={joinClassroom}
        disabled={loading}
        className="mt-7 w-full rounded-xl bg-blue-600 px-6 py-4 font-bold text-white hover:bg-blue-500 disabled:opacity-60"
      >
        {loading ? "Preparing classroom..." : "Enter Live Classroom"}
      </button>

      <Link
        href={role === "teacher" ? "/teacher-portal" : "/student/dashboard"}
        className="mt-5 inline-block text-sm text-slate-400 hover:text-white"
      >
        Return to dashboard
      </Link>
    </section>
  );
}
