/// <reference path="../types/mammoth-browser.d.ts" />

import { openai } from "@ai-sdk/openai";
import { Id } from "../_generated/dataModel";
import { StorageActionWriter } from "convex/server";
import { assert } from "convex-helpers";
import { generateText } from "ai";

const AI_MODELS = {
  image: openai.chat("gpt-4.1-mini"),
  pdf: openai.chat("gpt-4.1"),
  html: openai.chat("gpt-4.1"),
};

const SUPPORTED_IMAGES_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;

const DOCX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const SYSTEM_PROPM = {
  image:
    "You turn images into text. If it is a photo of a document, transcribe it. If it is not a document, describe it.",
  pdf: "you transform PDF files into text",
  html: "You transform content into markdown",
};

export type ExtractTextContentArgs = {
  storageId: Id<"_storage">;
  filename: string;
  bytes?: ArrayBuffer;
  mimeType: string;
};

export async function extractTextContent(
  ctx: { storage: StorageActionWriter },
  args: ExtractTextContentArgs,
): Promise<string> {
  const { storageId, filename, bytes, mimeType } = args;
  const url = await ctx.storage.getUrl(storageId);
  assert(url, "Failed to get storage URL");

  if (SUPPORTED_IMAGES_TYPES.some((type) => type === mimeType)) {
    return extractImageText(url);
  }

  if (mimeType.toLowerCase().includes("pdf")) {
    return extractPdfText(url, mimeType, filename);
  }

  if (isDocxFile(filename, mimeType)) {
    return extractDocxText(ctx, storageId, bytes, filename);
  }

  if (mimeType.toLowerCase().includes("text")) {
    return extractTextFileContent(ctx, storageId, bytes, mimeType);
  }

  throw new Error(`Unsupported MIME type: ${mimeType}`);

  function isDocxFile(filename: string, mimeType: string): boolean {
    return (
      mimeType.toLowerCase() === DOCX_MIME_TYPE ||
      filename.toLowerCase().endsWith(".docx")
    );
  }

  async function getFileArrayBuffer(
    ctx: { storage: StorageActionWriter },
    storageId: Id<"_storage">,
    bytes: ArrayBuffer | undefined,
  ): Promise<ArrayBuffer> {
    const arrayBuffer =
      bytes || (await (await ctx.storage.get(storageId))?.arrayBuffer());

    if (!arrayBuffer) {
      throw new Error("Failed to get file content");
    }

    return arrayBuffer;
  }

  async function extractDocxText(
    ctx: { storage: StorageActionWriter },
    storageId: Id<"_storage">,
    bytes: ArrayBuffer | undefined,
    filename: string,
  ): Promise<string> {
    const arrayBuffer = await getFileArrayBuffer(ctx, storageId, bytes);
    const mammothModule = await import("mammoth/mammoth.browser.js");
    const mammoth = mammothModule.default ?? mammothModule;
    const result = await mammoth.convertToMarkdown({ arrayBuffer });
    const text = result.value.trim();

    if (!text) {
      throw new Error(`No text content found in DOCX file: ${filename}`);
    }

    return text;
  }

  async function extractTextFileContent(
    ctx: { storage: StorageActionWriter },
    storageId: Id<"_storage">,
    bytes: ArrayBuffer | undefined,
    mimeType: string,
  ): Promise<string> {
    const arrayBuffer = await getFileArrayBuffer(ctx, storageId, bytes);
    const text = new TextDecoder().decode(arrayBuffer);

    if (mimeType.toLocaleLowerCase() !== "text/plain") {
      const result = await generateText({
        model: AI_MODELS.html,
        system: SYSTEM_PROPM.html,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text },
              {
                type: "text",
                text: "Extract the text and print it in a markdown format without explaining that you'll do so.",
              },
            ],
          },
        ],
      });
      return result.text;
    }
    return text;
  }

  async function extractPdfText(
    url: string,
    mimeType: string,
    filename: string,
  ): Promise<string> {
    const result = await generateText({
      model: AI_MODELS.pdf,
      system: SYSTEM_PROPM.pdf,
      messages: [
        {
          role: "user",
          content: [
            { type: "file", data: new URL(url), mediaType: mimeType, filename },
            {
              type: "text",
              text: "Extract the text and print it in a markdown format without explaining that you'll do so.",
            },
          ],
        },
      ],
    });
    return result.text;
  }

  async function extractImageText(url: string): Promise<string> {
    const result = await generateText({
      model: AI_MODELS.image,
      system: SYSTEM_PROPM.image,
      messages: [
        {
          role: "user",
          content: [{ type: "image", image: new URL(url) }],
        },
      ],
    });

    return result.text;
  }
}
