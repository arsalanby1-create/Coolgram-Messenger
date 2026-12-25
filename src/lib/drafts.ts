const draftsStorageKey = (uid: string) => `cg_drafts_${uid}`;
export const DRAFTS_CHANGED_EVENT = 'cg-drafts-changed';

export function loadChatDrafts(uid: string): Record<string, string> {
  if (typeof window === 'undefined' || !uid) return {};
  try {
    const raw = window.localStorage.getItem(draftsStorageKey(uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.trim().length > 0) {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function getChatDraft(uid: string, chatId: string): string {
  if (!uid || !chatId) return '';
  return loadChatDrafts(uid)[chatId] || '';
}

export function saveChatDraft(uid: string, chatId: string, text: string): void {
  if (typeof window === 'undefined' || !uid || !chatId) return;
  try {
    const current = loadChatDrafts(uid);
    const prev = current[chatId] || '';
    if (text.trim().length === 0) {
      if (!(chatId in current)) return;
      delete current[chatId];
    } else {
      if (prev === text) return;
      current[chatId] = text.slice(0, 4200);
    }
    window.localStorage.setItem(draftsStorageKey(uid), JSON.stringify(current));
    window.dispatchEvent(new CustomEvent(DRAFTS_CHANGED_EVENT, { detail: { uid } }));
  } catch {
    // Ignore storage quota issues
  }
}
