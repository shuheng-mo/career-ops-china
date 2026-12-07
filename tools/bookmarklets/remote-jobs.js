// Remote/overseas JD Capture — one bookmarklet for overseas job boards + generic ATS.
// Hostname → platform id table; extraction ladder: JobPosting JSON-LD → platform
// selectors → generic DOM (same ladder as universal.js). Send chain identical to
// universal.js (fetch localhost → fetch 127.0.0.1 → window.open /jd-get for strict-CSP).
//
// Evidence-backed platform support: docs/jd-capture-matrix.md
// Unknown hostnames still work via the generic ladder (platform: remote-generic).

(async function () {
  const stripAntiCopy = () => {
    document.querySelectorAll('*').forEach((el) => {
      try {
        el.style.userSelect = 'auto';
        el.style.webkitUserSelect = 'auto';
        if (el.oncopy) el.oncopy = null;
        if (el.oncontextmenu) el.oncontextmenu = null;
      } catch {}
    });
    ['copy', 'cut', 'contextmenu', 'selectstart'].forEach((evt) => {
      document.addEventListener(evt, (e) => e.stopPropagation(), true);
    });
  };
  stripAntiCopy();

  // ---- platform table ----------------------------------------------------
  // selector 字段只给有证据且通用梯拿不到的平台；其余条目只定 platform id。
  const ATS_HOSTS = /(ashbyhq\.com|greenhouse\.io|lever\.co|myworkdayjobs\.com|smartrecruiters\.com|mokahr\.com)/;
  const PLATFORMS = [
    { host: 'aidevboard.com', id: 'aidevboard' },
    { host: 'realworkfromanywhere.com', id: 'realworkfromanywhere' },
    { host: 'eleduck.com', id: 'eleduck' },
    { host: 'wellfound.com', id: 'wellfound' },
    { host: 'moaijobs.com', id: 'moaijobs' },
    { host: 'gridnaut.site', id: 'gridnaut' },
    { host: 'remotive.com', id: 'remotive' },
    { host: 'remoteok.com', id: 'remoteok' },
    { host: 'weworkremotely.com', id: 'weworkremotely' },
    { host: 'remotepython.com', id: 'remotepython' },
    { host: 'jobsbyculture.com', id: 'jobsbyculture' },
    { host: 'jobscollider.com', id: 'jobscollider' },
    { host: 'boards.greenhouse.io', id: 'greenhouse' },
    { host: 'job-boards.greenhouse.io', id: 'greenhouse' },
    { host: 'jobs.lever.co', id: 'lever' },
    { host: 'jobs.ashbyhq.com', id: 'ashby' },
    { host: 'careers.smartrecruiters.com', id: 'smartrecruiters' },
    { host: 'jobs.smartrecruiters.com', id: 'smartrecruiters' },
    { host: '.myworkdayjobs.com', id: 'workday' },
  ];
  const host = location.hostname;
  const entry = PLATFORMS.find((p) => p.host.startsWith('.') ? host.endsWith(p.host) : (host === p.host || host.endsWith('.' + p.host)))
    || { id: 'remote-generic' };

  // ---- JSON-LD (schema.org/JobPosting) -----------------------------------
  const stripHtml = (html) => {
    const d = document.createElement('div');
    d.innerHTML = html || '';
    return (d.textContent || '').trim();
  };
  const findJobPostings = (data, out) => {
    if (!data) return out;
    if (Array.isArray(data)) { data.forEach((d) => findJobPostings(d, out)); return out; }
    if (typeof data !== 'object') return out;
    const t = data['@type'];
    const isJob = Array.isArray(t) ? t.some((x) => String(x).toLowerCase() === 'jobposting')
      : typeof t === 'string' && t.toLowerCase() === 'jobposting';
    if (isJob) out.push(data);
    if (data['@graph']) findJobPostings(data['@graph'], out);
    return out;
  };
  const joinNames = (v) => {
    const arr = Array.isArray(v) ? v : [v];
    const names = arr.map((x) => (typeof x === 'string' ? x : x && x.name)).filter(Boolean);
    return names.length ? names.join(', ') : undefined;
  };
  const extractJsonLd = () => {
    const nodes = [];
    document.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
      try { findJobPostings(JSON.parse(s.textContent), nodes); } catch {}
    });
    const ld = nodes[0];
    if (!ld) return {};
    const out = {};
    if (typeof ld.title === 'string') out.job_title = ld.title.trim();
    const org = ld.hiringOrganization;
    if (org) out.company = (typeof org === 'string' ? org : org.name || '').trim() || undefined;
    if (typeof ld.datePosted === 'string') out.posted_at = ld.datePosted;
    const et = Array.isArray(ld.employmentType) ? ld.employmentType.join(', ') : ld.employmentType;
    if (typeof et === 'string' && et) out.employment_type = et;
    if (ld.jobLocationType === 'TELECOMMUTE') {
      out.remote_scope = 'remote';
      out.work_mode = 'remote';
    }
    const eligible = joinNames(ld.applicantLocationRequirements);
    if (eligible) out.eligible_locations = eligible;
    const locs = Array.isArray(ld.jobLocation) ? ld.jobLocation : ld.jobLocation ? [ld.jobLocation] : [];
    const locNames = locs.map((l) => {
      const a = l && l.address;
      if (!a) return null;
      if (typeof a === 'string') return a;
      return [a.addressLocality, a.addressRegion, a.addressCountry].filter(Boolean).join(', ') || null;
    }).filter(Boolean);
    if (locNames.length) out.location = locNames.join(' / ');
    const bs = ld.baseSalary;
    if (bs && bs.value) {
      const { minValue, maxValue, value: single, unitText } = bs.value;
      const amount = minValue != null && maxValue != null ? `${minValue} - ${maxValue}`
        : (minValue != null ? String(minValue) : single != null ? String(single) : undefined);
      if (amount) out.salary = amount;
      if (bs.currency) out.salary_currency = bs.currency;
      if (unitText) out.salary_period = unitText;
    }
    const ident = ld.identifier;
    if (ident) out.source_job_id = (typeof ident === 'string' ? ident : ident.value || ident.name) || undefined;
    if (typeof ld.url === 'string' && /^https?:\/\//.test(ld.url)) out.canonical_url = ld.url;
    if (typeof ld.description === 'string' && ld.description.trim()) out.description = stripHtml(ld.description);
    return out;
  };
  const ld = extractJsonLd();

  // ---- ATS path-derived fields -------------------------------------------
  const atsPath = () => {
    const seg = location.pathname.split('/').filter(Boolean);
    const out = {};
    if (entry.id === 'greenhouse') {
      const m = location.pathname.match(/\/jobs\/(\d+)/);
      if (seg[0]) out.company = seg[0];
      if (m) out.source_job_id = m[1];
    } else if (entry.id === 'lever' || entry.id === 'ashby') {
      const m = location.pathname.match(/\/([0-9a-f-]{20,})\/?$/);
      if (seg[0]) out.company = seg[0];
      if (m) out.source_job_id = m[1];
    } else if (entry.id === 'smartrecruiters') {
      const m = location.pathname.match(/\/(\d{8,})/);
      if (seg[0]) out.company = seg[0];
      if (m) out.source_job_id = m[1];
    } else if (entry.id === 'workday') {
      const m = location.pathname.match(/\/job\/([^/]+)/);
      if (m) out.source_job_id = m[1];
      out.company = host.split('.')[0];
    }
    return out;
  };
  const ats = ATS_HOSTS.test(host) ? atsPath() : {};

  // ---- generic DOM ladder (same as universal.js) --------------------------
  const SELECTORS = [
    '[class*="job-detail"]', '[class*="position-detail"]', '[class*="jd-content"]',
    '[class*="job-content"]', '[class*="job-description"]', '[class*="job-info"]',
    '[class*="position-content"]', '[class*="detail-content"]', '[class*="job-desc"]',
    '[class*="job-post"]', '[class*="posting"]',
    '[class*="recruitDetail"]', '[class*="positionDetail"]',
    'main', 'article', '#main', '#content', '.content',
  ];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const scan = () => {
    let main = null;
    let bestLen = 0;
    for (const sel of SELECTORS) {
      const els = document.querySelectorAll(sel);
      for (const el of els) {
        const len = (el.innerText || '').trim().length;
        if (len > bestLen && len > 200) { main = el; bestLen = len; }
      }
    }
    return { main, bestLen };
  };
  let { main, bestLen } = scan();
  for (let i = 0; !main && i < 3; i++) {
    await sleep(1500);
    ({ main, bestLen } = scan());
  }
  if (!main) {
    const bodyLen = (document.body.innerText || '').trim().length;
    if (bodyLen >= 400) { main = document.body; bestLen = bodyLen; }
  }
  if (!main) {
    alert('❌ 页面正文太少（' + (document.body.innerText || '').trim().length + ' 字符）。\n\n可能页面还没渲染完：等 2–3 秒后再点一次；列表页请先进详情页。');
    return;
  }
  const rawText = main.innerText.trim();
  const titleGuess =
    document.querySelector('h1')?.innerText ||
    document.querySelector('[class*="title"]')?.innerText ||
    document.title;

  // ---- apply_url / status_text -------------------------------------------
  let applyUrl;
  for (const a of document.querySelectorAll('a[href]')) {
    const href = a.href || '';
    if (ATS_HOSTS.test(href) && href !== location.href && /^https?:/i.test(href)) { applyUrl = href.split('#')[0]; break; }
  }
  const closedPhrases = [
    'no longer accepting applications', 'position has been filled', 'this position has been closed',
    'job expired', 'no longer available', '不再接受申请', '职位已关闭', '已停止招聘',
  ];
  const bodyLower = (document.body.innerText || '').toLowerCase();
  const closedPhrase = closedPhrases.find((p) => bodyLower.includes(p));

  // ---- payload ------------------------------------------------------------
  const payload = {
    url: location.href,
    page_title: document.title,
    captured_at: new Date().toISOString(),
    platform: entry.id,
    extracted: {
      job_title: (ld.job_title || titleGuess || '').trim().slice(0, 200),
      raw_text: rawText,
    },
  };
  const ex = payload.extracted;
  // source_job_id 是页面身份字段 → 只进 payload 顶层，不进 extracted
  const { source_job_id: _atsJobId, ...atsRest } = ats;
  const extras = {
    ...atsRest,
    company: ld.company || ats.company,
    description: ld.description,
    posted_at: ld.posted_at,
    employment_type: ld.employment_type,
    work_mode: ld.work_mode,
    remote_scope: ld.remote_scope,
    eligible_locations: ld.eligible_locations,
    location: ld.location,
    salary: ld.salary,
    salary_currency: ld.salary_currency,
    salary_period: ld.salary_period,
  };
  for (const [k, v] of Object.entries(extras)) {
    if (v !== undefined && v !== '' && v !== null) ex[k] = v;
  }
  if (closedPhrase) ex.status_text = closedPhrase;
  const sourceJobId = ld.source_job_id || ats.source_job_id;
  if (sourceJobId) payload.source_job_id = sourceJobId;
  if (ld.canonical_url && ld.canonical_url !== location.href) payload.canonical_url = ld.canonical_url;
  if (applyUrl) payload.apply_url = applyUrl;

  // ---- send chain (identical to universal.js) ------------------------------
  const TOKEN = ''; // 与 server --token= 配套；留空 = 不校验
  const withToken = (u) => (TOKEN ? u + (u.includes('?') ? '&' : '?') + 't=' + encodeURIComponent(TOKEN) : u);
  const postJd = async (base) => {
    const res = await fetch(withToken(base + '/jd'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.json();
  };
  let result;
  try {
    try {
      result = await postJd('http://localhost:8787');
    } catch (e1) {
      try {
        result = await postJd('http://127.0.0.1:8787');
      } catch (e2) {
        window.open(withToken('http://127.0.0.1:8787/jd-get?d=' + encodeURIComponent(JSON.stringify(payload))), '_blank');
        alert('已切换「新标签」通道发送 JD（此站点 CSP 禁止页面直发）\n新标签页显示 ✓ 即成功，看完可关');
        return;
      }
    }
    if (result.ok) {
      alert('✓ JD captured [' + entry.id + ']\n→ ' + result.file + '\n\n回到 Claude 跑 /career-ops inbox 处理');
    } else {
      alert('❌ Server error: ' + (result.error || 'unknown'));
    }
  } catch (e) {
    alert('❌ 服务器没启动？\n\n请运行：\n  node tools/jd-inbox-server.mjs\n\n错误：' + e.message);
  }
})();
