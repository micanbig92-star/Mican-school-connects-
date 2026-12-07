
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function SignInPage() {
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
      const response = await fetch("/api/account/sign-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ username: username.trim(), password }),
      });

      const result = await response.json();

      if (!response.ok || !result.ok) {
        setError(result.message || "Username or password is incorrect.");
        return;
      }

      router.replace(result.redirectTo || "/school-access");
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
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
            <h1 className="mt-3 text-3xl font-bold">Welcome back</h1>
            <p className="mt-2 text-slate-400 text-sm">
              Sign in to MICAN SCHOOLS CONNECT.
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
                autoComplete="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Enter your username or existing email"
                className="signin-input"
              />
              <p className="mt-2 text-xs text-slate-500">
                Existing administrators can continue using their email address here.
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
          </form>

          <p className="mt-6 text-sm text-slate-400 text-center">
            Don't have a school account?{" "}
            <Link href="/register-school" className="text-cyan-400 hover:underline">
              Register your school
            </Link>
          </p>

          <p className="mt-5 text-xs text-slate-500 text-center">
            School access is subject to application approval.
          </p>
        </div>

        <p className="mt-6 text-center text-xs text-slate-500">
          One Network. Many Schools. One Connected Future.
        </p>
      </div>
    </main>
  );
}
