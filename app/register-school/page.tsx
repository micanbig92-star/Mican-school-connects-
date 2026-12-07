"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import "./register-school.css";

export default function RegisterSchoolPage() {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setError("");

    const form = event.currentTarget;
    const data = new FormData(form);
    const value = (name: string) =>
      String(data.get(name) || "").trim();

    const username = value("adminUsername").toLowerCase();
    const password = value("password");
    const confirmPassword = value("confirmPassword");

    if (
      username.length < 3 ||
      username.length > 32 ||
      !/^[a-z0-9._-]+$/.test(username)
    ) {
      setError("Username must be 3–32 characters using letters, numbers, dots, underscores or hyphens.");
      return;
    }

    if (password.length < 10 || password.length > 72) {
      setError("Password must contain 10–72 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }

    const registration = {
      schoolName: value("schoolName"),
      schoolType: value("schoolType"),
      country: value("country"),
      state: value("state"),
      city: value("city"),
      address: value("address"),
      schoolEmail: value("schoolEmail"),
      schoolPhone: value("schoolPhone"),
      website: value("website"),
      registrationNumber: value("registrationNumber"),
      adminName: value("adminName"),
      username,
      adminEmail: value("adminEmail"),
      password,
    };

    const required = [
      registration.schoolName,
      registration.schoolType,
      registration.country,
      registration.state,
      registration.city,
      registration.address,
      registration.schoolPhone,
      registration.adminName,
    ];

    if (required.some((item) => !item)) {
      setError("Please complete all required fields.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/register-school", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(registration),
      });

      const result = await response.json();

      if (!response.ok || !result.ok) {
        setError(result.message || "Registration could not be completed.");
        return;
      }

      setMessage(
        result.message ||
        "Your school application has been submitted. You can now sign in with your username and password."
      );

      form.reset();
    } catch {
      setError("Connection error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="registration-page">
      <header className="registration-top">
        <Link href="/" className="registration-brand">
          <span className="registration-mark">M</span>
          <span>
            <strong>MICAN</strong>
            <small>SCHOOLS CONNECT</small>
          </span>
        </Link>
        <Link href="/" className="registration-back">
          ← Back to homepage
        </Link>
      </header>

      <section className="registration-wrap">
        <div className="registration-intro">
          <span className="registration-kicker">JOIN THE NETWORK</span>
          <h1>
            Bring your school into a <em>connected future.</em>
          </h1>
          <p>
            Register your institution on MICAN SCHOOLS CONNECT.
            No email verification is required. Your school will
            still undergo an approval review.
          </p>

          <div className="registration-steps">
            <div><b>01</b><span>School details</span></div>
            <div><b>02</b><span>Create account</span></div>
            <div><b>03</b><span>School review</span></div>
            <div><b>04</b><span>Workspace access</span></div>
          </div>
        </div>

        <div className="registration-card">
          <div className="registration-card-heading">
            <span>NEW SCHOOL APPLICATION</span>
            <h2>School registration</h2>
            <p>Enter your institution's details and first administrator.</p>
          </div>

          <form className="school-registration-form" onSubmit={handleSubmit}>
            <h3>School information</h3>

            <label>
              Official school name
              <input name="schoolName" type="text" maxLength={150}
                placeholder="Example Secondary School" required />
            </label>

            <div className="registration-fields">
              <label>
                School type
                <select name="schoolType" defaultValue="" required>
                  <option value="" disabled>Select type</option>
                  <option>Primary</option>
                  <option>Secondary</option>
                  <option>Combined</option>
                  <option>Technical / Vocational</option>
                  <option>College</option>
                  <option>University</option>
                  <option>Other</option>
                </select>
              </label>

              <label>
                Country
                <input name="country" defaultValue="Nigeria"
                  maxLength={100} required />
              </label>
            </div>

            <div className="registration-fields">
              <label>
                State
                <input name="state" placeholder="State"
                  maxLength={100} required />
              </label>
              <label>
                City / town
                <input name="city" placeholder="City or town"
                  maxLength={100} required />
              </label>
            </div>

            <label>
              School address
              <input name="address" placeholder="Full school address"
                maxLength={250} required />
            </label>

            <div className="registration-fields">
              <label>
                School contact email <span className="optional-label">Optional</span>
                <input name="schoolEmail" type="email"
                  placeholder="school@example.com" maxLength={254} />
              </label>
              <label>
                School phone number
                <input name="schoolPhone" type="tel"
                  placeholder="+234..." maxLength={30} required />
              </label>
            </div>

            <label>
              School website <span className="optional-label">Optional</span>
              <input name="website" type="url"
                placeholder="https://www.example.com" maxLength={250} />
            </label>

            <label>
              Registration number <span className="optional-label">Optional</span>
              <input name="registrationNumber"
                placeholder="Official registration number" maxLength={100} />
            </label>

            <div className="registration-form-divider" />

            <h3>First school administrator</h3>
            <p className="registration-helper">
              This person will manage the school's application.
            </p>

            <label>
              Administrator full name
              <input name="adminName" placeholder="Full name"
                maxLength={150} autoComplete="name" required />
            </label>

            <label>
              Choose administrator username
              <input name="adminUsername" type="text"
                placeholder="Choose a unique username"
                minLength={3} maxLength={32}
                pattern="[A-Za-z0-9._-]+"
                autoComplete="username" required />
            </label>

            <p className="registration-helper">
              Use this username and your password to sign in.
            </p>

            <label>
              Administrator contact email <span className="optional-label">Optional</span>
              <input name="adminEmail" type="email"
                placeholder="admin@example.com"
                autoComplete="email" maxLength={254} />
            </label>

            <p className="registration-helper">
              Email is optional and is not needed to sign in.
              No verification email will be sent.
            </p>

            <label>
              Create password
              <input name="password" type="password"
                autoComplete="new-password" minLength={10}
                maxLength={72} placeholder="At least 10 characters" required />
            </label>

            <label>
              Confirm password
              <input name="confirmPassword" type="password"
                autoComplete="new-password" minLength={10}
                maxLength={72} placeholder="Enter the password again" required />
            </label>

            {error && (
              <p role="alert" className="registration-security-note">
                {error}
              </p>
            )}

            {message && (
              <p role="status" className="registration-security-note">
                {message}
              </p>
            )}

            <p className="registration-security-note">
              Creating an account does not automatically approve a school.
              Workspace access remains locked until the application is reviewed.
            </p>

            <button className="registration-submit" type="submit" disabled={loading}>
              {loading ? "Registering school..." : "Register school"}
            </button>

            <p className="registration-footer-note">
              Already registered? <Link href="/">Return to homepage</Link>
            </p>
          </form>
        </div>
      </section>

      <footer className="registration-footer">
        © {new Date().getFullYear()} MICAN Technologies ·
        One Network. Many Schools. One Connected Future.
      </footer>
    </main>
  );
}