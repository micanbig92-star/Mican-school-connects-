"use server";

import { revalidatePath } from "next/cache";
import { requireSchoolManager } from "@/lib/supabase/school-manager";

function field(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function validId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export async function saveTeacherClassAssignments(formData: FormData) {
  const schoolId = field(formData, "schoolId");
  const teacherId = field(formData, "teacherId");

  if (!validId(schoolId) || !validId(teacherId)) {
    return { success: false, message: "Invalid school or teacher." };
  }

  const selectedClassIds = [
    ...new Set(
      formData
        .getAll("classIds")
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim())
    ),
  ];

  if (selectedClassIds.some((id) => !validId(id))) {
    return { success: false, message: "One or more selected classes are invalid." };
  }

  const { admin, user } = await requireSchoolManager(schoolId);

  const { data: teacher, error: teacherError } = await admin
    .from("teachers")
    .select("id, status, archived_at, deleted_at")
    .eq("id", teacherId)
    .eq("school_id", schoolId)
    .maybeSingle();

  if (
    teacherError ||
    !teacher ||
    teacher.status !== "active" ||
    teacher.archived_at ||
    teacher.deleted_at
  ) {
    return {
      success: false,
      message: "Only active teachers can be assigned to classes.",
    };
  }

  if (selectedClassIds.length > 0) {
    const { data: classes, error: classesError } = await admin
      .from("school_classes")
      .select("id")
      .eq("school_id", schoolId)
      .is("archived_at", null)
      .is("deleted_at", null)
      .in("id", selectedClassIds);

    if (
      classesError ||
      !classes ||
      classes.length !== selectedClassIds.length
    ) {
      return {
        success: false,
        message: "Some selected classes are unavailable. Please refresh and try again.",
      };
    }
  }

  const { data: currentAssignments, error: currentError } = await admin
    .from("teacher_class_assignments")
    .select("class_id")
    .eq("school_id", schoolId)
    .eq("teacher_id", teacherId);

  if (currentError) {
    return {
      success: false,
      message: "Unable to load the teacher's current class assignments.",
    };
  }

  const currentIds = (currentAssignments || []).map((item) => item.class_id);
  const toAdd = selectedClassIds.filter((id) => !currentIds.includes(id));
  const toRemove = currentIds.filter((id) => !selectedClassIds.includes(id));

  if (toAdd.length > 0) {
    const { error: insertError } = await admin
      .from("teacher_class_assignments")
      .insert(
        toAdd.map((classId) => ({
          school_id: schoolId,
          teacher_id: teacherId,
          class_id: classId,
          created_by: user.id,
        }))
      );

    if (insertError) {
      console.error("Teacher class assignment failed:", insertError.message);
      return {
        success: false,
        message: "Unable to save the new class assignments.",
      };
    }
  }

  if (toRemove.length > 0) {
    const { error: deleteError } = await admin
      .from("teacher_class_assignments")
      .delete()
      .eq("school_id", schoolId)
      .eq("teacher_id", teacherId)
      .in("class_id", toRemove);

    if (deleteError) {
      console.error("Teacher class removal failed:", deleteError.message);
      return {
        success: false,
        message: "Some old class assignments could not be removed.",
      };
    }
  }

  revalidatePath(`/school-dashboard/teachers/${schoolId}`);
  revalidatePath("/teacher-portal");

  return {
    success: true,
    message: "Teacher class assignments saved successfully.",
  };
}