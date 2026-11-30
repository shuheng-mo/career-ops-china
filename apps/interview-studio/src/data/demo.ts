// 演示数据层：fixture.json v1.1 为唯一权威（immutable import）。
// 本文件只做两件事：1) 附上跨页叙事需要的派生登记（S1–S7、块内容扩展、演示时钟）；
// 2) 定义四个场景与 QA 压力数据。所有数字口径见 CONSISTENCY.md。
import rawFixture from './fixture.json';

export const fixture = rawFixture as FixtureRaw;

/** 固定演示时钟（SPEC R05）：所有倒计时 / freshness 从此刻派生，不用真实系统时间 */
export const DEMO_NOW = '2026-11-28T10:00:00+08:00';

export interface FixtureRaw {
  blocks: {
    id: string; title: string; project: string; k: number; n: number;
    frequency_pct: number; mastery_pct: number | null; independent_samples: number;
    low_sample: boolean; status: string; quadrant: string | null; note?: string;
  }[];
  selected_detail: {
    question: string; anchors: string[]; reference_answer: string; follow_ups: string[];
    record: { version: string };
  };
  coldstart: { seed_list: { title: string; project: string; status: string }[] };
  pages: PagesRaw;
}

export interface PagesRaw {
  candidate: { name: string };
  applications: ApplicationRaw[];
  asked_matrix: Record<string, string[]>;
  transcript_S2_starbridge_2nd: TranscriptRaw;
  new_questions: { id: string; from: string; text: string; suggestion: string; status: string }[];
  evolution_q01: {
    versions: { v: string; date: string; event: string }[];
    pending_patch: { proposed: string; status: string; diff: { type: '+' | '-'; text: string }[] };
  };
  practice: {
    modes: { id: string; name: string; type: string; desc: string; counts: string }[];
    scope_options: string[];
    recent_sessions: { date: string; mode: string; detail: string }[];
  };
  overview: {
    next_interview: { company: string; round: string; datetime: string; in_days: number; pack_status: string; actions: string[] };
    recent_feedback: { source: string; text: string; link: string };
  };
}

export interface ApplicationRaw {
  num: number; company: string; role: string; location: string; status: string;
  jd_highlights?: string[];
  cv_snapshot?: { file: string; readonly: string };
  rounds: { round: string; date: string; result: string; transcript?: string; feedback?: string; note?: string }[];
  pack?: {
    id: string; built_at: string; frozen: boolean; coverage: string;
    hard_gate: string; source: string;
  };
}

export interface TranscriptRaw {
  title: string;
  segments: { t: string; role: 'interviewer' | 'candidate'; text: string; align?: string; selected?: boolean; note?: string }[];
  review: { status: string; rubric_dim: string; conflicts: number; summary: string };
}

// ---------------------------------------------------------------------------
// S1–S7 会话登记（从 applications 轮次反推；与 fixture sessions_legend 一致）
// ---------------------------------------------------------------------------
export const REAL_SESSIONS: RealSessionDef[] = [
  { id: 'S1', label: '星桥一面', company: '星桥智能', applicationNum: 337, round: '一面 · 技术', date: '2026-11-12', transcript: 'none', reviewed: false },
  { id: 'S2', label: '星桥二面', company: '星桥智能', applicationNum: 337, round: '二面 · 业务+技术', date: '2026-11-20', transcript: 'excerpt', reviewed: true },
  { id: 'S3', label: '澜山一面', company: '澜山数据', applicationNum: 312, round: '一面 · 技术', date: '2026-10-28', transcript: 'reviewed_no_segments', reviewed: true },
  { id: 'S4', label: '澜山二面', company: '澜山数据', applicationNum: 312, round: '二面 · 技术', date: '2026-11-05', transcript: 'none', reviewed: true, feedback: 'Agent 效果论证缺少评测口径与实验边界（q01 反馈来源）' },
  { id: 'S5', label: '云枢一面', company: '云枢科技', applicationNum: 298, round: '一面 · 技术', date: '2026-10-16', transcript: 'none', reviewed: false },
  { id: 'S6', label: '白鹭一面', company: '白鹭银行金科部', applicationNum: 281, round: '一面 · 技术', date: '2026-10-09', transcript: 'none', reviewed: false },
  { id: 'S7', label: '白鹭HR面', company: '白鹭银行金科部', applicationNum: 281, round: 'HR 面', date: '2026-10-15', transcript: 'none', reviewed: false },
];

