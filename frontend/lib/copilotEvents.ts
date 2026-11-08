
/**
 * Allows dashboard components to send a question to the AI Copilot.
 * The Copilot pre-fills the question; the user decides whether to send it.
 * This helper does not make any backend API requests.
 */

export const COPILOT_ASK_EVENT = "dataagentx:copilot-ask";

export interface CopilotAskDetail {
  question: string;
  targetId: string;
  shouldScroll: boolean;
}

/**
 * Dispatch a question for the Copilot to receive.
 */
export function askCopilot(
  question: string,
  targetId = "ai-copilot",
  shouldScroll = true
): void {
  if (typeof window === "undefined") return;

  window.dispatchEvent(
    new CustomEvent<CopilotAskDetail>(COPILOT_ASK_EVENT, {
      detail: {
        question,
        targetId,
        shouldScroll
      }
    })
  );
}

/**
 * Subscribe to questions sent by dashboard components.
 * Returns a cleanup function for React useEffect.
 */
export function subscribeToCopilotAsk(
  handler: (detail: CopilotAskDetail) => void
): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  const listener = (event: Event): void => {
    const customEvent = event as CustomEvent<CopilotAskDetail>;

    if (!customEvent.detail?.question) return;

    handler(customEvent.detail);
  };

  window.addEventListener(COPILOT_ASK_EVENT, listener);

  return () => {
    window.removeEventListener(COPILOT_ASK_EVENT, listener);
  };
}
