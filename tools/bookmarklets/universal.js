// Universal JD Capture — works for ~80% of pages.
// Strips anti-copy CSS, finds main content block, posts JSON to local inbox server.
//
// Tested on: V2EX, GitHub, 公司自有 careers 静态页, 字节/腾讯/美团/快手/B站/网易/小红书 careers SPA,
// Ashby ATS（jobs.ashbyhq.com，类名 job-post/posting 系）(after page is fully loaded by user's browser).
//
// Doesn't work for: iframe-embedded ATS like Mokahr (use mokahr.js), 微信公众号 (encrypted DOM)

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

  // Try common JD container selectors first; fallback to body.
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
        if (len > bestLen && len > 200) {
          main = el;
          bestLen = len;
        }
      }
    }
    return { main, bestLen };
  };

  // SPA 渲染等待：首扫内容过少（<400 字符）时重试，最多 4 次 × 1.5s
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
    alert('❌ 页面正文太少（' + (document.body.innerText || '').trim().length + ' 字符）。\n\n可能页面还没渲染完：等 2–3 秒后再点一次；若仍失败，换对应站点专用书签。');
    return;
  }

  // Best-effort structured extraction
  const text = main.innerText.trim();
  const titleGuess =
    document.querySelector('h1')?.innerText ||
    document.querySelector('[class*="title"]')?.innerText ||
    document.title;

  const payload = {
    url: location.href,
    page_title: document.title,
    captured_at: new Date().toISOString(),
    platform: 'universal',
    extracted: {
      job_title: (titleGuess || '').trim().slice(0, 200),
      raw_text: text,
    },
  };

  const postJd = async (base) => {
    const res = await fetch(base + '/jd', {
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
      // ① localhost 可能解析到 IPv6(::1)，而 inbox server 只绑 127.0.0.1 —— 回退显式 IPv4
      // ② CSP 严格站点（Ashby 等 connect-src 'self'）禁页面 fetch 任何外部地址 —— ①② 都失败时改走「新标签 GET」通道
      try {
        result = await postJd('http://127.0.0.1:8787');
      } catch (e2) {
        window.open('http://127.0.0.1:8787/jd-get?d=' + encodeURIComponent(JSON.stringify(payload)), '_blank');
        alert('已切换「新标签」通道发送 JD（此站点 CSP 禁止页面直发）\n新标签页显示 ✓ 即成功，看完可关');
        return;
      }
    }
    if (result.ok) {
      alert('✓ JD captured\n→ ' + result.file + '\n\n回到 Claude 跑 /career-ops inbox 处理');
    } else {
      alert('❌ Server error: ' + (result.error || 'unknown'));
    }
  } catch (e) {
    alert('❌ 服务器没启动？\n\n请运行：\n  node tools/jd-inbox-server.mjs\n\n错误：' + e.message);
  }
})();
