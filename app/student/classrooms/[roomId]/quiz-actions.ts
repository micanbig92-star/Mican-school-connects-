
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

type QuizOption = { id: string; text: string };

type QuizQuestion = {
  id: string;
  question: string;
  options: QuizOption[];
  correctOptionId: string;
};

type AttemptRecord = {
  id: string;
  answers: Record<string, string> | null;
  score: number | null;
  started_at: string;
  submitted_at: string | null;
  status: string;
};

function validId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function readField(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function validateQuestions(value: unknown): QuizQuestion[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) return null;

  const result: QuizQuestion[] = [];
  const questionIds = new Set<string>();

  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const q = item as Record<string, unknown>;

    if (
      typeof q.id !== "string" || !q.id || q.id.length > 100 ||
      questionIds.has(q.id) ||
      typeof q.question !== "string" || !q.question.trim() ||
      q.question.length > 5000 ||
      !Array.isArray(q.options) || q.options.length < 2 ||
      q.options.length > 6 ||
      typeof q.correctOptionId !== "string"
    ) return null;

    questionIds.add(q.id);

    const options: QuizOption[] = [];
    const optionIds = new Set<string>();

    for (const itemOption of q.options) {
      if (!itemOption || typeof itemOption !== "object") return null;
      const option = itemOption as Record<string, unknown>;

      if (
        typeof option.id !== "string" || !option.id ||
        option.id.length > 100 || optionIds.has(option.id) ||
        typeof option.text !== "string" || !option.text.trim() ||
        option.text.length > 1000
      ) return null;

      optionIds.add(option.id);
      options.push({ id: option.id, text: option.text.trim() });
    }

    if (!optionIds.has(q.correctOptionId)) return null;

    result.push({
      id: q.id,
      question: q.question.trim(),
      options,
      correctOptionId: q.correctOptionId,
    });
  }

  return result;
}

function validateAnswers(
  questions: QuizQuestion[],
  value: unknown
): Record<string, string> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const input = value as Record<string, unknown>;
  const valid: Record<string, string> = {};

  for (const question of questions) {
    const selected = input[question.id];

    if (selected === undefined || selected === null || selected === "") continue;
    if (typeof selected !== "string") return null;

    if (!question.options.some(option => option.id === selected)) return null;
    valid[question.id] = selected;
  }

  return valid;
}

async function getAuthorisedStudent(roomId: string) {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) return { error: "Please sign in again." as const };

  const admin = createAdminClient();

  const { data: student, error: studentError } = await admin
    .from("students")
    .select("id, school_id, status, must_change_password")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (
    studentError || !student || student.status !== "active" ||
    student.must_change_password
  ) {
    return { error: "Your student account is not authorised." as const };
  }

  const { data: school } = await admin
    .from("schools")
    .select("id")
    .eq("id", student.school_id)
    .eq("status", "approved")
    .maybeSingle();

  if (!school) return { error: "Your school is not approved." as const };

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

  return { admin, student };
}

function getDeadline(
  startedAt: string,
  durationMinutes: number,
  closesAt: string | null
) {
  const durationDeadline =
    new Date(startedAt).getTime() + durationMinutes * 60_000;

  const closingDeadline = closesAt
    ? new Date(closesAt).getTime()
    : Infinity;

  return Math.min(durationDeadline, closingDeadline);
}

function availabilityError(quiz: {
  status: string;
  opens_at: string | null;
  closes_at: string | null;
}) {
  const now = Date.now();

  if (quiz.status !== "published") {
    return "This quiz is not currently available.";
  }

  if (quiz.opens_at && now < new Date(quiz.opens_at).getTime()) {
    return "This quiz has not opened yet.";
  }

  if (quiz.closes_at && now >= new Date(quiz.closes_at).getTime()) {
    return "The quiz closing time has passed.";
  }

  return null;
}

function getPublicQuestions(questions: QuizQuestion[]) {
  return questions.map(({ id, question, options }) => ({
    id,
    question,
    options,
  }));
}

async function loadQuiz(
  admin: ReturnType<typeof createAdminClient>,
  schoolId: string,
  roomId: string,
  quizId: string
) {
  return admin
    .from("classroom_quizzes")
    .select(
      "id, school_id, room_id, title, instructions, questions, duration_minutes, max_score, opens_at, closes_at, status"
    )
    .eq("id", quizId)
    .eq("school_id", schoolId)
    .eq("room_id", roomId)
    .maybeSingle();
}

