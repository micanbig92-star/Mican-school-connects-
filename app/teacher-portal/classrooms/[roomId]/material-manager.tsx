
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
    <section className="mt-6 rounded-2xl border border-slate-700 bg-slate-900 p-6">
      <h2 className="text-xl font-bold">Learning Materials Manager</h2>

      <p className="mt-2 text-sm text-slate-400">
        Write lesson notes, attach learning resources, save drafts and publish
        materials for students in this classroom.
      </p>

      <div className="mt-5 space-y-4">
        <div>
          <label className="mb-2 block text-sm font-semibold">
            Material title
          </label>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={180}
            placeholder="Example: Introduction to Algebra"
            className="w-full rounded-lg border border-slate-700 bg-slate-800 p-3 text-white outline-none focus:border-blue-500"
          />
        </div>

        <div>
          <label className="mb-2 block text-sm font-semibold">
            Lesson notes or description
          </label>
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={30000}
            rows={7}
            placeholder="Write your lesson notes here..."
            className="w-full rounded-lg border border-slate-700 bg-slate-800 p-3 text-white outline-none focus:border-blue-500"
          />
          <p className="mt-1 text-right text-xs text-slate-500">
            {body.length}/30,000 characters
          </p>
        </div>

        <div>
          <label className="mb-2 block text-sm font-semibold">
            Attach a file (optional)
          </label>
          <input
            type="file"
            accept=".pdf,.doc,.docx,.txt,.jpg,.jpeg,.png,.webp"
            onChange={(event) => setFile(event.target.files?.[0] || null)}
            className="block w-full text-sm text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-600 file:px-4 file:py-2 file:font-semibold file:text-white"
          />
          <p className="mt-2 text-xs text-slate-500">
            PDF, Word, text documents and images. Maximum 20 MB.
          </p>
          {file && (
            <p className="mt-2 text-sm text-blue-300">
              Selected: {file.name}
            </p>
          )}
          {editingId && (
            <p className="mt-2 text-xs text-slate-400">
              Leave the file field empty to keep the existing attachment.
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={isPending}
            onClick={() => saveMaterial(false)}
            className="rounded-lg bg-slate-700 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            {isPending ? "Please wait..." : "Save Draft"}
          </button>

          <button
            type="button"
            disabled={isPending}
            onClick={() => saveMaterial(true)}
            className="rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            Publish Material
          </button>

          {editingId && (
            <button
              type="button"
              disabled={isPending}
              onClick={resetForm}
              className="rounded-lg border border-slate-600 px-5 py-3 text-sm font-semibold text-slate-300 disabled:opacity-50"
            >
              Cancel Edit
            </button>
          )}
        </div>

        {message && (
          <p className="rounded-lg bg-slate-800 p-3 text-sm text-blue-300">
            {message}
          </p>
        )}
      </div>

      <div className="mt-8 border-t border-slate-700 pt-6">
        <h3 className="text-lg font-bold">
          Your Materials ({materials.length})
        </h3>

        {materials.length === 0 ? (
          <p className="mt-4 rounded-lg bg-slate-800 p-4 text-sm text-slate-400">
            You have not created any learning materials yet.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {materials.map((material) => (
              <article
                key={material.id}
                className="rounded-xl border border-slate-700 bg-slate-800 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h4 className="font-semibold">{material.title}</h4>
                    <p className="mt-1 text-xs text-slate-400">
                      {material.published ? "Published" : "Draft"}
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => startEditing(material)}
                      className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white"
                    >
                      Edit
                    </button>

                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => removeMaterial(material.id)}
                      className="rounded-lg bg-red-700 px-3 py-2 text-xs font-semibold text-white"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {material.body && (
                  <p className="mt-3 whitespace-pre-wrap text-sm text-slate-300">
                    {material.body.length > 250
                      ? material.body.slice(0, 250) + "..."
                      : material.body}
                  </p>
                )}

                {material.attachment_url && (
                  <p className="mt-3 text-xs text-slate-400">
                    Attachment uploaded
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
