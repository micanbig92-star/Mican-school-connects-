
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const BUCKET = "teacher-learning-materials";
const MAX_FILE_SIZE = 20 * 1024 * 1024;

const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
  "text/plain",
]);

function validId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value
  );
}

function field(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

async function getAuthorisedStudent(roomId: string, assignmentId: string) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: "Please sign in again." as const };
  }

  const admin = createAdminClient();

  const { data: student } = await admin
    .from("students")
    .select("id, school_id, status, must_change_password")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (
    !student ||
    student.status !== "active" ||
    student.must_change_password
  ) {
    return {
      error: "Your student account is not authorised to submit work." as const,
    };
  }

  const { data: school } = await admin
    .from("schools")
    .select("id")
    .eq("id", student.school_id)
    .eq("status", "approved")
    .maybeSingle();

  if (!school) {
    return { error: "Your school is not approved." as const };
  }

  const { data: enrolment } = await admin
    .from("classroom_room_enrolments")
    .select("id")
    .eq("school_id", student.school_id)
    .eq("student_id", student.id)
    .eq("room_id", roomId)
    .eq("status", "active")
    .maybeSingle();

  if (!enrolment) {
    return { error: "You are not enrolled in this classroom." as const };
  }

  const { data: assignment } = await admin
    .from("classroom_assignments")
    .select("id, due_at, status")
    .eq("id", assignmentId)
    .eq("room_id", roomId)
    .eq("school_id", student.school_id)
    .eq("status", "published")
    .maybeSingle();

  if (!assignment) {
    return { error: "This assignment is unavailable." as const };
  }

  if (
    assignment.due_at &&
    new Date(assignment.due_at).getTime() < Date.now()
  ) {
    return { error: "The submission deadline has passed." as const };
  }

  return { admin, student, assignment };
}

export async function createSubmissionUploadUrl(formData: FormData) {
  const roomId = field(formData, "roomId");
  const assignmentId = field(formData, "assignmentId");
  const fileName = field(formData, "fileName");
  const contentType = field(formData, "contentType");
  const fileSize = Number(field(formData, "fileSize"));

  if (!validId(roomId) || !validId(assignmentId)) {
    return { success: false, message: "Invalid classroom or assignment." };
  }

  if (!fileName || fileName.length > 180) {
    return { success: false, message: "Invalid file name." };
  }

  if (!ALLOWED_TYPES.has(contentType)) {
    return { success: false, message: "This file type is not allowed." };
  }

  if (
    !Number.isInteger(fileSize) ||
    fileSize < 1 ||
    fileSize > MAX_FILE_SIZE
  ) {
    return {
      success: false,
      message: "Files must be between 1 byte and 20 MB.",
    };
  }

  const auth = await getAuthorisedStudent(roomId, assignmentId);

  if ("error" in auth) {
    return { success: false, message: auth.error };
  }

  const safeName = fileName
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(-120);

  const path = [
    auth.student.school_id,
    roomId,
    auth.student.id,
    `submission-${crypto.randomUUID()}-${safeName}`,
  ].join("/");

  const { data, error } = await auth.admin.storage
    .from(BUCKET)
    .createSignedUploadUrl(path);

  if (error || !data) {
    return {
      success: false,
      message: "Could not prepare the upload. Please try again.",
    };
  }

  return {
    success: true,
    path: data.path,
    token: data.token,
  };
}

export async function submitClassroomAssignment(formData: FormData) {
  const assignmentId = field(formData, "assignmentId");
  const roomId = field(formData, "roomId");
  const answerText = field(formData, "answerText");
  const attachmentPath = field(formData, "attachmentPath");

  if (!validId(assignmentId) || !validId(roomId)) {
    return { success: false, message: "Invalid classroom or assignment." };
  }

  if (answerText.length > 20000) {
    return {
      success: false,
      message: "Your answer must not exceed 20,000 characters.",
    };
  }

  if (!answerText && !attachmentPath) {
    return {
      success: false,
      message: "Write an answer or attach a file before submitting.",
    };
  }

  const auth = await getAuthorisedStudent(roomId, assignmentId);

  if ("error" in auth) {
    return { success: false, message: auth.error };
  }

  const expectedPrefix =
    `${auth.student.school_id}/${roomId}/${auth.student.id}/`;

  if (
    attachmentPath &&
    (!attachmentPath.startsWith(expectedPrefix) ||
      attachmentPath.includes("..") ||
      attachmentPath.startsWith("/") ||
      attachmentPath.length > 500)
  ) {
    return {
      success: false,
      message: "Invalid attachment location.",
    };
  }

  const { data: existingSubmission, error: existingError } =
    await auth.admin
      .from("classroom_submissions")
      .select("id, status, score, attachment_url")
      .eq("school_id", auth.student.school_id)
      .eq("assignment_id", assignmentId)
      .eq("student_id", auth.student.id)
      .maybeSingle();

  if (existingError) {
    return {
      success: false,
      message: "Could not check your previous submission. Please try again.",
    };
  }

  if (
    existingSubmission?.status === "marked" ||
    (existingSubmission?.score !== null &&
      existingSubmission?.score !== undefined)
  ) {
    return {
      success: false,
      message:
        "Your assignment has already been graded. Contact your teacher if you need a correction.",
    };
  }

  const finalAttachment =
    attachmentPath ||
    (existingSubmission?.attachment_url?.startsWith(expectedPrefix)
      ? existingSubmission.attachment_url
      : null);

  const { error: submissionError } = await auth.admin
    .from("classroom_submissions")
    .upsert(
      {
        school_id: auth.student.school_id,
        assignment_id: assignmentId,
        student_id: auth.student.id,
        answer_text: answerText || null,
        attachment_url: finalAttachment,
        submitted_at: new Date().toISOString(),
        score: null,
        feedback: null,
        marked_by: null,
        marked_at: null,
        status: "submitted",
      },
      { onConflict: "assignment_id,student_id" }
    );

  if (submissionError) {
    console.error("Assignment submission failed:", submissionError.message);
    return {
      success: false,
      message: "Your work could not be submitted. Please try again.",
    };
  }

  revalidatePath(`/student/classrooms/${roomId}`);
  revalidatePath(`/teacher-portal/classrooms/${roomId}`);

  return {
    success: true,
    message: "Your assignment has been submitted successfully.",
  };
}