export async function startClassroomQuiz(formData: FormData) {
  const roomId = readField(formData, "roomId");
  const quizId = readField(formData, "quizId");

  if (!validId(roomId) || !validId(quizId)) {
    return { success: false, message: "Invalid classroom or quiz." };
  }

  const auth = await getAuthorisedStudent(roomId);
  if ("error" in auth) {
    return { success: false, message: auth.error };
  }

  const { data: quiz, error } = await loadQuiz(
    auth.admin,
    auth.student.school_id,
    roomId,
    quizId
  );

  if (error || !quiz) {
    return { success: false, message: "Quiz not found." };
  }

  const unavailable = availabilityError(quiz);
  if (unavailable) {
    return { success: false, message: unavailable };
  }

  const questions = validateQuestions(quiz.questions);

  if (!questions) {
    return {
      success: false,
      message: "This quiz has invalid questions. Contact your teacher.",
    };
  }

  const { data: existing, error: attemptError } = await auth.admin
    .from("classroom_quiz_attempts")
    .select("id, answers, score, started_at, submitted_at, status")
    .eq("quiz_id", quiz.id)
    .eq("school_id", auth.student.school_id)
    .eq("student_id", auth.student.id)
    .maybeSingle();

  if (attemptError) {
    return {
      success: false,
      message: "Could not check your previous attempt.",
    };
  }

  if (existing && existing.status !== "in_progress") {
    return {
      success: false,
      message: "You have already submitted this quiz.",
      alreadySubmitted: true,
      score: existing.score,
      submittedAt: existing.submitted_at,
    };
  }

  let attempt: AttemptRecord | null = existing as AttemptRecord | null;

  if (!attempt) {
    const { data: created, error: createError } = await auth.admin
      .from("classroom_quiz_attempts")
      .insert({
        school_id: auth.student.school_id,
        quiz_id: quiz.id,
        student_id: auth.student.id,
        answers: {},
        status: "in_progress",
      })
      .select("id, answers, score, started_at, submitted_at, status")
      .single();

    if (createError || !created) {
      const { data: retry } = await auth.admin
        .from("classroom_quiz_attempts")
        .select("id, answers, score, started_at, submitted_at, status")
        .eq("quiz_id", quiz.id)
        .eq("school_id", auth.student.school_id)
        .eq("student_id", auth.student.id)
        .maybeSingle();

      if (!retry || retry.status !== "in_progress") {
        return {
          success: false,
          message: "Could not start this quiz. Please try again.",
        };
      }

      attempt = retry as AttemptRecord;
    } else {
      attempt = created as AttemptRecord;
    }
  }

  if (!attempt) {
    return {
      success: false,
      message: "Could not create your quiz attempt.",
    };
  }

  const deadline = getDeadline(
    attempt.started_at,
    quiz.duration_minutes,
    quiz.closes_at
  );

  if (!Number.isFinite(deadline)) {
    return { success: false, message: "The quiz deadline is invalid." };
  }

  if (Date.now() >= deadline) {
    const finalised = await finaliseAttempt(
      auth.admin,
      quiz,
      attempt,
      questions,
      attempt.answers || {}
    );

    if (!finalised.success) return finalised;

    return {
      success: false,
      message:
        "Your quiz time has already expired. Your saved answers have been marked.",
      expired: true,
      alreadySubmitted: true,
      score: finalised.score,
    };
  }

  return {
    success: true,
    message: "Quiz ready.",
    quiz: {
      id: quiz.id,
      title: quiz.title,
      instructions: quiz.instructions,
      durationMinutes: quiz.duration_minutes,
      maxScore: Number(quiz.max_score),
      questions: getPublicQuestions(questions),
    },
    attempt: {
      id: attempt.id,
      answers: attempt.answers || {},
      startedAt: attempt.started_at,
      deadline: new Date(deadline).toISOString(),
    },
  };
}

export async function saveClassroomQuizAnswers(formData: FormData) {
  const roomId = readField(formData, "roomId");
  const quizId = readField(formData, "quizId");
  const answersText = readField(formData, "answers");

  if (
    !validId(roomId) ||
    !validId(quizId) ||
    !answersText ||
    answersText.length > 100000
  ) {
    return { success: false, message: "Invalid quiz answer request." };
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(answersText);
  } catch {
    return { success: false, message: "The answers could not be read." };
  }

  const auth = await getAuthorisedStudent(roomId);
  if ("error" in auth) {
    return { success: false, message: auth.error };
  }

  const { data: quiz, error } = await loadQuiz(
    auth.admin,
    auth.student.school_id,
    roomId,
    quizId
  );

  if (error || !quiz || quiz.status !== "published") {
    return { success: false, message: "This quiz is not available." };
  }

  const questions = validateQuestions(quiz.questions);
  if (!questions) {
    return { success: false, message: "This quiz has invalid questions." };
  }

  const answers = validateAnswers(questions, parsed);
  if (!answers) {
    return { success: false, message: "One or more answers are invalid." };
  }

  const { data: attempt, error: attemptError } = await auth.admin
    .from("classroom_quiz_attempts")
    .select("id, started_at, status, submitted_at")
    .eq("quiz_id", quiz.id)
    .eq("school_id", auth.student.school_id)
    .eq("student_id", auth.student.id)
    .maybeSingle();

  if (
    attemptError ||
    !attempt ||
    attempt.status !== "in_progress" ||
    attempt.submitted_at
  ) {
    return {
      success: false,
      message: "This quiz attempt is no longer active.",
    };
  }

  const deadline = getDeadline(
    attempt.started_at,
    quiz.duration_minutes,
    quiz.closes_at
  );

  if (!Number.isFinite(deadline) || Date.now() >= deadline) {
    return {
      success: false,
      message: "The quiz time has expired.",
      expired: true,
    };
  }

  const { data: updated, error: updateError } = await auth.admin
    .from("classroom_quiz_attempts")
    .update({ answers })
    .eq("id", attempt.id)
    .eq("school_id", auth.student.school_id)
    .eq("student_id", auth.student.id)
    .eq("status", "in_progress")
    .is("submitted_at", null)
    .select("id")
    .maybeSingle();

  if (updateError || !updated) {
    return {
      success: false,
      message: "Your answers could not be saved. Please try again.",
    };
  }

  return { success: true, message: "Answers saved." };
}

