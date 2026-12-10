
"use client";

import { useState, useTransition } from "react";
import {
  saveClassroomQuiz,
  changeClassroomQuizStatus,
  deleteClassroomQuiz,
} from "./quiz-actions";

type QuizOption = {
  id: string;
  text: string;
};

type QuizQuestion = {
  id: string;
  question: string;
  options: QuizOption[];
  correctOptionId: string;
};

type Quiz = {
  id: string;
  title: string;
  instructions: string | null;
  questions: QuizQuestion[];
  duration_minutes: number;
  max_score: number;
  opens_at: string | null;
  closes_at: string | null;
  status: string;
  created_at?: string;
};

type Props = {
  roomId: string;
  quizzes: Quiz[];
};

function makeId() {
  return crypto.randomUUID();
}

function newQuestion(): QuizQuestion {
  const first = makeId();
  const second = makeId();

  return {
    id: makeId(),
    question: "",
    options: [
      { id: first, text: "" },
      { id: second, text: "" },
    ],
    correctOptionId: first,
  };
}

function toLocalDateTime(value: string | null) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  const pad = (number: number) => String(number).padStart(2, "0");

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function QuizManager({ roomId, quizzes }: Props) {
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [editingId, setEditingId] = useState("");

  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [duration, setDuration] = useState("30");
  const [maxScore, setMaxScore] = useState("100");
  const [opensAt, setOpensAt] = useState("");
  const [closesAt, setClosesAt] = useState("");
  const [status, setStatus] = useState("draft");
  const [questions, setQuestions] = useState<QuizQuestion[]>([
    newQuestion(),
  ]);

  function resetForm() {
    setEditingId("");
    setTitle("");
    setInstructions("");
    setDuration("30");
    setMaxScore("100");
    setOpensAt("");
    setClosesAt("");
    setStatus("draft");
    setQuestions([newQuestion()]);
    setMessage("");
  }

  function editQuiz(quiz: Quiz) {
    setEditingId(quiz.id);
    setTitle(quiz.title);
    setInstructions(quiz.instructions || "");
    setDuration(String(quiz.duration_minutes));
    setMaxScore(String(quiz.max_score));
    setOpensAt(toLocalDateTime(quiz.opens_at));
    setClosesAt(toLocalDateTime(quiz.closes_at));
    setStatus(quiz.status);
    setQuestions(
      Array.isArray(quiz.questions) && quiz.questions.length
        ? quiz.questions.map((question) => ({
            ...question,
            options: question.options.map((option) => ({ ...option })),
          }))
        : [newQuestion()]
    );
    setMessage("");

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function updateQuestion(
    questionId: string,
    changes: Partial<QuizQuestion>
  ) {
    setQuestions((current) =>
      current.map((question) =>
        question.id === questionId
          ? { ...question, ...changes }
          : question
      )
    );
  }

  function updateOption(
    questionId: string,
    optionId: string,
    text: string
  ) {
    setQuestions((current) =>
      current.map((question) =>
        question.id === questionId
          ? {
              ...question,
              options: question.options.map((option) =>
                option.id === optionId ? { ...option, text } : option
              ),
            }
          : question
      )
    );
  }

  function addOption(questionId: string) {
    setQuestions((current) =>
      current.map((question) => {
        if (
          question.id !== questionId ||
          question.options.length >= 6
        ) {
          return question;
        }

        return {
          ...question,
          options: [
            ...question.options,
            { id: makeId(), text: "" },
          ],
        };
      })
    );
  }

  function removeOption(questionId: string, optionId: string) {
    setQuestions((current) =>
      current.map((question) => {
        if (
          question.id !== questionId ||
          question.options.length <= 2
        ) {
          return question;
        }

        const options = question.options.filter(
          (option) => option.id !== optionId
        );

        const correctOptionId =
          question.correctOptionId === optionId
            ? options[0].id
            : question.correctOptionId;

        return {
          ...question,
          options,
          correctOptionId,
        };
      })
    );
  }

  function addQuestion() {
    if (questions.length >= 100) {
      setMessage("A quiz can contain up to 100 questions.");
      return;
    }

    setQuestions((current) => [...current, newQuestion()]);
    setMessage("");
  }

  function removeQuestion(questionId: string) {
    if (questions.length <= 1) {
      setMessage("A quiz must contain at least one question.");
      return;
    }

    setQuestions((current) =>
      current.filter((question) => question.id !== questionId)
    );
  }

  function validateForm() {
    if (title.trim().length < 2) {
      return "Enter a quiz title.";
    }

    if (Number(duration) < 1 || Number(duration) > 360) {
      return "Duration must be between 1 and 360 minutes.";
    }

    if (!Number.isFinite(Number(maxScore)) || Number(maxScore) <= 0) {
      return "Enter a valid maximum score.";
    }

    if (!questions.length) {
      return "Add at least one question.";
    }

    for (let index = 0; index < questions.length; index++) {
      const question = questions[index];

      if (!question.question.trim()) {
        return `Enter the text for question ${index + 1}.`;
      }

      if (question.options.length < 2 || question.options.length > 6) {
        return `Question ${index + 1} must have 2–6 options.`;
      }

      if (question.options.some((option) => !option.text.trim())) {
        return `Complete all options in question ${index + 1}.`;
      }

      if (
        !question.options.some(
          (option) => option.id === question.correctOptionId
        )
      ) {
        return `Select the correct answer for question ${index + 1}.`;
      }
    }

    if (
      opensAt &&
      closesAt &&
      new Date(closesAt).getTime() <= new Date(opensAt).getTime()
    ) {
      return "The closing time must be after the opening time.";
    }

    return "";
  }

  function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");

    const validation = validateForm();

    if (validation) {
      setMessage(validation);
      return;
    }

    startTransition(async () => {
      try {
        const formData = new FormData();

        formData.set("roomId", roomId);
        formData.set("quizId", editingId);
        formData.set("title", title.trim());
        formData.set("instructions", instructions);
        formData.set("durationMinutes", duration);
        formData.set("maxScore", maxScore);
        formData.set("opensAt", opensAt);
        formData.set("closesAt", closesAt);
        formData.set("status", status);
        formData.set("questions", JSON.stringify(questions));

        const result = await saveClassroomQuiz(formData);

        setMessage(result.message || "Action completed.");

        if (result.success) {
          resetForm();
          window.location.reload();
        }
      } catch (error) {
        setMessage(
          error instanceof Error
            ? error.message
            : "Could not save the quiz. Please try again."
        );
      }
    });
  }

  function changeStatus(quizId: string, nextStatus: string) {
    const confirmed = window.confirm(
      nextStatus === "closed"
        ? "Close this quiz? Students will no longer be able to start it."
        : "Publish this quiz for students?"
    );

    if (!confirmed) return;

    setMessage("");

    startTransition(async () => {
      try {
        const formData = new FormData();
        formData.set("roomId", roomId);
        formData.set("quizId", quizId);
        formData.set("status", nextStatus);

        const result = await changeClassroomQuizStatus(formData);

        setMessage(result.message || "Action completed.");

        if (result.success) {
          window.location.reload();
        }
      } catch {
        setMessage("Could not change quiz status.");
      }
    });
  }

  function deleteQuiz(quizId: string) {
    const confirmed = window.confirm(
      "Delete this quiz? Quizzes with student attempts cannot be deleted."
    );

    if (!confirmed) return;

    setMessage("");

    startTransition(async () => {
      try {
        const formData = new FormData();
        formData.set("roomId", roomId);
        formData.set("quizId", quizId);

        const result = await deleteClassroomQuiz(formData);

        setMessage(result.message || "Action completed.");

        if (result.success) {
          window.location.reload();
        }
      } catch {
        setMessage("Could not delete this quiz.");
      }
    });
  }

  return (
    <section className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-sm sm:p-6">
      <div>
        <p className="text-xs font-bold tracking-widest text-blue-700">
          ASSESSMENT TOOLS
        </p>

        <h2 className="mt-2 text-2xl font-bold">
          Quiz Manager
        </h2>

        <p className="mt-2 text-sm leading-6 text-slate-600">
          Create objective quizzes, choose correct answers, set
          examination times and publish assessments to your classroom.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-5">
        <div className="rounded-xl border border-slate-200 p-4 sm:p-5">
          <h3 className="font-bold">Quiz details</h3>

          <div className="mt-4 space-y-4">
            <div>
              <label className="mb-1 block text-sm font-semibold">
                Quiz title
              </label>

              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={180}
                required
                className="w-full rounded-lg border border-slate-300 p-3 outline-none focus:border-blue-600"
                placeholder="e.g. Mathematics — Algebra Test"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-semibold">
                Instructions for students
              </label>

              <textarea
                value={instructions}
                onChange={(event) =>
                  setInstructions(event.target.value)
                }
                rows={3}
                maxLength={10000}
                className="w-full rounded-lg border border-slate-300 p-3 outline-none focus:border-blue-600"
                placeholder="Explain the rules and instructions..."
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-semibold">
                  Duration (minutes)
                </label>

                <input
                  type="number"
                  min="1"
                  max="360"
                  value={duration}
                  onChange={(event) =>
                    setDuration(event.target.value)
                  }
                  className="w-full rounded-lg border border-slate-300 p-3"
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-semibold">
                  Maximum score
                </label>

                <input
                  type="number"
                  min="1"
                  max="100000"
                  step="any"
                  value={maxScore}
                  onChange={(event) =>
                    setMaxScore(event.target.value)
                  }
                  className="w-full rounded-lg border border-slate-300 p-3"
                  required
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-semibold">
                  Opening time (optional)
                </label>

                <input
                  type="datetime-local"
                  value={opensAt}
                  onChange={(event) =>
                    setOpensAt(event.target.value)
                  }
                  className="w-full rounded-lg border border-slate-300 p-3"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-semibold">
                  Closing time (optional)
                </label>

                <input
                  type="datetime-local"
                  value={closesAt}
                  onChange={(event) =>
                    setClosesAt(event.target.value)
                  }
                  className="w-full rounded-lg border border-slate-300 p-3"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm font-semibold">
                Save or publish
              </label>

              <select
                value={status}
                onChange={(event) => setStatus(event.target.value)}
                className="w-full rounded-lg border border-slate-300 p-3"
              >
                <option value="draft">Save as draft</option>
                <option value="published">Publish for students</option>
              </select>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold">Questions</h3>
              <p className="text-sm text-slate-500">
                Add 1–100 questions. Each question supports 2–6 options.
              </p>
            </div>

            <span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-800">
              {questions.length} questions
            </span>
          </div>

          {questions.map((question, index) => (
            <article
              key={question.id}
              className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5"
            >
              <div className="flex items-center justify-between gap-3">
                <h4 className="font-bold">
                  Question {index + 1}
                </h4>

                <button
                  type="button"
                  onClick={() => removeQuestion(question.id)}
                  disabled={isPending || questions.length <= 1}
                  className="text-sm font-semibold text-red-700 disabled:opacity-40"
                >
                  Remove
                </button>
              </div>

              <textarea
                value={question.question}
                onChange={(event) =>
                  updateQuestion(question.id, {
                    question: event.target.value,
                  })
                }
                maxLength={5000}
                rows={3}
                placeholder="Write your question here..."
                className="w-full rounded-lg border border-slate-300 bg-white p-3"
              />

              <div className="space-y-3">
                <p className="text-sm font-semibold">
                  Answer options
                </p>

                {question.options.map((option, optionIndex) => (
                  <div
                    key={option.id}
                    className="flex items-center gap-2"
                  >
                    <span className="w-7 shrink-0 text-sm font-bold text-slate-500">
                      {String.fromCharCode(65 + optionIndex)}.
                    </span>

                    <input
                      value={option.text}
                      onChange={(event) =>
                        updateOption(
                          question.id,
                          option.id,
                          event.target.value
                        )
                      }
                      maxLength={1000}
                      placeholder={`Option ${optionIndex + 1}`}
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white p-3"
                    />

                    <button
                      type="button"
                      onClick={() =>
                        removeOption(question.id, option.id)
                      }
                      disabled={
                        isPending || question.options.length <= 2
                      }
                      aria-label={`Remove option ${optionIndex + 1}`}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-slate-600 disabled:opacity-40"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => addOption(question.id)}
                disabled={isPending || question.options.length >= 6}
                className="rounded-lg border border-blue-200 px-4 py-2 text-sm font-semibold text-blue-800 disabled:opacity-40"
              >
                + Add option
              </button>

              <div className="border-t border-slate-200 pt-4">
                <label className="mb-2 block text-sm font-semibold text-emerald-800">
                  Select the correct answer
                </label>

                <select
                  value={question.correctOptionId}
                  onChange={(event) =>
                    updateQuestion(question.id, {
                      correctOptionId: event.target.value,
                    })
                  }
                  className="w-full rounded-lg border border-emerald-300 bg-white p-3"
                >
                  {question.options.map((option, optionIndex) => (
                    <option key={option.id} value={option.id}>
                      {String.fromCharCode(65 + optionIndex)} —{" "}
                      {option.text.trim() || "Empty option"}
                    </option>
                  ))}
                </select>
              </div>
            </article>
          ))}

          <button
            type="button"
            onClick={addQuestion}
            disabled={isPending || questions.length >= 100}
            className="w-full rounded-xl border-2 border-dashed border-blue-300 p-4 font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-40"
          >
            + Add another question
          </button>
        </div>

        {message && (
          <p
            role="status"
            className="rounded-lg bg-slate-100 p-3 text-sm text-slate-800"
          >
            {message}
          </p>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={isPending}
            className="rounded-lg bg-blue-800 px-6 py-3 font-bold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {isPending
              ? "Saving..."
              : editingId
              ? "Update Quiz"
              : status === "published"
              ? "Publish Quiz"
              : "Save Quiz Draft"}
          </button>

          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              disabled={isPending}
              className="rounded-lg border border-slate-300 px-5 py-3 font-semibold"
            >
              Cancel Editing
            </button>
          )}
        </div>
      </form>

      <div className="border-t border-slate-200 pt-6">
        <h3 className="text-lg font-bold">
          Existing quizzes ({quizzes.length})
        </h3>

        {quizzes.length === 0 ? (
          <p className="mt-3 rounded-lg bg-slate-50 p-4 text-sm text-slate-500">
            No quizzes have been created for this classroom yet.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {quizzes.map((quiz) => (
              <article
                key={quiz.id}
                className="rounded-xl border border-slate-200 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h4 className="font-bold">{quiz.title}</h4>

                    <p className="mt-1 text-sm text-slate-600">
                      {quiz.questions?.length || 0} questions ·{" "}
                      {quiz.duration_minutes} minutes · Maximum score:{" "}
                      {quiz.max_score}
                    </p>

                    <p className="mt-2 text-sm">
                      Status:{" "}
                      <span className="font-semibold capitalize">
                        {quiz.status}
                      </span>
                    </p>

                    {quiz.opens_at && (
                      <p className="mt-1 text-xs text-slate-500">
                        Opens:{" "}
                        {new Date(quiz.opens_at).toLocaleString("en-NG", {
                          timeZone: "Africa/Lagos",
                        })}
                      </p>
                    )}

                    {quiz.closes_at && (
                      <p className="text-xs text-slate-500">
                        Closes:{" "}
                        {new Date(quiz.closes_at).toLocaleString("en-NG", {
                          timeZone: "Africa/Lagos",
                        })}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {quiz.status !== "closed" && (
                      <button
                        type="button"
                        onClick={() => editQuiz(quiz)}
                        disabled={isPending}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold"
                      >
                        Edit
                      </button>
                    )}

                    {quiz.status === "draft" && (
                      <button
                        type="button"
                        onClick={() =>
                          changeStatus(quiz.id, "published")
                        }
                        disabled={isPending}
                        className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white"
                      >
                        Publish
                      </button>
                    )}

                    {quiz.status === "published" && (
                      <button
                        type="button"
                        onClick={() => changeStatus(quiz.id, "closed")}
                        disabled={isPending}
                        className="rounded-lg bg-amber-600 px-3 py-2 text-sm font-semibold text-white"
                      >
                        Close quiz
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => deleteQuiz(quiz.id)}
                      disabled={isPending}
                      className="rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-700"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
