
"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireSchoolManager } from "@/lib/supabase/school-manager";
import {
  encryptStudentPassword,
  decryptStudentPassword,
} from "@/lib/security/student-password-vault";

function field(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function validId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

const validGenders = ["female", "male", "prefer_not_to_say"];
const validEmploymentTypes = ["full_time", "part_time", "contract"];
const validStatuses = ["active", "inactive", "on_leave"];

function validateTeacher(formData: FormData) {
  const staffNumber = field(formData, "staffNumber");
  const fullName = field(formData, "fullName");
  const email = field(formData, "email");
  const phone = field(formData, "phone");
  const gender = field(formData, "gender");
  const subject = field(formData, "subjectSpecialisation");
  const employmentType = field(formData, "employmentType");
  const joinedOn = field(formData, "joinedOn");

  if (
    staffNumber.length < 1 ||
    staffNumber.length > 40 ||
    fullName.length < 2 ||
    fullName.length > 160
  ) {
    throw new Error("Enter a valid staff number and teacher name.");
  }

  if (
    email &&
    (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
  ) {
    throw new Error("Enter a valid email address.");
  }

  if (phone.length > 40 || subject.length > 160) {
    throw new Error("Phone number or subject specialisation is too long.");
  }

  if (gender && !validGenders.includes(gender)) {
    throw new Error("Choose a valid gender.");
  }

  if (!validEmploymentTypes.includes(employmentType)) {
    throw new Error("Choose a valid employment type.");
  }

  if (joinedOn && !/^\d{4}-\d{2}-\d{2}$/.test(joinedOn)) {
    throw new Error("Enter a valid joining date.");
  }

  return {
    staff_number: staffNumber,
    full_name: fullName,
    email: email || null,
    phone: phone || null,
    gender: gender || null,
    subject_specialisation: subject || null,
    employment_type: employmentType,
    joined_on: joinedOn || null,
  };
}

export async function createTeacher(formData: FormData) {
  const schoolId = field(formData, "schoolId");
  const teacher = validateTeacher(formData);

  const { admin, user } = await requireSchoolManager(schoolId);

  const { error } = await admin.from("teachers").insert({
    ...teacher,
    school_id: schoolId,
    created_by: user.id,
  });

  if (error) {
    if (error.code === "23505") {
      throw new Error("This staff number is already registered.");
    }

    console.error(error.message);
    throw new Error("Unable to register teacher.");
  }

  revalidatePath(`/school-dashboard/teachers/${schoolId}`);
}

export async function createTeacherLogin(formData: FormData) {
  const schoolId = field(formData, "schoolId");
  const teacherId = field(formData, "teacherId");

  if (!validId(schoolId) || !validId(teacherId)) {
    return { success: false, message: "Invalid school or teacher record." };
  }

  const { admin } = await requireSchoolManager(schoolId);

  const { data: school, error: schoolError } = await admin
    .from("schools")
    .select("school_code")
    .eq("id", schoolId)
    .eq("status", "approved")
    .single();

  if (schoolError || !school?.school_code) {
    return { success: false, message: "Unable to verify the school." };
  }

  const { data: teacher, error: teacherError } = await admin
    .from("teachers")
    .select("id, staff_number, full_name, status, auth_user_id")
    .eq("id", teacherId)
    .eq("school_id", schoolId)
    .is("archived_at", null)
    .is("deleted_at", null)
    .single();

  if (teacherError || !teacher) {
    return { success: false, message: "Teacher record was not found." };
  }

  if (teacher.status !== "active") {
    return {
      success: false,
      message: "Only active teachers can receive login accounts.",
    };
  }

  if (teacher.auth_user_id) {
    return {
      success: false,
      message: "This teacher already has a login account.",
    };
  }

  const username = `${school.school_code}/${teacher.staff_number}`;

  const { data: existingUsername, error: usernameLookupError } = await admin
    .from("account_usernames")
    .select("user_id")
    .ilike("username", username)
    .maybeSingle();

  if (usernameLookupError) {
    return { success: false, message: "Unable to check username availability." };
  }

  if (existingUsername) {
    return {
      success: false,
      message: "This teacher username is already in use. Check the staff number.",
    };
  }

  let temporaryPassword: string;

  try {
    temporaryPassword = randomBytes(16).toString("base64url");
  } catch {
    return { success: false, message: "Unable to generate login credentials." };
  }

  let encryptedPassword: string;

  try {
    encryptedPassword = encryptStudentPassword(temporaryPassword);
  } catch {
    return {
      success: false,
      message: "Secure password storage is not configured. Contact platform support.",
    };
  }

  const loginEmail = `teacher-${teacher.id}@accounts.mican-schools-connect.com`;

  const { data: created, error: createError } =
    await admin.auth.admin.createUser({
      email: loginEmail,
      password: temporaryPassword,
      email_confirm: true,
      user_metadata: {
        full_name: teacher.full_name,
        username,
        account_type: "school_teacher",
        school_id: schoolId,
      },
    });

  if (createError || !created.user) {
    console.error("Teacher account creation failed:", createError?.message);
    return {
      success: false,
      message: "Unable to create the teacher login account.",
    };
  }

  const userId = created.user.id;

  const rollback = async () => {
    await admin.auth.admin.deleteUser(userId);
  };

  const { error: profileError } = await admin
    .from("profiles")
    .upsert({ id: userId, full_name: teacher.full_name });

  if (profileError) {
    await rollback();
    return { success: false, message: "Unable to save teacher account details." };
  }

  const { error: usernameError } = await admin
    .from("account_usernames")
    .insert({ user_id: userId, username });

  if (usernameError) {
    await rollback();
    return {
      success: false,
      message: "Unable to save the teacher username. Please try again.",
    };
  }

  const { error: membershipError } = await admin
    .from("school_memberships")
    .insert({
      school_id: schoolId,
      user_id: userId,
      role: "teacher",
      status: "active",
    });

  if (membershipError) {
    await admin.from("account_usernames").delete().eq("user_id", userId);
    await rollback();
    return {
      success: false,
      message: "Unable to connect the teacher account to this school.",
    };
  }

  const { data: linkedTeacher, error: linkError } = await admin
    .from("teachers")
    .update({
      auth_user_id: userId,
      must_change_password: true,
      temporary_password_encrypted: encryptedPassword,
    })
    .eq("id", teacherId)
    .eq("school_id", schoolId)
    .is("auth_user_id", null)
    .select("id")
    .maybeSingle();

  if (linkError || !linkedTeacher) {
    await admin
      .from("school_memberships")
      .delete()
      .eq("school_id", schoolId)
      .eq("user_id", userId);

    await admin.from("account_usernames").delete().eq("user_id", userId);
    await rollback();

    return {
      success: false,
      message: "The teacher account could not be linked to the staff record.",
    };
  }

  revalidatePath(`/school-dashboard/teachers/${schoolId}`);

  return {
    success: true,
    teacherName: teacher.full_name,
    username,
    temporaryPassword,
    message: "Teacher login account created successfully.",
  };
}

export async function getTeacherTemporaryPassword(
  schoolId: string,
  teacherId: string,
) {
  if (!validId(schoolId) || !validId(teacherId)) {
    return {
      success: false,
      hasTemporaryPassword: false,
      message: "Invalid school or teacher record.",
    };
  }

  const { admin } = await requireSchoolManager(schoolId);

  const { data: school, error: schoolError } = await admin
    .from("schools")
    .select("school_code")
    .eq("id", schoolId)
    .eq("status", "approved")
    .single();

  if (schoolError || !school?.school_code) {
    return {
      success: false,
      hasTemporaryPassword: false,
      message: "Unable to verify the school.",
    };
  }

  const { data: teacher, error: teacherError } = await admin
    .from("teachers")
    .select(
      "id, staff_number, full_name, auth_user_id, must_change_password, temporary_password_encrypted",
    )
    .eq("id", teacherId)
    .eq("school_id", schoolId)
    .maybeSingle();

  if (teacherError || !teacher) {
    return {
      success: false,
      hasTemporaryPassword: false,
      message: "Teacher record was not found.",
    };
  }

  if (
    !teacher.auth_user_id ||
    !teacher.must_change_password ||
    !teacher.temporary_password_encrypted
  ) {
    return {
      success: true,
      hasTemporaryPassword: false,
      message: "The teacher has changed their password or no temporary password is available.",
    };
  }

  try {
    const temporaryPassword = decryptStudentPassword(
      teacher.temporary_password_encrypted,
    );

    return {
      success: true,
      hasTemporaryPassword: true,
      teacherName: teacher.full_name,
      username: `${school.school_code}/${teacher.staff_number}`,
      temporaryPassword,
      message: "Temporary password is available.",
    };
  } catch {
    console.error("Unable to decrypt teacher temporary password.");
    return {
      success: false,
      hasTemporaryPassword: false,
      message: "The temporary password could not be retrieved securely.",
    };
  }
}

export async function updateTeacher(formData: FormData) {
  const schoolId = field(formData, "schoolId");
  const teacherId = field(formData, "teacherId");
  const status = field(formData, "status");

  if (!validId(teacherId)) {
    throw new Error("Invalid teacher record.");
  }

  if (!validStatuses.includes(status)) {
    throw new Error("Choose a valid teacher status.");
  }

  const teacher = validateTeacher(formData);
  const { admin } = await requireSchoolManager(schoolId);

  const { error } = await admin
    .from("teachers")
    .update({
      ...teacher,
      status,
      updated_at: new Date().toISOString(),
    })
    .eq("id", teacherId)
    .eq("school_id", schoolId);

  if (error) {
    if (error.code === "23505") {
      throw new Error("That staff number is already registered.");
    }

    console.error(error.message);
    throw new Error("Unable to update teacher.");
  }

  revalidatePath(`/school-dashboard/teachers/${schoolId}`);
}

export async function archiveTeacher(formData: FormData) {
  const schoolId = field(formData, "schoolId");
  const teacherId = field(formData, "teacherId");

  if (!validId(teacherId)) {
    throw new Error("Invalid teacher record.");
  }

  const { admin } = await requireSchoolManager(schoolId);

  const { data, error } = await admin
    .from("teachers")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", teacherId)
    .eq("school_id", schoolId)
    .is("archived_at", null)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    throw new Error("Unable to archive this teacher.");
  }

  revalidatePath(`/school-dashboard/teachers/${schoolId}`);
}

export async function restoreTeacher(formData: FormData) {
  const schoolId = field(formData, "schoolId");
  const teacherId = field(formData, "teacherId");

  if (!validId(teacherId)) {
    throw new Error("Invalid teacher record.");
  }

  const { admin } = await requireSchoolManager(schoolId);

  const { data, error } = await admin
    .from("teachers")
    .update({
      archived_at: null,
      deleted_at: null,
      deleted_by: null,
    })
    .eq("id", teacherId)
    .eq("school_id", schoolId)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    throw new Error("Unable to restore this teacher.");
  }

  revalidatePath(`/school-dashboard/teachers/${schoolId}`);
}

export async function deleteTeacher(formData: FormData) {
  const schoolId = field(formData, "schoolId");
  const teacherId = field(formData, "teacherId");

  if (!validId(teacherId)) {
    throw new Error("Invalid teacher record.");
  }

  const { admin, user } = await requireSchoolManager(schoolId);

  const { data, error } = await admin
    .from("teachers")
    .update({
      deleted_at: new Date().toISOString(),
      deleted_by: user.id,
      archived_at: null,
    })
    .eq("id", teacherId)
    .eq("school_id", schoolId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    throw new Error("Unable to move this teacher to Trash.");
  }

  revalidatePath(`/school-dashboard/teachers/${schoolId}`);
}
