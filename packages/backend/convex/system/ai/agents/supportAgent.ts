import { openai } from "@ai-sdk/openai";
import { Agent } from "@convex-dev/agent";
import { components } from "../../../_generated/api";

export const SupportAgent = new Agent(components.agent, {
  name: "SupportAgent",
  languageModel: openai.chat("gpt-4.1-mini"),
  maxSteps: 10,
});
