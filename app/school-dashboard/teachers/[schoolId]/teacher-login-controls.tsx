
"use client";

import { useState, useTransition } from "react";
import {
  createTeacherLogin,
  getTeacherTemporaryPassword,
} from "./actions";

type Props = {
  schoolId: string;
  teacherId: string;
  teacherName: string;
  staffNumber: string;
  hasLogin: boolean;
};

export default function TeacherLoginControls({
  schoolId,
  teacherId,
  teacherName,
  staffNumber,
  hasLogin,
}: Props) {
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [credentials, setCredentials] = useState<{
    username: string;
    password: string;
  } | null>(null);

  function createLogin() {
    setMessage("");
    setCredentials(null);

    const formData = new FormData();
    formData.set("schoolId", schoolId);
    formData.set("teacherId", teacherId);

    startTransition(async () => {
      try {
        const result = await createTeacherLogin(formData);

        if (
          !result.success ||
          typeof result.username !== "string" ||
          typeof result.temporaryPassword !== "string"
        ) {
          setMessage(result.message || "Unable to create teacher login.");
          return;
        }

        setCredentials({
          username: result.username,
          password: result.temporaryPassword,
        });
        setMessage(result.message);
      } catch {
        setMessage("Unable to create this login. Please try again.");
      }
    });
  }

  function retrievePassword() {
    setMessage("");
    setCredentials(null);

    startTransition(async () => {
      try {
        const result = await getTeacherTemporaryPassword(
          schoolId,
          teacherId
        );

        if (
          !result.success ||
          !result.hasTemporaryPassword ||
          typeof result.username !== "string" ||
          typeof result.temporaryPassword !== "string"
        ) {
          setMessage(result.message || "Temporary password is unavailable.");
          return;
        }

        setCredentials({
          username: result.username,
          password: result.temporaryPassword,
        });

        setMessage(result.message);
      } catch {
        setMessage("Unable to retrieve the temporary password.");
      }
    });
  }

  async function copyCredentials() {
    if (!credentials) return;

    try {
      await navigator.clipboard.writeText(
        `Teacher: ${teacherName}\nUsername: ${credentials.username}\nTemporary password: ${credentials.password}`
      );
      setMessage("Login details copied.");
    } catch {
      setMessage("Copy was unavailable. You can copy the details manually.");
    }
  }

  return (
    <div className="teacher-login-controls">
      <h4>Teacher login</h4>

      <p>Staff number: {staffNumber}</p>

      {!hasLogin ? (
        <button
          className="signin-button"
          type="button"
          disabled={isPending}
          onClick={createLogin}
        >
          {isPending ? "Creating login..." : "Create teacher login"}
        </button>
      ) : (
        <button
          className="signin-button"
          type="button"
          disabled={isPending}
          onClick={retrievePassword}
        >
          {isPending ? "Checking..." : "Retrieve temporary password"}
        </button>
      )}

      {message && <p role="status">{message}</p>}

      {credentials && (
        <div className="signin-card">
          <h4>Teacher login details</h4>
          <p>Teacher: {teacherName}</p>
          <p>
            Username: <strong>{credentials.username}</strong>
          </p>
          <p>
            Temporary password: <strong>{credentials.password}</strong>
          </p>
          <p>
            The teacher must change this temporary password at first sign-in.
          </p>

          <button
            className="signin-button"
            type="button"
            onClick={copyCredentials}
          >
            Copy login details
          </button>
        </div>
      )}
    </div>
  );
}