export interface RealSessionDef {
  id: string; label: string; company: string; applicationNum: number; round: string;
  date: string; transcript: 'none' | 'excerpt' | 'reviewed_no_segments'; reviewed: boolean; feedback?: string;
}

/** asked_matrix 逆视图：每场确认问到过的块（R08：同一场同一块至多计一次） */
export function askedBySession(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const s of REAL_SESSIONS) out[s.id] = [];
  for (const [blockId, sessions] of Object.entries(fixture.pages.asked_matrix)) {
    for (const sid of sessions) out[sid]?.push(blockId);
  }
  return out;
}

// ---------------------------------------------------------------------------
// 块内容扩展：fixture 只给了 q01 的详情；其余块补齐演示问答内容（同一虚构候选人）
// ---------------------------------------------------------------------------
interface BlockContentDef {
  question: string; anchors: string[]; reference: string; followUps: string[];
  sampleScores: number[]; // 历史独立样本（0–1，演示合成：真实面试五维加权 + 自评/4 混合）
}

export const BLOCK_CONTENT: Record<string, BlockContentDef> = {
  q01: {
    question: fixture.selected_detail.question,
    anchors: fixture.selected_detail.anchors,
    reference: fixture.selected_detail.reference_answer,
    followUps: fixture.selected_detail.follow_ups,
    sampleScores: [0.52, 0.32, 0.24, 0.2], // mean 0.32 = fixture 32%
  },
  q02: {
    question: 'Atlas 面向数据敏感行业的权限与安全是怎么设计的？',
    anchors: ['角色模型', '行级权限', '审计日志', '脱敏策略'],
    reference: '按角色模型收口到行级权限，敏感字段在出口统一脱敏；所有查询走审计日志，异常访问可回放定位。上线前做过一次权限绕过的红队自测。',
    followUps: ['行级权限的性能代价怎么控？', '审计日志本身算敏感数据吗？'],
    sampleScores: [0.75, 0.8, 0.85, 0.82, 0.83], // mean 0.81
  },
  q03: {
    question: 'Atlas 数据 Agent 架构上做了哪些取舍？为什么这样选？',
    anchors: ['存储选型', '刷新与一致性', '成本约束', '可回滚'],
    reference: '存储层在刷新频率与一致性之间取了偏一致的档位，牺牲了部分时效；编排保持单线程可回放，换来问题定位简单。取舍的度量是故障恢复时间，不是吞吐上限。',
    followUps: ['如果时效要求提高一档，改哪里？', '单线程编排的瓶颈出现过吗？'],
    sampleScores: [0.38, 0.5, 0.44], // mean 0.44
  },
  q04: {
    question: '为什么看 AI 应用工程师方向的机会？',
    anchors: ['能力主线', '平台匹配', '长期视角'],
    reference: '过去两年围绕数据到决策的链路做 Agent 落地，能力主线是「把模型能力变成可验证的业务结果」；贵司的场景数据密度高、评测要求严，与我踩过的坑最对口。',
    followUps: ['你说的可验证具体指什么？'],
    sampleScores: [0.88, 0.9, 0.87, 0.9, 0.9], // mean 0.89
  },
  q05: {
    question: 'LoRA 微调你在模型工程项目里是怎么做的？效果如何？',
    anchors: ['数据构造', '秩与超参', '评测对比', '失败案例'],
    reference: '构造了业务术语与失败样本两类数据，秩从 8 起步对照 16；效果用固定评测集对比基线，提升集中在术语遵循，复杂推理没有显著变化——这点我如实汇报不过度宣传。',
    followUps: ['为什么不用全参微调？', '数据构造花了多久？'],
    sampleScores: [0.3, 0.4], // mean 0.35
  },
  q06: {
    question: 'RAG 的混合检索你是怎么设计的？',
    anchors: ['召回分层', '向量+词法融合', '重排', '评测口径'],
    reference: '三层召回：词法保底、向量主路、别名补丁修专有名词；融合分数加权后过一层重排。评测口径按「命中率 + 首位率」分开报，不合成单一分数。',
    followUps: ['权重怎么定的？', '别名补丁怎么维护？'],
    sampleScores: [0.65, 0.7, 0.75, 0.78], // mean 0.72
  },
  q07: {
    question: '图表生成怎么保证结果是正确的？',
    anchors: ['数据契约', '维度推断', '渲染校验'],
    reference: '先约定数据契约再生成，维度推断只在契约内做；渲染后做一次结构校验（轴、图例、空值），不通过就降级为表格而不是硬画。',
    followUps: ['校验失败的用户体验是什么？'],
    sampleScores: [0.7, 0.78, 0.8], // mean 0.76
  },
  q08: {
    question: '如果从零做一个并发网关，限流怎么设计？',
    anchors: [],
    reference: '', // 待首答：无参考回答（mastery=null，不入散点）
    followUps: [],
    sampleScores: [],
  },
  q09: {
    question: 'SQL 出错后的自修正机制是怎么做的？错误口径怎么定？',
    anchors: ['错误分类', '重试边界', '人工兜底'],
    reference: '错误先分类（语法 / 语义 / 数据缺失），只对语法类自动重试；语义类进入人工兜底队列。此块存在事实冲突待核验（两处口径不一致），核验前不进入练习与统计。',
    followUps: ['自动重试的次数上限是几次？'],
    sampleScores: [],
  },
};

