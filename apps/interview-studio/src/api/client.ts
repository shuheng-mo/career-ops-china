// Typed API client（生产数据通道）。认证：启动 URL 携带 ?token= → 存 sessionStorage
// （与旧 UI 相同的 UX）→ 后续请求带 X-Studio-Token 头；服务端同时也在首访种 HttpOnly cookie，
// 两条通道任一命中即可。401 不静默：上层如实展示。
const TOKEN_KEY = 'studio-token';

export function captureTokenFromUrl(): string {
  const urlToken = new URLSearchParams(location.search).get('token');
  if (urlToken) {
    sessionStorage.setItem(TOKEN_KEY, urlToken);
    history.replaceState(null, '', location.pathname + location.hash);
    return urlToken;
  }
  return sessionStorage.getItem(TOKEN_KEY) || '';
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const token = sessionStorage.getItem(TOKEN_KEY) || '';
  const res = await fetch(path, {
    ...init,
    credentials: 'same-origin',
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { 'X-Studio-Token': token } : {}),
    },
  });
  let body: { ok?: boolean; message?: string } = {};
  try { body = await res.json(); } catch { /* 非 JSON 响应 */ }
  if (!res.ok || body.ok === false) {
    throw new ApiError(res.status, body.message || `HTTP ${res.status}`);
  }
  return body as T;
}

export const api = {
  get: <T>(path: string) => req<T>(path),
  post: <T>(path: string, body: unknown) => req<T>(path, { method: 'POST', body: JSON.stringify(body) }),
};

// ---------- 服务端 payload 类型（与 tools/interview/server/api.mjs 对齐） ----------

export interface BlockRow {
  block_id: string;
  revision: number;
  kind: string;
  status: string;
  tracks: string[];
  criticality?: string;
  questions: string[];
  anchors: string[];
  body: string;
  project?: string;
}

export interface StatsBlockRow {
  block_id: string;
  criticality: string;
  pinned: boolean;
  hits: number;
  frequency: number | null;
  frequency_low_sample?: boolean;
  mastery: number | null;
  mastery_assisted: number | null;
  mastery_samples: number;
  mastery_low_sample?: boolean;
  needs_review?: boolean;
  risk: number;
  forgetting: number | null;
  priority: number | null;
  preparation_priority: number | null;
}

export interface StatsPayload {
  real_samples: number;
  stale_reviews?: string[];
  note: string | null;
  filters: { track: string | null; round: string | null; days: number | null };
  blocks: StatsBlockRow[];
}

export interface SeedRow {
  seed_id: string;
  intent_key: string;
  question: string;
  status: string;
  origin_kind?: string;
}

export interface BootstrapPayload {
  state: string;
  seed_ids?: string[];
  candidateName: string | null;
  seeds: SeedRow[];
}

export interface SessionRow {
  session_id: string;
  mode: string;
  round: string | null;
  source: string;
  application_num: number | null;
  created_at: string;
  retrospective: boolean;
  title: string;
  counts: { q: number; rate: number; finals: number; finished: boolean };
}

export interface SessionDetail {
  session: {
    session_id: string; mode: string; round: string | null; source: string;
    application_num: number | null; created_at: string; retrospective?: boolean;
  };
  utterances: { id: string; role: string; start_ms: number | null; end_ms: number | null; raw_text: string }[];
  questions: {
    question_id: string; text: string; kind: string;
    alignment: { status: string; matched_block_ids: string[]; evidence_refs: string[] } | null;
  }[];
  review: {
    reviewed_at: string;
    questions: { question_id: string; block_id: string | null; needs_review: boolean; dimensions: Record<string, { score: number; reason: string }>; fact_conflicts: unknown[] }[];
    summary: { top_improvements: string[]; needs_review: string[]; new_questions: string[] };
  } | null;
  events: { type: string; seq: number; at: string; payload: Record<string, unknown> }[];
}

export interface ApplicationRow {
  num: number; date: string; company: string; role: string;
  score: string; status: string; pdf: string; report: string; notes: string; track: string | null;
}

export interface RoundRow {
  num: number; company?: string; round: string; date: string;
  format?: string; result: string; feedback?: string;
}

export interface ApplicationsPayload {
  applications: ApplicationRow[];
  rounds: RoundRow[];
  snapshot_note: string;
}

export interface PackRow {
  pack_id: string;
  application_num: number;
  round: string | null;
  track: string | null;
  created_at: string;
  status: string;
  prep_minutes: number;
  selected_blocks: { id: string; revision: number; estimated_minutes: number; reason: string }[];
  hard_gates: { id: string; reason: string }[];
  coverage_gaps: string[];
  warnings: string[];
}

export interface PatchRow {
  patch_id: string;
  type: string;
  target_id: string | null;
  base_revision: number | null;
  status: string;
  reason: string;
  created_at: string;
}

export interface SearchPayload {
  decision: 'hit' | 'candidates' | 'unknown';
  results: { blockId: string; score: number }[];
  block: BlockRow | null;
}

export interface ServerInfo {
  retrieval: { mode: string; detail: string; last_error: string | null };
  generated_at: string;
}

export interface VersionsPayload {
  block_id: string;
  current_revision: number;
  versions: { revision: number; hash: string; updated_at: string; status?: string; has_snapshot: boolean }[];
}