async function finaliseAttempt(
  admin: ReturnType<typeof createAdminClient>,
  quiz: {
    id: string;
    school_id: string;
    max_score: number;
  },
  attempt: {
    id: string;
    status: string;
    submitted_at: string | null;
  },
  questions: QuizQuestion[],
  rawAnswers: unknown
) {
  if (attempt.status !== "in_progress" || attempt.submitted_at) {
    return {
      success: false as const,
      message: "This quiz attempt has already been submitted.",
    };
  }

  const answers = validateAnswers(questions, rawAnswers) || {};

  const correctCount = questions.filter(
    question => answers[question.id] === question.correctOptionId
  ).length;

  const maxScore = Number(quiz.max_score);

  if (!Number.isFinite(maxScore) || maxScore < 0) {
    return {
      success: false as const,
      message: "The quiz score is invalid.",
    };
  }

  const score =
    Math.round((correctCount / questions.length) * maxScore * 100) / 100;

  const { data: updated, error } = await admin
    .from("classroom_quiz_attempts")
    .update({
      answers,
      score,
      submitted_at: new Date().toISOString(),
      status: "marked",
    })
    .eq("id", attempt.id)
    .eq("school_id", quiz.school_id)
    .eq("status", "in_progress")
    .is("submitted_at", null)
    .select("id")
    .maybeSingle();

  if (error || !updated) {
    return {
      success: false as const,
      message: "The quiz could not be finalised. Please try again.",
    };
  }

  return {
    success: true as const,
    score,
    maxScore,
    correctCount,
    totalQuestions: questions.length,
  };
}

export async function submitClassroomQuiz(formData: FormData) {
  const roomId = readField(formData, "roomId");
  const quizId = readField(formData, "quizId");
  const answersText = readField(formData, "answers");

  if (
    !validId(roomId) ||
    !validId(quizId) ||
    !answersText ||
    answersText.length > 100000
  ) {
    return { success: false, message: "Invalid quiz submission." };
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(answersText);
  } catch {
    return { success: false, message: "The answers could not be read." };
  }

  const auth = await getAuthorisedStudent(roomId);
  if ("error" in auth) {
    return { success: false, message: auth.error };
  }

  const { data: quiz, error } = await loadQuiz(
    auth.admin,
    auth.student.school_id,
    roomId,
    quizId
  );

  if (error || !quiz) {
    return { success: false, message: "Quiz not found." };
  }

  if (quiz.status !== "published") {
    return {
      success: false,
      message: "This quiz is no longer available.",
    };
  }

  const questions = validateQuestions(quiz.questions);

  if (!questions) {
    return {
      success: false,
      message: "This quiz has invalid questions.",
    };
  }

  const { data: attempt, error: attemptError } = await auth.admin
    .from("classroom_quiz_attempts")
    .select("id, answers, started_at, submitted_at, status")
    .eq("quiz_id", quiz.id)
    .eq("school_id", auth.student.school_id)
    .eq("student_id", auth.student.id)
    .maybeSingle();

  if (attemptError || !attempt) {
    return {
      success: false,
      message: "Start the quiz before submitting.",
    };
  }

  if (attempt.status !== "in_progress" || attempt.submitted_at) {
    return {
      success: false,
      message: "This quiz attempt has already been submitted.",
    };
  }

  const deadline = getDeadline(
    attempt.started_at,
    quiz.duration_minutes,
    quiz.closes_at
  );

  if (!Number.isFinite(deadline)) {
    return { success: false, message: "The quiz deadline is invalid." };
  }

  const expired = Date.now() >= deadline;

  // After expiry, only answers already saved on the server are accepted.
  const answers = expired
    ? validateAnswers(questions, attempt.answers || {}) || {}
    : validateAnswers(questions, parsed);

  if (!answers) {
    return {
      success: false,
      message: "One or more answers are invalid.",
    };
  }

  const finalised = await finaliseAttempt(
    auth.admin,
    quiz,
    attempt,
    questions,
    answers
  );

  if (!finalised.success) return finalised;

  revalidatePath(`/student/classrooms/${roomId}`);
  revalidatePath(`/teacher-portal/classrooms/${roomId}`);

  return {
    success: true as const,
    message: expired
      ? "Time expired. Your saved answers were submitted and marked."
      : "Your quiz was submitted and marked successfully.",
    score: finalised.score,
    maxScore: finalised.maxScore,
    correctCount: finalised.correctCount,
    totalQuestions: finalised.totalQuestions,
    expired,
  };
}
