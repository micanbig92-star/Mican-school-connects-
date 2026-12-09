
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
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function field(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

async function getAuthorisedTeacher() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { error: "Please sign in again." as const };
  }

  const admin = createAdminClient();

  const { data: teacher } = await admin
    .from("teachers")
    .select("id, school_id, status, must_change_password")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (!teacher || teacher.status !== "active" || teacher.must_change_password) {
    return { error: "Your teacher account is not authorised." as const };
  }

  const { data: school } = await admin
    .from("schools")
    .select("id")
    .eq("id", teacher.school_id)
    .eq("status", "approved")
    .maybeSingle();

  if (!school) {
    return { error: "Your school is not approved." as const };
  }

  const { data: membership } = await admin
    .from("school_memberships")
    .select("id")
    .eq("user_id", user.id)
    .eq("school_id", teacher.school_id)
    .eq("role", "teacher")
    .eq("status", "active")
    .maybeSingle();

  if (!membership) {
    return { error: "Your teaching access is not active." as const };
  }

  return { admin, teacher };
}

async function getTeacherRoom(roomId: string) {
  const auth = await getAuthorisedTeacher();

  if ("error" in auth) return auth;

  const { data: room } = await auth.admin
    .from("classroom_rooms")
    .select("id")
    .eq("id", roomId)
    .eq("school_id", auth.teacher.school_id)
    .eq("teacher_id", auth.teacher.id)
    .maybeSingle();

  if (!room) {
    return { error: "Classroom not found or access denied." as const };
  }

  return auth;
}

