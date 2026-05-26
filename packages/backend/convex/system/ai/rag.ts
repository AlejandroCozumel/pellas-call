import { RAG } from "@convex-dev/rag";
import { components } from "../../_generated/api";
import { openai } from "@ai-sdk/openai";

const rag = new RAG(components.rag, {
  // OpenAI exposes `text-embedding-3-small`, not the pluralized variant.
  textEmbeddingModel: openai.embedding("text-embedding-3-small"),
  embeddingDimension: 1536,
});

export default rag;
