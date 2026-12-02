
"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getPlatformAdmin } from "@/lib/supabase/platform-admin";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function requirePlatformAdmin() {
  const user = await getPlatformAdmin();

  if (!user) redirect("/school-access");

  return user;
}

function getTeacherId(formData: FormData) {
  const teacherId = String(formData.get("teacherId") || "").trim();

  if (!UUID.test(teacherId)) {
    throw new Error("Invalid teacher account.");
  }

  return teacherId;
}

function refreshTeacherPages() {
  revalidatePath("/platform-admin/live-learning/teachers");
  revalidatePath("/platform-admin/live-learning");
  revalidatePath("/live-learning/teacher");
}

async function updateTeacherApplication(
  formData: FormData,
  nextStatus: "approved" | "rejected"
) {
  const user = await requirePlatformAdmin();
  const teacherId = getTeacherId(formData);
  const admin = createAdminClient();

  const update =
    nextStatus === "approved"
      ? {
          status: "approved",
          approved_by: user.id,
          approved_at: new Date().toISOString(),
        }
      : {
          status: "rejected",
          approved_by: null,
          approved_at: null,
        };

  const { data, error } = await admin
    .from("platform_live_teachers")
    .update(update)
    .eq("id", teacherId)
    .eq("status", "pending")
    .is("archived_at", null)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("Teacher application update failed:", error.message);
    throw new Error("Unable to update this application. Please try again.");
  }

  if (!data) {
    throw new Error(
      "This application is no longer active and pending. Refresh the page."
    );
  }

  refreshTeacherPages();
}

export async function approveLiveTeacher(formData: FormData) {
  await updateTeacherApplication(formData, "approved");
}

export async function rejectLiveTeacher(formData: FormData) {
  await updateTeacherApplication(formData, "rejected");
}

export async function archiveLiveTeacher(formData: FormData) {
  const user = await requirePlatformAdmin();
  const teacherId = getTeacherId(formData);
  const admin = createAdminClient();

  const { data, error } = await admin
    .from("platform_live_teachers")
    .update({
      archived_at: new Date().toISOString(),
    })
    .eq("id", teacherId)
    .is("archived_at", null)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("Teacher archive failed:", error.message);
    throw new Error("Unable to archive this teacher. Please try again.");
  }

  if (!data) {
    throw new Error("This teacher is not active. Refresh the page.");
  }

  refreshTeacherPages();
}

export async function moveLiveTeacherToTrash(formData: FormData) {
  const user = await requirePlatformAdmin();
  const teacherId = getTeacherId(formData);
  const admin = createAdminClient();

  const { data, error } = await admin
    .from("platform_live_teachers")
    .update({
      deleted_at: new Date().toISOString(),
      deleted_by: user.id,
      archived_at: null,
    })
    .eq("id", teacherId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("Teacher move to Trash failed:", error.message);
    throw new Error("Unable to move this teacher to Trash. Please try again.");
  }

  if (!data) {
    throw new Error("This teacher is already in Trash. Refresh the page.");
  }

  refreshTeacherPages();
}

export async function restoreLiveTeacher(formData: FormData) {
  await requirePlatformAdmin();
  const teacherId = getTeacherId(formData);
  const admin = createAdminClient();

  const { data, error } = await admin
    .from("platform_live_teachers")
    .update({
      archived_at: null,
      deleted_at: null,
      deleted_by: null,
    })
    .eq("id", teacherId)
    .or("archived_at.not.is.null,deleted_at.not.is.null")
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("Teacher restore failed:", error.message);
    throw new Error("Unable to restore this teacher. Please try again.");
  }

  if (!data) {
    throw new Error("This teacher is not archived or in Trash.");
  }

  refreshTeacherPages();
}
