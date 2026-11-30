// Interview Studio 原型 — 领域类型（对齐 MVP 契约与 fixture v1.1）
export type ThemeMode = 'dark' | 'light';
export type ScenarioId = 'experienced' | 'fresh' | 'seeds' | 'no_assessments';
export type PracticeModeId = 'read' | 'recall' | 'random' | 'mock';

export interface FixtureBlock {
  id: string;
  title: string;
  project: string;
  k: number;
  n: number;
  frequency_pct: number;
  mastery_pct: number | null;
  independent_samples: number;
  low_sample: boolean;
  status: string;
  quadrant: string | null;
  note?: string;
}

/** 会话登记表：S1–S7 合格真实面试 + 派生用日期/公司 */
export interface RealSession {
  id: string; // S1..S7
  label: string; // 星桥一面
  company: string;
  applicationNum: number;
  round: string;
  date: string; // YYYY-MM-DD
  kind: 'real';
  transcript: 'none' | 'excerpt' | 'reviewed_no_segments';
  reviewed: boolean;
  feedback?: string;
}

export interface PracticeRecord {
  id: string;
  date: string;
  mode: string;
  detail: string;
  kind: 'practice';
  voice?: boolean;
  ratings?: number;
  at?: string;
}

export interface Attempt {
  id: string;
  blockId: string;
  sessionKey: string;
  mode: PracticeModeId;
  scopeLabel: string;
  startedAt: string;
  state: 'answering' | 'revealed' | 'rated' | 'abandoned';
  answer: string;
  submittedAt?: string;
  hintUsed: boolean;
  hintAt?: string;
  referenceVersion: string;
  anchorsChecked?: boolean[];
  rating?: number;
  ratedAt?: string;
  voiceSim?: boolean;
  seedFirstAnswer?: boolean; // 冷启动「第一答」
}

export interface NewBlockDef {
  id: string;
  title: string;
  project: string;
  question: string;
  origin: 'nq' | 'cv_seed' | 'script_import';
  sourceLabel: string;
  createdAt: string;
  aliasOf?: string; // 合并到已有块时不会产生新块（此字段仅记录于 aliasMerges）
}

export interface AliasMerge {
  nqId: string;
  blockId: string;
  sessionId: string;
  segmentIndex: number;
  questionText: string;
  at: string;
}

export interface VersionState {
  current: string;
  history: { v: string; date: string; event: string }[];
  patchStatus: 'pending' | 'accepted' | 'rejected';
  patchEdits?: string[]; // 用户编辑后的 diff 行（R03）
  appliedAt?: string;
}

export interface BlockEdit {
  question?: string;
  reference?: string;
  anchors?: string[];
  savedAt?: string;
}

export interface ImportedTranscript {
  id: string;
  company: string;
  round: string;
  date: string;
  segments: { t: string; role: 'interviewer' | 'candidate'; text: string }[];
  alignments: Record<number, string>; // segmentIndex -> blockId（人工确认后才有）
  createdAt: string;
}

export interface ActivePractice {
  mode: PracticeModeId;
  scope: string;
  queueIds: string[];
  idx: number;
  startedAt: string;
  note: string;
  returnTo?: string; // 深链进入时的来源页（退出返回；缺省回工作台）
}

export interface Overlay {
  scenario: ScenarioId;
  theme: ThemeMode;
  qaStress: 0 | 100 | 300;
  activePractice: ActivePractice | null;
  blockEdits: Record<string, BlockEdit>;
  addedBlocks: NewBlockDef[];
  seedAnswered: Record<string, boolean>;
  nq: Record<string, { status: 'pending' | 'deferred' | 'kept_in_session' | 'merged' | 'created'; target?: string; at?: string }>;
  versions: Record<string, VersionState>;
  attempts: Attempt[];
  practiceRecords: PracticeRecord[];
  segmentRoleFix: Record<string, 'interviewer' | 'candidate'>;
  segmentAlign: Record<string, string>;
  packFrozen: Record<string, boolean>;
  scriptImports: { name: string; blocks: string[]; at: string }[];
  importedTranscripts: ImportedTranscript[];
}

/** 派生后的知识块（进入所有页面渲染） */
export interface DerivedBlock {
  id: string;
  title: string;
  project: string;
  question: string;
  anchors: string[];
  reference: string;
  followUps: string[];
  k: number;
  n: number;
  mastery: number | null; // 0-1
  samples: number;
  lowSample: boolean;
  needsReview: boolean;
  isEvaluated: boolean;
  statusLabel: string;
  version: string;
  origin?: 'nq' | 'cv_seed' | 'script_import';
  sourceLabel?: string;
  hasReference: boolean;
  sampleScores: number[]; // 历史独立样本分（0-1，演示合成，仅用于 MVP 公式重算）
  priority: number | null; // R01 临时公式 freq×(1-mastery) 归一化
  aliases?: string[];
}
