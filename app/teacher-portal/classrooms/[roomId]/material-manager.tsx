
"use client";

import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  createMaterialUploadUrl,
  saveClassroomMaterial,
  deleteClassroomMaterial,
} from "./material-actions";

type Material = {
  id: string;
  title: string;
  body: string | null;
  attachment_url: string | null;
  published: boolean;
  created_at: string;
};

type Props = {
  roomId: string;
  materials: Material[];
};

const MAX_FILE_SIZE = 20 * 1024 * 1024;

export default function MaterialManager({ roomId, materials }: Props) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [editingId, setEditingId] = useState("");
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  function startEditing(material: Material) {
    setEditingId(material.id);
    setTitle(material.title);
    setBody(material.body || "");
    setFile(null);
    setMessage("");
  }

  function resetForm() {
    setEditingId("");
    setTitle("");
    setBody("");
    setFile(null);
  }

  async function saveMaterial(publish: boolean) {
    setMessage("");

    if (!title.trim()) {
      setMessage("Please enter a material title.");
      return;
    }

    if (title.trim().length > 180 || body.length > 30000) {
      setMessage("Please check the title and notes length.");
      return;
    }

    startTransition(async () => {
      try {
        let attachmentPath = "";

        if (file) {
          if (file.size < 1 || file.size > MAX_FILE_SIZE) {
            setMessage("Choose a file no larger than 20 MB.");
            return;
          }

          const uploadForm = new FormData();
          uploadForm.set("roomId", roomId);
          uploadForm.set("fileName", file.name);
          uploadForm.set("contentType", file.type);
          uploadForm.set("fileSize", String(file.size));

          const upload = await createMaterialUploadUrl(uploadForm);

          if (!upload.success || !upload.path || !upload.token) {
            setMessage(upload.message || "Could not prepare file upload.");
            return;
          }

          const supabase = createClient();

          const { error: uploadError } = await supabase.storage
            .from("teacher-learning-materials")
            .uploadToSignedUrl(upload.path, upload.token, file, {
              contentType: file.type,
            });

          if (uploadError) {
            setMessage("File upload failed: " + uploadError.message);
            return;
          }

          attachmentPath = upload.path;
        }

        const formData = new FormData();
        formData.set("roomId", roomId);
        formData.set("materialId", editingId);
        formData.set("title", title.trim());
        formData.set("body", body);
        formData.set("attachmentPath", attachmentPath);
        formData.set("published", String(publish));

        const result = await saveClassroomMaterial(formData);

        setMessage(result.message || "Request completed.");

        if (result.success) {
          resetForm();
          window.location.reload();
        }
      } catch {
        setMessage("Something went wrong. Please try again.");
      }
    });
  }

  function removeMaterial(materialId: string) {
    if (!window.confirm("Delete this learning material permanently?")) {
      return;
    }

    startTransition(async () => {
      try {
        const formData = new FormData();
        formData.set("roomId", roomId);
        formData.set("materialId", materialId);

        const result = await deleteClassroomMaterial(formData);
        setMessage(result.message || "Request completed.");

        if (result.success) {
          window.location.reload();
        }
      } catch {
        setMessage("Could not delete this material.");
      }
    });
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 bg-gradient-to-r from-[#10213f] to-[#193b68] px-5 py-6 text-white sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-300">
              Teaching resources
            </p>
            <h2 className="mt-2 text-xl font-bold sm:text-2xl">
              Learning Materials
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">
              Prepare lesson notes, upload learning resources and share
              published materials with your students.
            </p>
          </div>

          <div className="rounded-xl border border-white/15 bg-white/10 px-4 py-3">
            <p className="text-xs text-slate-300">Total materials</p>
            <p className="mt-1 text-2xl font-extrabold">{materials.length}</p>
          </div>
        </div>
      </div>

      <div className="p-5 sm:p-7">
        <div className="mb-5">
          <h3 className="text-lg font-bold text-[#10213f]">
            {editingId ? "Edit learning material" : "Create new material"}
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Complete the details below to prepare your classroom resource.
          </p>
        </div>

        <div className="space-y-5">
          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">
              Material title
            </label>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={180}
              placeholder="Example: Introduction to Algebra"
              className="w-full rounded-xl border border-slate-300 bg-white p-3.5 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <label className="text-sm font-semibold text-slate-700">
                Lesson notes or description
              </label>
              <span className="text-xs text-slate-400">
                {body.length.toLocaleString()}/30,000
              </span>
            </div>

            <textarea
              value={body}
              onChange={(event) => setBody(event.target.value)}
              maxLength={30000}
              rows={8}
              placeholder="Write your lesson notes here..."
              className="w-full resize-y rounded-xl border border-slate-300 bg-white p-3.5 text-sm leading-7 text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 sm:p-5">
            <label className="mb-2 block text-sm font-semibold text-slate-700">
              Attach a learning resource
            </label>

            <input
              type="file"
              accept=".pdf,.doc,.docx,.txt,.jpg,.jpeg,.png,.webp"
              onChange={(event) => setFile(event.target.files?.[0] || null)}
              className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-[#10213f] file:px-4 file:py-2.5 file:font-semibold file:text-white"
            />

            <p className="mt-3 text-xs leading-5 text-slate-500">
              PDF, Word documents, text files and images. Maximum file size:
              20 MB.
            </p>

            {file && (
              <p className="mt-3 break-all rounded-lg bg-blue-50 p-3 text-sm font-medium text-blue-800">
                Selected file: {file.name}
              </p>
            )}

            {editingId && (
              <p className="mt-2 text-xs text-slate-500">
                Leave the file field empty to keep the existing attachment.
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-3 border-t border-slate-100 pt-5">
            <button
              type="button"
              disabled={isPending}
              onClick={() => saveMaterial(false)}
              className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              {isPending ? "Please wait..." : "Save as draft"}
            </button>

            <button
              type="button"
              disabled={isPending}
              onClick={() => saveMaterial(true)}
              className="rounded-xl bg-[#10213f] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-blue-900 disabled:opacity-50"
            >
              Publish material
            </button>

            {editingId && (
              <button
                type="button"
                disabled={isPending}
                onClick={resetForm}
                className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel editing
              </button>
            )}
          </div>

          {message && (
            <p
              role="status"
              className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900"
            >
              {message}
            </p>
          )}
        </div>
      </div>

      <div className="border-t border-slate-200 bg-slate-50/70 p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-[#10213f]">
              Your materials
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Manage your saved lesson resources.
            </p>
          </div>

          <span className="rounded-full bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800">
            {materials.length} total
          </span>
        </div>

        {materials.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-white px-5 py-10 text-center">
            <p className="font-semibold text-[#10213f]">
              No learning materials yet
            </p>
            <p className="mt-2 text-sm text-slate-500">
              Your saved drafts and published resources will appear here.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid gap-4">
            {materials.map((material) => (
              <article
                key={material.id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h4 className="break-words font-bold text-[#10213f]">
                      {material.title}
                    </h4>

                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold ${
                          material.published
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-amber-50 text-amber-800"
                        }`}
                      >
                        {material.published ? "Published" : "Draft"}
                      </span>

                      {material.attachment_url && (
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                          Attachment included
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => startEditing(material)}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-[#10213f] hover:bg-slate-50 disabled:opacity-50"
                    >
                      Edit
                    </button>

                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => removeMaterial(material.id)}
                      className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {material.body && (
                  <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-slate-600">
                    {material.body.length > 250
                      ? material.body.slice(0, 250) + "..."
                      : material.body}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