export async function createAssignmentUploadUrl(formData: FormData) {
  const roomId = field(formData, "roomId");
  const fileName = field(formData, "fileName");
  const contentType = field(formData, "contentType");
  const fileSize = Number(field(formData, "fileSize"));

  if (!validId(roomId)) {
    return { success: false, message: "Invalid classroom." };
  }

  if (!fileName || fileName.length > 180) {
    return { success: false, message: "Invalid file name." };
  }

  if (!ALLOWED_TYPES.has(contentType)) {
    return { success: false, message: "This file type is not allowed." };
  }

  if (!Number.isInteger(fileSize) || fileSize < 1 || fileSize > MAX_FILE_SIZE) {
    return { success: false, message: "Files must be between 1 byte and 20 MB." };
  }

  const auth = await getTeacherRoom(roomId);

  if ("error" in auth) {
    return { success: false, message: auth.error };
  }

  const safeName = fileName
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(-120);

  const path = [
    auth.teacher.school_id,
    roomId,
    auth.teacher.id,
    `assignment-${crypto.randomUUID()}-${safeName}`,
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

export async function saveClassroomAssignment(formData: FormData) {
  const roomId = field(formData, "roomId");
  const assignmentId = field(formData, "assignmentId");
  const title = field(formData, "title");
  const instructions = field(formData, "instructions");
  const dueAtText = field(formData, "dueAt");
  const maxScore = Number(field(formData, "maxScore"));
  const attachmentPath = field(formData, "attachmentPath");
  const status = field(formData, "status");

  if (!validId(roomId)) {
    return { success: false, message: "Invalid classroom." };
  }

  if (assignmentId && !validId(assignmentId)) {
    return { success: false, message: "Invalid assignment." };
  }

  if (!title || title.length > 180) {
    return { success: false, message: "Enter a title of 1–180 characters." };
  }

  if (instructions.length > 30000) {
    return { success: false, message: "Instructions must not exceed 30,000 characters." };
  }

  if (!Number.isFinite(maxScore) || maxScore <= 0 || maxScore > 100000) {
    return { success: false, message: "Enter a valid maximum score." };
  }

  if (status !== "draft" && status !== "published") {
    return { success: false, message: "Invalid assignment status." };
  }

  let dueAt: string | null = null;

  if (dueAtText) {
    const parsedDate = new Date(dueAtText);

    if (Number.isNaN(parsedDate.getTime())) {
      return { success: false, message: "Enter a valid deadline." };
    }

    dueAt = parsedDate.toISOString();
  }

  const auth = await getTeacherRoom(roomId);

  if ("error" in auth) {
    return { success: false, message: auth.error };
  }

  const expectedPrefix =
    `${auth.teacher.school_id}/${roomId}/${auth.teacher.id}/`;

  if (
    attachmentPath &&
    (!attachmentPath.startsWith(expectedPrefix) ||
      attachmentPath.includes("..") ||
      attachmentPath.startsWith("/") ||
      attachmentPath.length > 500)
  ) {
    return { success: false, message: "Invalid attachment location." };
  }

  if (assignmentId) {
    const { data: existing } = await auth.admin
      .from("classroom_assignments")
      .select("id, attachment_url")
      .eq("id", assignmentId)
      .eq("school_id", auth.teacher.school_id)
      .eq("room_id", roomId)
      .eq("teacher_id", auth.teacher.id)
      .maybeSingle();

    if (!existing) {
      return { success: false, message: "Assignment not found." };
    }

    // Keep the existing attachment when no replacement is uploaded.
    const finalAttachment =
      attachmentPath || existing.attachment_url || null;

    const { error } = await auth.admin
      .from("classroom_assignments")
      .update({
        title,
        instructions: instructions || null,
        due_at: dueAt,
        max_score: maxScore,
        attachment_url: finalAttachment,
        status,
        updated_at: new Date().toISOString(),
      })
      .eq("id", assignmentId)
      .eq("school_id", auth.teacher.school_id)
      .eq("teacher_id", auth.teacher.id);

    if (error) {
      return { success: false, message: "Could not update this assignment." };
    }

    if (
      attachmentPath &&
      existing.attachment_url &&
      existing.attachment_url !== attachmentPath &&
      existing.attachment_url.startsWith(expectedPrefix)
    ) {
      await auth.admin.storage
        .from(BUCKET)
        .remove([existing.attachment_url]);
    }
  } else {
    const { error } = await auth.admin
      .from("classroom_assignments")
      .insert({
        school_id: auth.teacher.school_id,
        room_id: roomId,
        teacher_id: auth.teacher.id,
        title,
        instructions: instructions || null,
        due_at: dueAt,
        max_score: maxScore,
        attachment_url: attachmentPath || null,
        status,
      });

    if (error) {
      return { success: false, message: "Could not save this assignment." };
    }
  }

  revalidatePath(`/teacher-portal/classrooms/${roomId}`);
  revalidatePath(`/student/classrooms/${roomId}`);

  return {
    success: true,
    message:
      status === "published"
        ? "Assignment published successfully."
        : "Assignment draft saved successfully.",
  };
}

export async function deleteClassroomAssignment(formData: FormData) {
  const roomId = field(formData, "roomId");
  const assignmentId = field(formData, "assignmentId");

  if (!validId(roomId) || !validId(assignmentId)) {
    return { success: false, message: "Invalid classroom or assignment." };
  }

  const auth = await getTeacherRoom(roomId);

  if ("error" in auth) {
    return { success: false, message: auth.error };
  }

  const { data: assignment } = await auth.admin
    .from("classroom_assignments")
    .select("id, attachment_url")
    .eq("id", assignmentId)
    .eq("school_id", auth.teacher.school_id)
    .eq("room_id", roomId)
    .eq("teacher_id", auth.teacher.id)
    .maybeSingle();

  if (!assignment) {
    return { success: false, message: "Assignment not found." };
  }

  // Do not delete an assignment that already has student submissions.
  const { count, error: countError } = await auth.admin
    .from("classroom_submissions")
    .select("id", { count: "exact", head: true })
    .eq("school_id", auth.teacher.school_id)
    .eq("assignment_id", assignmentId);

  if (countError) {
    return { success: false, message: "Could not check assignment submissions." };
  }

  if ((count || 0) > 0) {
    return {
      success: false,
      message: "This assignment has student submissions. Keep it so records and grades are preserved.",
    };
  }

  const { error } = await auth.admin
    .from("classroom_assignments")
    .delete()
    .eq("id", assignmentId)
    .eq("school_id", auth.teacher.school_id)
    .eq("teacher_id", auth.teacher.id);

  if (error) {
    return { success: false, message: "Could not delete this assignment." };
  }

  const expectedPrefix =
    `${auth.teacher.school_id}/${roomId}/${auth.teacher.id}/`;

  if (
    assignment.attachment_url &&
    assignment.attachment_url.startsWith(expectedPrefix)
  ) {
    await auth.admin.storage
      .from(BUCKET)
      .remove([assignment.attachment_url]);
  }

  revalidatePath(`/teacher-portal/classrooms/${roomId}`);
  revalidatePath(`/student/classrooms/${roomId}`);

  return { success: true, message: "Assignment deleted successfully." };
}
