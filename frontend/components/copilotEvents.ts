/**
 * Lets any part of the dashboard (briefing, discovery cards) hand a question to
 * the Copilot. The Copilot pre-fills its input; the user decides whether to send.
 * Nothing is sent to the backend from here.
 */
export const ASK_COPILOT_EVENT = "dax:ask-copilot";

export interface AskCopilotDetail {
  question: string;
}

export function askCopilot(
  question: string,
  targetId = "ai-copilot",
  smooth = true
) {
  if (typeof window === "undefined") return;

  document
    .getElementById(targetId)
    ?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });

  window.dispatchEvent(
    new CustomEvent<AskCopilotDetail>(ASK_COPILOT_EVENT, { detail: { question } })
  );
} 