// ---------------------------------------------------------------------------
// 场景定义（SPEC §4：fresh / seeds / no assessments / experienced）
// ---------------------------------------------------------------------------
export const SCENARIOS: { id: 'experienced' | 'fresh' | 'seeds' | 'no_assessments'; label: string; desc: string }[] = [
  { id: 'experienced', label: '完整演示（陈默 · S1–S7）', desc: '默认：9 块 · 7 场真实面试 · #337 进行中' },
  { id: 'fresh', label: '冷启动 · 未建立', desc: '无知识块、无面试记录、无申请' },
  { id: 'seeds', label: '冷启动 · 种子已提取', desc: 'CV 种子 5 块待答题，无真实面试' },
  { id: 'no_assessments', label: '有块缺实战', desc: '9 块已有回答，但无独立样本、无真实面试' },
];

export const SEED_BLOCK_IDS = ['s01', 's02', 's03', 's04', 's05'];

export function seedBlocks(): { id: string; title: string; project: string; status: string }[] {
  return fixture.coldstart.seed_list.map((s, i) => ({
    id: SEED_BLOCK_IDS[i],
    title: s.title,
    project: s.project,
    status: s.status,
  }));
}

/** 模拟 CV 内容（旅程 A：从简历建立——本地虚构文本，不上传任何真实数据） */
export const DEMO_CV = `# 陈默 · AI 应用工程师（演示虚构简历）
- 项目：Atlas 数据 Agent（数据到决策链路，权限/检索/评测三块主线）
- 项目：模型工程（LoRA 微调与推理服务）
- 亮点：评测体系建设 · 混合检索 · 端到端落地
（其余内容省略——原型仅演示种子提取，不处理真实简历）`;

/** 模拟参考逐字稿（R07：参考稿导入只生成知识，绝不计入面试频率） */
export const DEMO_SCRIPT = `# Atlas 项目复习笔记（演示虚构参考稿）
- 记忆压缩策略：会话历史分层摘要，长程依赖走检索
- 多租户配额：按调用方分级限流，超限降级为只读
（参考稿 = 知识输入，非面试记录）`;

// ---------------------------------------------------------------------------
// QA 压力数据（SPEC §5 Knowledge：100/300 合成块，独立标注，不进演示叙事）
// ---------------------------------------------------------------------------
export function qaStressBlocks(n: 100 | 300) {
  let seed = 20261128;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const out = [];
  for (let i = 0; i < n; i++) {
    const mastery = Math.round(rnd() * 100);
    const freq = Math.round(rnd() * 100);
    out.push({
      id: `qa-${String(i + 1).padStart(3, '0')}`,
      title: `QA 压力块 ${i + 1}`,
      project: 'QA 压力数据',
      k: Math.round((freq / 100) * 7),
      n: 7,
      mastery_pct: mastery,
      frequency_pct: freq,
      independent_samples: Math.floor(rnd() * 9),
      status: 'QA 压力数据（非演示）',
      quadrant: freq >= 50 ? (mastery < 50 ? '优先突破' : '保持熟练') : mastery < 50 ? '按需补充' : '低频维护',
    });
  }
  return out;
}
