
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
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export async function createTeacherClassroom(formData: FormData) {
  const classId = getField(formData, "classId");
  const title = getField(formData, "title");
  const description = getField(formData, "description");

  if (!isValidId(classId)) {
    return { success: false, message: "Please select a valid class." };
  }

  if (title.length < 3 || title.length > 100) {
    return { success: false, message: "Classroom title must be between 3 and 100 characters." };
  }

  if (description.length > 1000) {
    return { success: false, message: "Description must not exceed 1,000 characters." };
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, message: "Please sign in again." };
  }

  const admin = createAdminClient();

  const { data: teacher, error: teacherError } = await admin
    .from("teachers")
    .select("id, school_id, status, must_change_password")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (teacherError || !teacher || teacher.status !== "active" || teacher.must_change_password) {
    return { success: false, message: "Your teacher account is not authorised for this action." };
  }

  const { data: school, error: schoolError } = await admin
    .from("schools")
    .select("id")
    .eq("id", teacher.school_id)
    .eq("status", "approved")
    .maybeSingle();

  if (schoolError || !school) {
    return { success: false, message: "Your school is not currently approved." };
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
    return { success: false, message: "Your school teaching access is not active." };
  }

  const { data: classAssignment, error: assignmentError } = await admin
    .from("teacher_class_assignments")
    .select("class_id")
    .eq("school_id", teacher.school_id)
    .eq("teacher_id", teacher.id)
    .eq("class_id", classId)
    .maybeSingle();

  if (assignmentError || !classAssignment) {
    return { success: false, message: "You can only create classrooms for classes assigned to you." };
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
    return { success: false, message: "The selected class is unavailable." };
  }

  // Find active students already registered in this class and school.
  const { data: students, error: studentsError } = await admin
    .from("students")
    .select("id")
    .eq("school_id", teacher.school_id)
    .eq("class_id", classId)
    .eq("status", "active")
    .is("archived_at", null)
    .is("deleted_at", null);

  if (studentsError) {
    console.error("Student enrolment lookup failed:", studentsError.message);
    return { success: false, message: "Unable to load students for this class. Please try again." };
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const joinCode = randomBytes(4).toString("hex").toUpperCase();

    const { data: room, error: insertError } = await admin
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
      })
      .select("id")
      .single();

    if (insertError) {
      if (insertError.code === "23505") continue;

      console.error("Classroom creation failed:", insertError.message);
      return { success: false, message: "Unable to create the classroom. Please try again." };
    }

    // Automatically enrol the active students in the selected class.
    if (students && students.length > 0) {
      const enrolments = students.map((student) => ({
        school_id: teacher.school_id,
        room_id: room.id,
        student_id: student.id,
        enrolled_via: "automatic" as const,
        status: "active" as const,
      }));

      const { error: enrolmentError } = await admin
        .from("classroom_room_enrolments")
        .insert(enrolments);

      if (enrolmentError) {
        console.error("Automatic classroom enrolment failed:", enrolmentError.message);

        // Remove the new room if enrolment fails, avoiding a partially created classroom.
        const { error: rollbackError } = await admin
          .from("classroom_rooms")
          .delete()
          .eq("id", room.id)
          .eq("school_id", teacher.school_id)
          .eq("teacher_id", teacher.id);

        if (rollbackError) {
          console.error("Classroom rollback failed:", rollbackError.message);
        }

        return {
          success: false,
          message: "The classroom could not enrol its students. Please try again.",
        };
      }
    }

    revalidatePath("/teacher-portal");

    return {
      success: true,
      message: `Classroom created. ${students?.length || 0} active student(s) automatically enrolled.`,
    };
  }

  return {
    success: false,
    message: "Unable to generate a unique classroom code. Please try again.",
  };
}
