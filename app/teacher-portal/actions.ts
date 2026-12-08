"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

function getField(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function isValidId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value
  );
}

export async function createTeacherClassroom(formData: FormData) {
  const classId = getField(formData, "classId");
  const title = getField(formData, "title");
  const description = getField(formData, "description");

  if (!isValidId(classId)) {
    return { success: false, message: "Please select a valid class." };
  }

  if (title.length < 3 || title.length > 100) {
    return {
      success: false,
      message: "Classroom title must be between 3 and 100 characters.",
    };
  }

  if (description.length > 1000) {
    return {
      success: false,
      message: "Description must not exceed 1,000 characters.",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      success: false,
      message: "Please sign in again.",
    };
  }

  const admin = createAdminClient();

  const { data: teacher, error: teacherError } = await admin
    .from("teachers")
    .select("id, school_id, status, must_change_password")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (
    teacherError ||
    !teacher ||
    teacher.status !== "active" ||
    teacher.must_change_password
  ) {
    return {
      success: false,
      message: "Your teacher account is not authorised for this action.",
    };
  }

  const { data: school, error: schoolError } = await admin
    .from("schools")
    .select("id")
    .eq("id", teacher.school_id)
    .eq("status", "approved")
    .maybeSingle();

  if (schoolError || !school) {
    return {
      success: false,
      message: "Your school is not currently approved.",
    };
  }

  const { data: membership, error: membershipError } = await admin
    .from("school_memberships")
    .select("id")
    .eq("user_id", user.id)
    .eq("school_id", teacher.school_id)
    .eq("role", "teacher")
    .eq("status", "active")
    .maybeSingle();

  if (membershipError || !membership) {
    return {
      success: false,
      message: "Your school teaching access is not active.",
    };
  }

  const { data: classAssignment, error: assignmentError } = await admin
    .from("teacher_class_assignments")
    .select("class_id")
    .eq("school_id", teacher.school_id)
    .eq("teacher_id", teacher.id)
    .eq("class_id", classId)
    .maybeSingle();

  if (assignmentError || !classAssignment) {
    return {
      success: false,
      message: "You can only create classrooms for classes assigned to you.",
    };
  }

  const { data: schoolClass, error: classError } = await admin
    .from("school_classes")
    .select("id")
    .eq("id", classId)
    .eq("school_id", teacher.school_id)
    .is("archived_at", null)
    .is("deleted_at", null)
    .maybeSingle();

  if (classError || !schoolClass) {
    return {
      success: false,
      message: "The selected class is unavailable.",
    };
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const joinCode = randomBytes(4).toString("hex").toUpperCase();

    const { error: insertError } = await admin
      .from("classroom_rooms")
      .insert({
        school_id: teacher.school_id,
        class_id: classId,
        teacher_id: teacher.id,
        title,
        description: description || null,
        join_code: joinCode,
        status: "active",
        created_by: user.id,
      });

    if (!insertError) {
      revalidatePath("/teacher-portal");

      return {
        success: true,
        message: "Your classroom has been created successfully.",
      };
    }

    if (insertError.code !== "23505") {
      console.error("Classroom creation failed:", insertError.message);

      return {
        success: false,
        message: "Unable to create the classroom. Please try again.",
      };
    }
  }

  return {
    success: false,
    message: "Unable to generate a unique classroom code. Please try again.",
  };
}