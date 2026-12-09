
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
  const { data: { user }, error } = await supabase.auth.getUser();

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

export async function createMaterialUploadUrl(formData: FormData) {
  const roomId = field(formData, "roomId");
  const fileName = field(formData, "fileName");
  const contentType = field(formData, "contentType");
  const sizeText = field(formData, "fileSize");

  if (!validId(roomId)) {
    return { success: false, message: "Invalid classroom." };
  }

  if (!fileName || fileName.length > 180) {
    return { success: false, message: "Invalid file name." };
  }

  if (!ALLOWED_TYPES.has(contentType)) {
    return { success: false, message: "This file type is not allowed." };
  }

  const fileSize = Number(sizeText);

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
    `${crypto.randomUUID()}-${safeName}`,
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

export async function saveClassroomMaterial(formData: FormData) {
  const roomId = field(formData, "roomId");
  const materialId = field(formData, "materialId");
  const title = field(formData, "title");
  const body = field(formData, "body");
  const attachmentPath = field(formData, "attachmentPath");
  const published = field(formData, "published") === "true";

  if (!validId(roomId)) {
    return { success: false, message: "Invalid classroom." };
  }

  if (materialId && !validId(materialId)) {
    return { success: false, message: "Invalid material." };
  }

  if (!title || title.length > 180) {
    return { success: false, message: "Enter a title of 1–180 characters." };
  }

  if (body.length > 30000) {
    return { success: false, message: "Notes must not exceed 30,000 characters." };
  }

  const auth = await getTeacherRoom(roomId);

  if ("error" in auth) {
    return { success: false, message: auth.error };
  }

  const expectedPrefix = `${auth.teacher.school_id}/${roomId}/${auth.teacher.id}/`;

  if (
    attachmentPath &&
    (!attachmentPath.startsWith(expectedPrefix) ||
      attachmentPath.includes("..") ||
      attachmentPath.startsWith("/") ||
      attachmentPath.length > 500)
  ) {
    return { success: false, message: "Invalid attachment location." };
  }

  if (materialId) {
    const { data: existing } = await auth.admin
      .from("classroom_materials")
      .select("id, attachment_url")
      .eq("id", materialId)
      .eq("school_id", auth.teacher.school_id)
      .eq("room_id", roomId)
      .eq("teacher_id", auth.teacher.id)
      .maybeSingle();

    if (!existing) {
      return { success: false, message: "Material not found." };
    }

    const { error } = await auth.admin
      .from("classroom_materials")
      .update({
        title,
        body: body || null,
        attachment_url: attachmentPath || null,
        published,
        updated_at: new Date().toISOString(),
      })
      .eq("id", materialId)
      .eq("school_id", auth.teacher.school_id)
      .eq("teacher_id", auth.teacher.id);

    if (error) {
      return { success: false, message: "Could not update this material." };
    }

    if (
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
      .from("classroom_materials")
      .insert({
        school_id: auth.teacher.school_id,
        room_id: roomId,
        teacher_id: auth.teacher.id,
        title,
        body: body || null,
        attachment_url: attachmentPath || null,
        published,
      });

    if (error) {
      return { success: false, message: "Could not save this material." };
    }
  }

  revalidatePath(`/teacher-portal/classrooms/${roomId}`);
  revalidatePath(`/student/classrooms/${roomId}`);

  return {
    success: true,
    message: published ? "Material published successfully." : "Draft saved successfully.",
  };
}

export async function deleteClassroomMaterial(formData: FormData) {
  const roomId = field(formData, "roomId");
  const materialId = field(formData, "materialId");

  if (!validId(roomId) || !validId(materialId)) {
    return { success: false, message: "Invalid classroom or material." };
  }

  const auth = await getTeacherRoom(roomId);

  if ("error" in auth) {
    return { success: false, message: auth.error };
  }

  const { data: material } = await auth.admin
    .from("classroom_materials")
    .select("id, attachment_url")
    .eq("id", materialId)
    .eq("school_id", auth.teacher.school_id)
    .eq("room_id", roomId)
    .eq("teacher_id", auth.teacher.id)
    .maybeSingle();

  if (!material) {
    return { success: false, message: "Material not found." };
  }

  const { error } = await auth.admin
    .from("classroom_materials")
    .delete()
    .eq("id", materialId)
    .eq("school_id", auth.teacher.school_id)
    .eq("teacher_id", auth.teacher.id);

  if (error) {
    return { success: false, message: "Could not delete this material." };
  }

  const expectedPrefix = `${auth.teacher.school_id}/${roomId}/${auth.teacher.id}/`;

  if (
    material.attachment_url &&
    material.attachment_url.startsWith(expectedPrefix)
  ) {
    await auth.admin.storage
      .from(BUCKET)
      .remove([material.attachment_url]);
  }

  revalidatePath(`/teacher-portal/classrooms/${roomId}`);
  revalidatePath(`/student/classrooms/${roomId}`);

  return { success: true, message: "Material deleted successfully." };
}
