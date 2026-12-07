
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function TeacherSignInPage() {
  const router = useRouter();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch("/api/live-learning/sign-in", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          username: username.trim(),
          password,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        setError(
          result.message || "Sign-in failed. Check your username and password."
        );
        return;
      }

      router.replace(result.redirectTo || "/live-learning/teacher");
      router.refresh();
    } catch {
      setError("Unable to connect. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="signin-page">
      <div className="signin-shell">
        <Link href="/" className="text-sm text-cyan-400">
          ← Back to homepage
        </Link>

        <div className="signin-card">
          <div className="mb-7">
            <p className="text-cyan-400 font-bold tracking-widest text-sm">
              MICAN TECHNOLOGIES
            </p>

            <h1 className="mt-3 text-3xl font-bold">
              Teacher Sign In
            </h1>

            <p className="mt-2 text-slate-400 text-sm">
              Sign in to your MICAN Live Learning teacher account.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="username" className="block text-sm mb-2">
                Username
              </label>

              <input
                id="username"
                type="text"
                required
                minLength={3}
                maxLength={254}
                autoComplete="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Enter your username"
                className="signin-input"
              />
              <p className="mt-1 text-xs text-slate-500">
                Existing teachers can also enter their registered email.
              </p>
            </div>

            <div>
              <label htmlFor="password" className="block text-sm mb-2">
                Password
              </label>

              <input
                id="password"
                type="password"
                required
                maxLength={72}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                className="signin-input"
              />
            </div>

            {error && (
              <p role="alert" className="text-sm text-red-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="signin-button"
              style={{
                display: "block",
                visibility: "visible",
                width: "100%",
                minHeight: "50px",
                padding: "14px 16px",
                color: "#ffffff",
                background: "linear-gradient(110deg, #102b4d, #087f83)",
                border: "none",
                borderRadius: "9px",
                fontSize: "16px",
                fontWeight: 700,
                opacity: loading ? 0.65 : 1,
                cursor: loading ? "wait" : "pointer",
              }}
            >
              {loading ? "Signing in..." : "Sign in"}
            </button>

            <p className="text-xs text-slate-500 text-center">
              Teacher dashboard access is available only after MICAN Super Admin approval.
            </p>
          </form>

          <p className="mt-6 text-sm text-slate-400 text-center">
            Not registered yet?{" "}
            <Link
              href="/live-learning/register"
              className="text-cyan-400 hover:underline"
            >
              Apply as a teacher
            </Link>
          </p>
        </div>

        <p className="mt-6 text-center text-xs text-slate-500">
          MICAN LIVE LEARNING
          <br />
          One Network. Many Schools. One Connected Future.
        </p>
      </div>
    </main>
  );
}
