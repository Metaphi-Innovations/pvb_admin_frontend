"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  fetchDispatchAttachmentPreview,
  type DispatchAttachmentKind,
} from "./services";

function extensionOf(name: string): string {
  const base = name.toLowerCase();
  const dot = base.lastIndexOf(".");
  return dot >= 0 ? base.slice(dot) : "";
}

type PreviewKind =
  | "image"
  | "pdf"
  | "spreadsheet"
  | "word"
  | "text"
  | "other";

function previewKindFromName(fileName: string, contentType: string): PreviewKind {
  const ext = extensionOf(fileName);
  const mime = contentType.toLowerCase();
  if (
    [".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp"].includes(ext) ||
    mime.startsWith("image/")
  ) {
    return "image";
  }
  if (ext === ".pdf" || mime === "application/pdf") return "pdf";
  if (
    [".xls", ".xlsx", ".csv"].includes(ext) ||
    mime.includes("spreadsheet") ||
    mime.includes("excel") ||
    mime === "text/csv"
  ) {
    return "spreadsheet";
  }
  if (
    [".doc", ".docx"].includes(ext) ||
    mime.includes("wordprocessingml") ||
    mime === "application/msword"
  ) {
    return "word";
  }
  if (
    [".txt", ".json", ".xml", ".log", ".md"].includes(ext) ||
    mime.startsWith("text/") ||
    mime.includes("json") ||
    mime.includes("xml")
  ) {
    return "text";
  }
  return "other";
}

/**
 * Loads POD/LR via authenticated preview API and renders inside the modal
 * with native/document styling (PDF viewer, docx-preview for Word).
 */
export function AttachmentPreviewBody({
  title,
  dispatchId,
  kind,
}: {
  title: string;
  dispatchId: string;
  kind: DispatchAttachmentKind;
}) {
  const wordContainerRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<PreviewKind>("other");
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [wordBuffer, setWordBuffer] = useState<ArrayBuffer | null>(null);

  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;

    setLoading(true);
    setError(null);
    setHtml(null);
    setText(null);
    setObjectUrl(null);
    setWordBuffer(null);
    setMode("other");

    (async () => {
      try {
        const file = await fetchDispatchAttachmentPreview(dispatchId, kind);
        if (cancelled) return;

        const nextMode = previewKindFromName(file.fileName, file.contentType);
        setMode(nextMode);
        const buffer = await file.blob.arrayBuffer();
        if (cancelled) return;

        if (nextMode === "image") {
          createdUrl = URL.createObjectURL(
            new Blob([buffer], {
              type: file.contentType.startsWith("image/")
                ? file.contentType
                : "image/png",
            }),
          );
          setObjectUrl(createdUrl);
          setLoading(false);
          return;
        }

        if (nextMode === "pdf") {
          // Native browser PDF viewer — keeps original page layout/styling.
          createdUrl = URL.createObjectURL(
            new Blob([buffer], { type: "application/pdf" }),
          );
          setObjectUrl(createdUrl);
          setLoading(false);
          return;
        }

        if (nextMode === "spreadsheet") {
          const XLSX = await import("xlsx");
          const workbook = XLSX.read(buffer, { type: "array", cellStyles: true });
          const sheetName = workbook.SheetNames[0];
          if (!sheetName) throw new Error("Spreadsheet has no sheets.");
          setHtml(XLSX.utils.sheet_to_html(workbook.Sheets[sheetName]));
          setLoading(false);
          return;
        }

        if (nextMode === "word") {
          const ext = extensionOf(file.fileName);
          if (ext === ".doc") {
            throw new Error(
              "Legacy .doc preview is not supported in-browser. Use Download, or re-upload as .docx / PDF.",
            );
          }
          setWordBuffer(buffer.slice(0));
          setLoading(false);
          return;
        }

        if (nextMode === "text") {
          setText(new TextDecoder("utf-8").decode(buffer));
          setLoading(false);
          return;
        }

        throw new Error(
          `In-app preview is not available for this file type (${extensionOf(file.fileName) || file.contentType || "unknown"}). Use Download.`,
        );
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to preview attachment.",
          );
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [dispatchId, kind]);

  // Render Word with docx-preview (preserves styles, tables, images, page layout).
  useEffect(() => {
    if (!wordBuffer || mode !== "word") return;
    const el = wordContainerRef.current;
    if (!el) return;

    let cancelled = false;
    el.innerHTML = "";

    (async () => {
      try {
        const { renderAsync } = await import("docx-preview");
        if (cancelled || !wordContainerRef.current) return;
        await renderAsync(wordBuffer, wordContainerRef.current, undefined, {
          className: "docx-preview-body",
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          breakPages: true,
          renderHeaders: true,
          renderFooters: true,
          renderFootnotes: true,
          renderEndnotes: true,
          useBase64URL: true,
        });
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to render Word document.",
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      el.innerHTML = "";
    };
  }, [wordBuffer, mode]);

  if (loading) {
    return (
      <div className="flex h-[280px] items-center justify-center text-sm text-muted-foreground">
        Loading preview…
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-[280px] items-center justify-center px-4 text-center text-sm text-muted-foreground">
        {error}
      </div>
    );
  }

  if (mode === "image" && objectUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={objectUrl}
        alt={title}
        className="mx-auto max-h-[70vh] w-auto max-w-full object-contain"
      />
    );
  }

  if (mode === "pdf" && objectUrl) {
    const pdfSrc = `${objectUrl}#toolbar=1&navpanes=0&scrollbar=1&view=FitH`;
    return (
      <div className="h-[70vh] w-full overflow-hidden rounded-md bg-white">
        <object data={pdfSrc} type="application/pdf" className="h-full w-full">
          <iframe title={title} src={pdfSrc} className="h-full w-full border-0" />
        </object>
      </div>
    );
  }

  if (mode === "word") {
    return (
      <div className="max-h-[70vh] overflow-auto rounded-md bg-[#f3f3f3] p-3">
        <div
          ref={wordContainerRef}
          className="docx-preview-host mx-auto min-h-[240px] bg-white shadow-sm [&_.docx-wrapper]:bg-transparent [&_.docx-wrapper]:p-0 [&_.docx-wrapper]:w-full [&_section.docx]:mb-4 [&_section.docx]:bg-white [&_section.docx]:shadow-sm [&_section.docx]:mx-auto"
        />
      </div>
    );
  }

  if (html) {
    return (
      <div
        className="max-h-[70vh] overflow-auto rounded-md bg-white p-3 text-sm leading-relaxed [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-border [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-border [&_th]:bg-muted/40 [&_th]:px-2 [&_th]:py-1"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }

  if (text != null) {
    return (
      <pre className="max-h-[70vh] overflow-auto whitespace-pre-wrap break-words rounded-md bg-white p-3 text-xs">
        {text}
      </pre>
    );
  }

  return (
    <div className="flex h-[280px] items-center justify-center text-sm text-muted-foreground">
      No preview available.
    </div>
  );
}
