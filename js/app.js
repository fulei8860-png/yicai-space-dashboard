/**
 * 异彩空间 · 自媒体动态看板主应用逻辑
 */
(function () {
  let DATA = null;
  let state = {
    tab: "overview",
    trendRange: "14",
    postView: "gallery",
    workSort: "impressions",
    philGroup: "all",
    quoteIdx: 0,
    selectedDate: null,
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => [...document.querySelectorAll(sel)];
  const fmt = (n) => Number(n || 0).toLocaleString("en-US");
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  // ---------- Theme ----------
  function initTheme() {
    const saved = localStorage.getItem("yicai-theme") || "dark";
    applyTheme(saved);
    $("#btn-theme").addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      applyTheme(next);
      localStorage.setItem("yicai-theme", next);
    });
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    $("#theme-icon").textContent = theme === "dark" ? "☀" : "☾";
    $("#theme-label").textContent = theme === "dark" ? "宣纸模式" : "墨夜模式";
  }

  // ---------- Tabs ----------
  function initTabs() {
    $$(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.tab;
        state.tab = target;
        $$(".tab-btn").forEach((b) => {
          const active = b.dataset.tab === target;
          b.classList.toggle("active", active);
          b.setAttribute("aria-selected", String(active));
        });
        $$(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `panel-${target}`));
        if (target === "analytics") {
          YicaiCharts.renderScatterChart($("#chart-scatter"), DATA.trackedWorks);
        }
      });
    });
  }

  // ---------- Hero ----------
  function renderHero() {
    const { meta, kpis, quotes } = DATA;
    $("#meta-source").textContent = meta.dataSource;
    $("#meta-range").textContent = `${meta.dateRange.start.slice(5)} ~ ${meta.dateRange.end}`;
    $("#meta-updated").textContent = meta.generatedAt.slice(0, 16).replace("T", " ") + " UTC";
    $("#meta-platform-works").textContent = `${meta.creator.totalPlatformWorks} 条`;
    $("#meta-bonus").textContent = meta.creator.totalBonusTraffic ? `+${meta.creator.totalBonusTraffic} 流量奖励` : "持续累计中";
    $("#badge-level").textContent = `${meta.creator.authorLevel} · 创作第 ${meta.creator.creatorDay} 天`;
    $("#badge-streak").textContent = `连续日更 ${meta.creator.activeStreakDays} 天`;

    $("#count-posts").textContent = kpis.totalDrafts;
    $("#count-reviews").textContent = kpis.totalReviews;
    $("#count-materials").textContent = kpis.totalMaterials;

    renderQuote();
    $("#btn-quote-next").addEventListener("click", () => {
      if (!quotes.length) return;
      state.quoteIdx = (state.quoteIdx + 1) % quotes.length;
      renderQuote();
    });
  }

  function renderQuote() {
    const quotes = DATA.quotes || [];
    if (!quotes.length) return;
    const q = quotes[state.quoteIdx % quotes.length];
    $("#quote-text").textContent = q.quote;
    $("#quote-meta").textContent = `——《${q.story}》${q.theme ? ` · ${q.theme}` : ""}`;
  }

  // ---------- Overview Tab ----------
  function renderOverview() {
    const { kpis, meta } = DATA;
    const kpiCards = [
      { label: "已发布终稿", value: kpis.publishedDrafts, sub: `总档案 ${kpis.totalDrafts} 篇 · ${meta.creator.totalPublishDays} 个发布日`, accent: "var(--jade)" },
      { label: "去重累计展现", value: fmt(kpis.uniqueImpressions), sub: `${kpis.uniqueTrackedWorks} 篇头条核心作品`, accent: "var(--amber)" },
      { label: "累计阅读量", value: fmt(kpis.uniqueReads), sub: `综合 CTR <span class="up">${kpis.overallCtr}%</span>`, accent: "var(--slate-blue)" },
      { label: "累计评论互动", value: fmt(kpis.uniqueComments), sub: `最高单篇 <span class="hot">${kpis.topByComments?.comments || 0} 评</span>`, accent: "var(--terracotta)" },
      { label: "累计点赞数", value: fmt(kpis.uniqueLikes), sub: `近72h 展现 ${fmt(kpis.latest72h?.impressions || 0)}`, accent: "var(--amber)" },
      { label: "素材与灵感库", value: kpis.totalMaterials, sub: `${kpis.totalReviews} 份巡检复盘`, accent: "var(--jade)" },
    ];

    $("#kpi-grid").innerHTML = kpiCards
      .map(
        (c) => `
      <div class="kpi-card" style="--kpi-accent:${c.accent}">
        <div class="kpi-label">${c.label}</div>
        <div class="kpi-value">${c.value}</div>
        <div class="kpi-sub">${c.sub}</div>
      </div>`
      )
      .join("");

    renderTrend();
    $$("#trend-range-switch .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.trendRange = btn.dataset.range;
        $$("#trend-range-switch .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
        renderTrend();
      });
    });

    YicaiCharts.renderDonutChart($("#chart-platform"), kpis.platformBreakdown);
    const platStates = [
      { name: "今日头条", dot: "var(--amber)", count: kpis.platformBreakdown["今日头条"] || 0, status: "唯一活跃" },
      { name: "知乎", dot: "var(--jade)", count: kpis.platformBreakdown["知乎"] || 0, status: "暂停访问" },
      { name: "小红书", dot: "var(--terracotta)", count: kpis.platformBreakdown["小红书"] || 0, status: "历史归档" },
    ];
    $("#platform-status-list").innerHTML = platStates
      .map(
        (p) => `
      <div class="plat-row">
        <span class="plat-name"><i class="dot" style="background:${p.dot}"></i>${p.name}</span>
        <span class="plat-meta">${p.count} 篇 · ${p.status}</span>
      </div>`
      )
      .join("");

    // Highlights Trio
    const trio = [
      {
        kicker: "单篇评论王",
        color: "var(--terracotta)",
        stat: `${kpis.topByComments?.comments || 0} 评`,
        item: kpis.topByComments,
        meta: (x) => `${x.publishDate} · ${x.workType} · 展现 ${fmt(x.impressions)} / 阅读 ${fmt(x.reads)}`,
      },
      {
        kicker: "单篇展现王",
        color: "var(--amber)",
        stat: fmt(kpis.topByImpressions?.impressions || 0),
        item: kpis.topByImpressions,
        meta: (x) => `${x.publishDate} · ${x.workType} · 阅读 ${fmt(x.reads)} / 评论 ${fmt(x.comments)}`,
      },
      {
        kicker: "最高 CTR（展现≥200）",
        color: "var(--jade-bright)",
        stat: `${kpis.topByCtr?.ctr || 0}%`,
        item: kpis.topByCtr,
        meta: (x) => `${x.publishDate} · ${x.workType} · 展现 ${fmt(x.impressions)} / 阅读 ${fmt(x.reads)}`,
      },
    ];
    $("#highlights-grid").innerHTML = trio
      .map((t) =>
        t.item
          ? `
        <article class="highlight-card">
          <div class="highlight-kicker" style="color:${t.color}">
            <span>★ ${t.kicker}</span>
            <span class="badge badge-muted">${esc(t.item.workType)}</span>
          </div>
          <div class="highlight-stat" style="color:${t.color}">${t.stat}</div>
          <p class="highlight-title">${esc(t.item.title)}</p>
          <div class="highlight-meta">${t.meta(t.item)}</div>
        </article>`
          : ""
      )
      .join("");

    renderHeatmap();
    renderGrowthWidget();
  }

  function renderTrend() {
    const all = DATA.dailyTrend || [];
    const slice = state.trendRange === "all" ? all : all.slice(-Number(state.trendRange));
    YicaiCharts.renderTrendChart($("#chart-trend"), slice);
  }

  function renderHeatmap() {
    const start = new Date("2026-12-01T00:00:00Z");
    const end = new Date((DATA.meta.dateRange.end || "2026-12-29") + "T00:00:00Z");
    const calMap = new Map((DATA.calendar || []).map((c) => [c.date, c]));
    const cells = [];

    for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
      const ds = d.toISOString().slice(0, 10);
      const item = calMap.get(ds) || { date: ds, posts: [], impressions: 0, comments: 0, materials: 0 };
      const score = item.posts.length * 2 + (item.materials > 0 ? 1 : 0) + (item.comments >= 10 ? 2 : 0);
      const level = score === 0 ? 0 : score === 1 ? 1 : score <= 3 ? 2 : score <= 5 ? 3 : 4;
      cells.push({ ...item, level, day: ds.slice(8) });
    }

    if (!state.selectedDate) state.selectedDate = cells[cells.length - 1]?.date || null;

    $("#chart-heatmap").innerHTML = `<div class="heatmap-grid">${cells
      .map(
        (c) => `
      <div class="hm-cell l${c.level} ${c.date === state.selectedDate ? "selected" : ""}" data-date="${c.date}" title="${c.date}: ${c.posts.length}篇终稿 / ${c.materials}条素材">
        <span>${c.day}</span>
        ${c.posts.length ? `<span class="hm-sub">${c.posts.length}稿</span>` : c.materials ? `<span class="hm-sub">${c.materials}材</span>` : ""}
      </div>`
      )
      .join("")}</div>`;

    $$(".hm-cell").forEach((el) => {
      el.addEventListener("click", () => {
        state.selectedDate = el.dataset.date;
        renderHeatmap();
      });
    });

    const sel = cells.find((c) => c.date === state.selectedDate);
    if (sel) {
      const postsHtml = sel.posts.length
        ? sel.posts.map((p) => `<div style="margin-top:4px;">· <span class="badge badge-muted" style="padding:1px 7px;font-size:10.5px;">${esc(p.platform)}</span> ${esc(p.title)}</div>`).join("")
        : `<div style="color:var(--text-muted);margin-top:4px;">当日无终稿发布（素材入库 ${sel.materials} 条）</div>`;
      $("#heatmap-detail").innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <strong>${sel.date} 当日记录</strong>
          <span style="color:var(--text-muted);font-variant-numeric:tabular-nums;">终稿 ${sel.posts.length} · 素材 ${sel.materials}${sel.impressions ? ` · 展现 ${fmt(sel.impressions)}` : ""}${sel.comments ? ` · 评论 ${sel.comments}` : ""}</span>
        </div>
        ${postsHtml}`;
    }
  }

  function renderGrowthWidget() {
    const { creator } = DATA.meta;
    const { kpis } = DATA;
    const avgRead = kpis.uniqueTrackedWorks ? (kpis.uniqueReads / kpis.uniqueTrackedWorks).toFixed(1) : "0";
    // Visual milestone progress combining creation days (30d baseline) & works (60 baseline)
    const pct = Math.min(95, Math.round((creator.totalPlatformWorks / 60) * 60 + (Math.min(creator.activeStreakDays, 30) / 30) * 40));

    $("#growth-widget").innerHTML = `
      <div class="growth-level-row">
        <span class="growth-level-now">${esc(creator.authorLevel)}</span>
        <span class="growth-level-next">目标阶段：${esc(creator.targetLevel)}</span>
      </div>
      <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
      <div class="growth-facts">
        <div class="growth-fact"><span>头条创作天数</span><strong>第 ${creator.creatorDay} 天</strong></div>
        <div class="growth-fact"><span>平台累计作品</span><strong>${creator.totalPlatformWorks} 条</strong></div>
        <div class="growth-fact"><span>核心作品篇均阅读</span><strong>${avgRead} 次</strong></div>
        <div class="growth-fact"><span>已解锁勋章</span><strong>${creator.medals.length ? creator.medals.map((m) => `🏅 ${esc(m)}`).join(" ") : "积累中"}</strong></div>
        <div class="growth-fact"><span>历史知乎最高创作分</span><strong>${fmt(creator.zhihuPeakScore)} 分（暂停归档）</strong></div>
      </div>
      ${
        kpis.latest72h?.conclusion
          ? `<div class="latest-note"><strong>最新复盘摘要（${kpis.latest72h.date}）：</strong><br/>${esc(kpis.latest72h.conclusion).slice(0, 190)}…</div>`
          : ""
      }`;
  }

  // ---------- Posts Tab ----------
  function initPostsControls() {
    ["#filter-search", "#filter-platform", "#filter-type", "#filter-version", "#filter-sort"].forEach((sel) => {
      $(sel).addEventListener("input", renderPosts);
      $(sel).addEventListener("change", renderPosts);
    });
    $$("#view-toggle .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.postView = btn.dataset.view;
        $$("#view-toggle .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
        renderPosts();
      });
    });
  }

  function getFilteredPosts() {
    const q = ($("#filter-search").value || "").trim().toLowerCase();
    const plat = $("#filter-platform").value;
    const type = $("#filter-type").value;
    const ver = $("#filter-version").value;
    const sort = $("#filter-sort").value;

    let list = DATA.posts.filter((p) => {
      if (plat !== "all" && p.platform !== plat) return false;
      if (type !== "all" && p.contentType !== type) return false;
      if (ver !== "all" && p.editorialVersion !== ver) return false;
      if (q) {
        const hay = [p.title, p.coverCopy, p.hashtags.join(" "), p.emotionTags.join(" "), p.philosophers.join(" "), p.date]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sort === "imp-desc") return (b.metrics?.totalImpressions || -1) - (a.metrics?.totalImpressions || -1);
      if (sort === "cmt-desc") return (b.metrics?.totalComments || -1) - (a.metrics?.totalComments || -1);
      if (sort === "read-desc") return (b.metrics?.totalReads || -1) - (a.metrics?.totalReads || -1);
      return b.date.localeCompare(a.date) || a.platform.localeCompare(b.platform);
    });
    return list;
  }

  function renderPosts() {
    const list = getFilteredPosts();
    $("#filter-summary").textContent = `显示 ${list.length} / ${DATA.posts.length} 条`;
    const container = $("#posts-container");

    if (!list.length) {
      container.innerHTML = `<div class="card" style="text-align:center;color:var(--text-muted);padding:40px;">没有匹配筛选条件的发布记录</div>`;
      return;
    }

    if (state.postView === "gallery") {
      container.innerHTML = `<div class="gallery-grid">${list
        .map((p) => {
          const m = p.metrics;
          const imgSrc = p.coverThumb || "./assets/cover-art.jpg";
          return `
          <article class="post-card" data-id="${esc(p.id)}">
            <div class="post-cover">
              <img src="${esc(imgSrc)}" alt="${esc(p.title)}" loading="lazy" onerror="this.src='./assets/cover-art.jpg'" />
              <div class="post-cover-badges">
                <span class="pill-float">${esc(p.platform)}</span>
                <span class="pill-float ${p.editorialVersion === "v4.0" ? "v4" : ""}">${p.editorialVersion === "v4.0" ? "v4.0 把关" : esc(p.publishStatus)}</span>
              </div>
            </div>
            <div class="post-body">
              <div class="post-date-row">
                <span>${esc(p.date)} · ${esc(p.contentType)}</span>
                <span>${p.wordCount ? `${fmt(p.wordCount)} 字` : ""}</span>
              </div>
              <h3 class="post-title">${esc(p.title)}</h3>
              <p class="post-copy">${esc(p.coverCopy || "—")}</p>
              <div class="post-metrics">
                <span>${m?.metricUnit === "观看" ? "观看" : m?.metricUnit === "知乎阅读" ? "阅读" : "展现"} <strong>${m ? fmt(m.totalImpressions) : "—"}</strong></span>
                <span>${m?.metricUnit === "观看" ? "分享" : m?.metricUnit === "知乎阅读" ? "赞同" : "阅读"} <strong>${m ? fmt(m?.metricUnit === "观看" ? (m.shares || 0) : m?.metricUnit === "知乎阅读" ? m.totalLikes : m.totalReads) : "—"}</strong></span>
                <span>评论 <strong class="${m?.totalComments >= 15 ? "accent-terra" : ""}">${m ? fmt(m.totalComments) : "—"}</strong></span>
              </div>
            </div>
          </article>`;
        })
        .join("")}</div>`;
    } else {
      container.innerHTML = `<div class="card table-wrap"><table class="data-table">
        <thead>
          <tr>
            <th>日期</th><th>平台</th><th>版本</th><th>标题</th><th>状态</th>
            <th class="num">展现</th><th class="num">阅读</th><th class="num">评论</th>
          </tr>
        </thead>
        <tbody>
          ${list
            .map((p) => {
              const m = p.metrics;
              return `
            <tr class="clickable" data-id="${esc(p.id)}">
              <td style="white-space:nowrap;font-variant-numeric:tabular-nums;">${esc(p.date)}</td>
              <td><span class="badge ${p.platform === "今日头条" ? "badge-amber" : p.platform === "知乎" ? "badge-jade" : "badge-muted"}">${esc(p.platform)}</span></td>
              <td><span class="badge ${p.editorialVersion === "v4.0" ? "badge-terra" : "badge-muted"}">${esc(p.editorialVersion)}</span></td>
              <td class="title-cell">${esc(p.title)}</td>
              <td>${esc(p.publishStatus)}</td>
              <td class="num">${m ? (m.metricUnit === "观看" ? `${fmt(m.totalReads)}观` : m.metricUnit === "知乎阅读" ? "—" : fmt(m.totalImpressions)) : "—"}</td>
              <td class="num">${m ? fmt(m.totalReads) : "—"}</td>
              <td class="num"><strong>${m ? fmt(m.totalComments) : "—"}</strong></td>
            </tr>`;
            })
            .join("")}
        </tbody>
      </table></div>`;
    }

    container.querySelectorAll("[data-id]").forEach((el) => {
      el.addEventListener("click", () => openDrawer(el.dataset.id));
    });
  }

  // ---------- Detail Drawer ----------
  function initDrawer() {
    $("#drawer-close").addEventListener("click", closeDrawer);
    $("#drawer-backdrop").addEventListener("click", closeDrawer);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeDrawer();
    });
  }

  function openDrawer(postId) {
    const p = DATA.posts.find((x) => x.id === postId);
    if (!p) return;
    $("#drawer-platform").textContent = `${p.platform} · ${p.date} · ${p.editorialVersion}`;
    const m = p.metrics;
    const metricsHtml = m
      ? m.metricUnit === "观看"
        ? `<div class="drawer-section">
          <h4>历史巡检数据（小红书归档）</h4>
          <div class="drawer-metrics-grid">
            <div class="dm-box"><strong>${fmt(m.totalReads)}</strong><span>观看</span></div>
            <div class="dm-box"><strong>${fmt(m.shares || 0)}</strong><span>主动分享</span></div>
            <div class="dm-box"><strong>${fmt(m.totalLikes)}</strong><span>点赞</span></div>
            <div class="dm-box"><strong>${fmt(m.totalComments)}</strong><span>评论</span></div>
          </div>
        </div>`
        : m.metricUnit === "知乎阅读"
          ? `<div class="drawer-section">
          <h4>专栏文章数据（知乎历史复盘）</h4>
          <div class="drawer-metrics-grid">
            <div class="dm-box"><strong>${fmt(m.totalReads)}</strong><span>阅读</span></div>
            <div class="dm-box"><strong>${fmt(m.totalLikes)}</strong><span>赞同</span></div>
            <div class="dm-box"><strong>${fmt(m.totalComments)}</strong><span>评论</span></div>
            <div class="dm-box"><strong>专栏</strong><span>发布形式</span></div>
          </div>
        </div>`
          : `<div class="drawer-section">
          <h4>汇总数据表现（长文 + 同日定制微头条）</h4>
          <div class="drawer-metrics-grid">
            <div class="dm-box"><strong>${fmt(m.totalImpressions)}</strong><span>总展现</span></div>
            <div class="dm-box"><strong>${fmt(m.totalReads)}</strong><span>总阅读</span></div>
            <div class="dm-box"><strong>${fmt(m.totalLikes)}</strong><span>总点赞</span></div>
            <div class="dm-box"><strong style="color:var(--terracotta)">${fmt(m.totalComments)}</strong><span>总评论</span></div>
          </div>
          ${m.long ? `<p style="font-size:12px;color:var(--text-muted);margin:8px 0 0;">长文：展现 ${fmt(m.long.impressions)} / 阅读 ${fmt(m.long.reads)} / CTR ${m.long.ctr}%</p>` : ""}
          ${m.micro ? `<p style="font-size:12px;color:var(--text-muted);margin:4px 0 0;">微头条：展现 ${fmt(m.micro.impressions)} / 阅读 ${fmt(m.micro.reads)} / 评论 ${m.micro.comments} / CTR ${m.micro.ctr}%</p>` : ""}
        </div>`
      : `<div class="drawer-section"><h4>数据反馈</h4><p style="font-size:12.5px;color:var(--text-muted);margin:0;">${p.platform === "今日头条" ? "尚未产生单篇精确快照（部分早期复盘仅记录区间基准，如 12-08 对比区间 693–788、12-15 区间 311–837）或刚发布待起量。" : "暂无对应单篇巡检快照（仅归档发布元数据与链接）。"}</p></div>`;

    const notesHtml = p.editorialNotes?.length
      ? `<div class="drawer-section"><h4>总编把关改造点 ${p.editorialScore ? `（自评 ${p.editorialScore}/10）` : ""}</h4><ul class="drawer-notes">${p.editorialNotes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></div>`
      : "";

    const tagsHtml = [...p.hashtags.map((t) => `<span class="mini-tag">#${esc(t)}</span>`), ...p.philosophers.map((t) => `<span class="mini-tag phil">${esc(t)}</span>`), ...p.emotionTags.map((t) => `<span class="mini-tag">${esc(t)}</span>`)].join("");

    $("#drawer-body").innerHTML = `
      <img class="drawer-cover" src="${esc(p.coverThumb || "./assets/cover-art.jpg")}" alt="${esc(p.title)}" onerror="this.src='./assets/cover-art.jpg'" />
      <h3 class="drawer-title">${esc(p.title)}</h3>
      ${p.coverCopy ? `<p class="drawer-copy">“${esc(p.coverCopy)}”</p>` : ""}
      ${metricsHtml}
      ${notesHtml}
      <div class="drawer-section">
        <h4>标签与思想坐标</h4>
        <div class="tag-row">${tagsHtml || '<span style="font-size:12px;color:var(--text-muted);">无标签</span>'}</div>
      </div>
      <div class="drawer-section">
        <h4>关联档案</h4>
        <p style="font-size:12px;color:var(--text-muted);margin:0;">
          发布状态：<b>${esc(p.publishStatus)}</b> ｜ 巡检状态：<b>${esc(p.engagementStatus)}</b>${p.wordCount ? ` ｜ 约 ${fmt(p.wordCount)} 字` : ""}
        </p>
        ${p.linkedMaterials.length ? `<p style="font-size:12px;color:var(--text-muted);margin:6px 0 0;">关联素材：${p.linkedMaterials.map((x) => esc(x)).join("、")}</p>` : ""}
      </div>
      ${p.url ? `<a class="btn-primary" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">前往 ${esc(p.platform)} 查看原文 ↗</a>` : ""}
    `;
    $("#drawer-backdrop").hidden = false;
    $("#detail-drawer").classList.add("open");
    $("#detail-drawer").setAttribute("aria-hidden", "false");
  }

  function closeDrawer() {
    $("#drawer-backdrop").hidden = true;
    $("#detail-drawer").classList.remove("open");
    $("#detail-drawer").setAttribute("aria-hidden", "true");
  }

  // ---------- Analytics Tab ----------
  function renderAnalytics() {
    const fc = DATA.kpis.formatComparison;
    const maxAvgImp = Math.max(fc.micro.avgImpressions, fc.long.avgImpressions, 1);
    const maxCtr = Math.max(fc.micro.ctr, fc.long.ctr, 0.1);
    const maxCmt = Math.max(fc.micro.avgComments, fc.long.avgComments, 1);

    $("#format-compare-box").innerHTML = `
      <div class="compare-cards">
        <div class="cmp-box">
          <h3><span>定制微头条</span><span class="badge badge-amber">${fc.micro.count} 篇</span></h3>
          <div class="cmp-stat-row"><span>累计展现</span><strong>${fmt(fc.micro.impressions)}</strong></div>
          <div class="cmp-stat-row"><span>累计阅读</span><strong>${fmt(fc.micro.reads)}</strong></div>
          <div class="cmp-stat-row"><span>累计评论</span><strong class="accent-terra">${fmt(fc.micro.comments)}</strong></div>
          <div class="cmp-stat-row"><span>综合 CTR</span><strong class="accent-amber">${fc.micro.ctr}%</strong></div>
        </div>
        <div class="cmp-box">
          <h3><span>深度长文</span><span class="badge badge-jade">${fc.long.count} 篇</span></h3>
          <div class="cmp-stat-row"><span>累计展现</span><strong>${fmt(fc.long.impressions)}</strong></div>
          <div class="cmp-stat-row"><span>累计阅读</span><strong>${fmt(fc.long.reads)}</strong></div>
          <div class="cmp-stat-row"><span>累计评论</span><strong>${fmt(fc.long.comments)}</strong></div>
          <div class="cmp-stat-row"><span>综合 CTR</span><strong>${fc.long.ctr}%</strong></div>
        </div>
      </div>
      <div class="bar-row">
        <div class="bar-label-line"><span>篇均展现</span><span>微头条 ${fmt(fc.micro.avgImpressions)} vs 长文 ${fmt(fc.long.avgImpressions)}</span></div>
        <div class="bar-dual">
          <div class="bar-track"><div class="bar-fill amber" style="width:${(fc.micro.avgImpressions / maxAvgImp) * 100}%"></div></div>
          <div class="bar-track"><div class="bar-fill jade" style="width:${(fc.long.avgImpressions / maxAvgImp) * 100}%"></div></div>
        </div>
      </div>
      <div class="bar-row">
        <div class="bar-label-line"><span>综合 CTR</span><span>微头条 ${fc.micro.ctr}% vs 长文 ${fc.long.ctr}%</span></div>
        <div class="bar-dual">
          <div class="bar-track"><div class="bar-fill amber" style="width:${(fc.micro.ctr / maxCtr) * 100}%"></div></div>
          <div class="bar-track"><div class="bar-fill jade" style="width:${(fc.long.ctr / maxCtr) * 100}%"></div></div>
        </div>
      </div>
      <div class="bar-row" style="margin-bottom:0;">
        <div class="bar-label-line"><span>篇均评论</span><span>微头条 ${fc.micro.avgComments} vs 长文 ${fc.long.avgComments}</span></div>
        <div class="bar-dual">
          <div class="bar-track"><div class="bar-fill terra" style="width:${(fc.micro.avgComments / maxCmt) * 100}%"></div></div>
          <div class="bar-track"><div class="bar-fill jade" style="width:${Math.max(1, (fc.long.avgComments / maxCmt) * 100)}%"></div></div>
        </div>
      </div>
    `;

    // A/B cards
    const ab = DATA.kpis.abComparison;
    $("#ab-compare-box").innerHTML = `
      <div class="ab-card">
        <div class="ab-card-title">v3.x 定制微头条（${ab.v3Micro.count} 篇已起量）</div>
        <div class="ab-card-val">${ab.v3Micro.avgComments} 评</div>
        <div class="ab-card-sub">均展 ${fmt(ab.v3Micro.avgImpressions)} · 均阅 ${ab.v3Micro.avgReads}</div>
      </div>
      <div class="ab-card v4">
        <div class="ab-card-title">v4.0 定制微头条（${ab.v4Micro.count} 篇爬坡中）</div>
        <div class="ab-card-val" style="color:var(--amber)">${ab.v4Micro.avgComments} 评</div>
        <div class="ab-card-sub">均展 ${fmt(ab.v4Micro.avgImpressions)} · 均阅 ${ab.v4Micro.avgReads}</div>
      </div>
      <div class="ab-card">
        <div class="ab-card-title">v3.x 深度长文（${ab.v3Long.count} 篇已归档）</div>
        <div class="ab-card-val">${fmt(ab.v3Long.avgImpressions)}</div>
        <div class="ab-card-sub">均展 · 均阅 ${ab.v3Long.avgReads}</div>
      </div>
      <div class="ab-card v4">
        <div class="ab-card-title">v4.0 深度长文（${ab.v4Long.count} 篇爬坡中）</div>
        <div class="ab-card-val" style="color:var(--amber)">${fmt(ab.v4Long.avgImpressions)}</div>
        <div class="ab-card-sub">均展 · 均阅 ${ab.v4Long.avgReads}（含初发未满72h）</div>
      </div>`;

    renderTrackedWorksTable();
    $$("#work-sort-switch .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.workSort = btn.dataset.sort;
        $$("#work-sort-switch .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
        renderTrackedWorksTable();
      });
    });

    // Reviews Accordion
    $("#reviews-timeline").innerHTML = DATA.reviews
      .map(
        (r, idx) => `
      <div class="review-item ${idx === 0 ? "open" : ""}">
        <button class="review-head" type="button">
          <span class="review-date">${esc(r.date)}</span>
          <span class="review-summary-text">${esc(r.title)}</span>
          <span class="review-pills">
            <span>展 ${fmt(r.impressions)}</span>
            <span>赞 ${fmt(r.likes)}</span>
            <span style="color:var(--terracotta);font-weight:700;">评 ${fmt(r.comments)}</span>
          </span>
        </button>
        <div class="review-body">
          <p><strong>复盘结论：</strong>${esc(r.conclusion || "暂无结论")}</p>
          ${r.actions?.length ? `<div><strong style="font-size:12px;color:var(--amber);">下期优化动作：</strong><ul class="action-list">${r.actions.map((a) => `<li>${esc(a)}</li>`).join("")}</ul></div>` : ""}
        </div>
      </div>`
      )
      .join("");

    $$(".review-head").forEach((h) => {
      h.addEventListener("click", () => h.parentElement.classList.toggle("open"));
    });
  }

  function renderTrackedWorksTable() {
    const list = [...DATA.trackedWorks].sort((a, b) => {
      if (state.workSort === "comments") return b.comments - a.comments || b.impressions - a.impressions;
      if (state.workSort === "ctr") return b.ctr - a.ctr || b.impressions - a.impressions;
      if (state.workSort === "date") return b.publishDate.localeCompare(a.publishDate);
      return b.impressions - a.impressions;
    });

    $("#tracked-works-table").innerHTML = `<table class="data-table">
      <thead>
        <tr>
          <th>发布日期</th><th>类型</th><th>作品标题 / 摘要</th>
          <th class="num">展现</th><th class="num">阅读</th><th class="num">CTR</th><th class="num">赞</th><th class="num">评</th>
        </tr>
      </thead>
      <tbody>
        ${list
          .map(
            (w) => `
          <tr>
            <td style="white-space:nowrap;font-variant-numeric:tabular-nums;">${esc(w.publishDate)}</td>
            <td><span class="badge ${w.workType === "定制微头条" ? "badge-amber" : "badge-jade"}">${esc(w.workType)}</span></td>
            <td class="title-cell">${w.url ? `<a href="${esc(w.url)}" target="_blank" rel="noopener noreferrer">${esc(w.title)} ↗</a>` : esc(w.title)}</td>
            <td class="num">${fmt(w.impressions)}</td>
            <td class="num">${fmt(w.reads)}</td>
            <td class="num">${w.ctr}%</td>
            <td class="num">${fmt(w.likes)}</td>
            <td class="num"><strong class="${w.comments >= 15 ? "accent-terra" : ""}">${fmt(w.comments)}</strong></td>
          </tr>`
          )
          .join("")}
      </tbody>
    </table>`;
  }

  // ---------- Materials & Themes Tab ----------
  function renderMaterialsTab() {
    $$("#phil-filter .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.philGroup = btn.dataset.group;
        $$("#phil-filter .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
        renderPhilosophers();
      });
    });
    renderPhilosophers();

    // Sources strip
    const srcCounts = DATA.materials.reduce((acc, m) => {
      acc[m.sourceType] = (acc[m.sourceType] || 0) + 1;
      return acc;
    }, {});
    $("#source-breakdown").innerHTML = Object.entries(srcCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name, cnt]) => `<div class="source-chip"><strong>${cnt}</strong><span>${esc(name)}</span></div>`)
      .join("");

    // Emotions cloud
    $("#emotion-cloud").innerHTML = DATA.emotions
      .slice(0, 32)
      .map((e) => {
        const cls = e.count >= 4 ? "hot" : e.count >= 2 ? "warm" : "";
        return `<span class="emo-tag ${cls}">${esc(e.name)}<small>${e.count}</small></span>`;
      })
      .join("");

    $("#mat-total-label").textContent = DATA.materials.length;
    $("#mat-source-filter").addEventListener("change", renderMaterialsGrid);
    $("#mat-search").addEventListener("input", renderMaterialsGrid);
    renderMaterialsGrid();
  }

  function renderPhilosophers() {
    const list = DATA.philosophers.filter((p) => state.philGroup === "all" || p.group === state.philGroup);
    const max = Math.max(...list.map((p) => p.count), 1);
    const colorMap = { "西哲": "var(--amber)", "儒道": "var(--jade)", "佛学": "var(--terracotta)" };

    $("#chart-philosophers").innerHTML = list
      .map(
        (p) => `
      <div class="phil-row">
        <span class="phil-name" title="${esc(p.name)}">${esc(p.name)}</span>
        <div class="bar-track"><div class="bar-fill" style="width:${(p.count / max) * 100}%;background:${colorMap[p.group] || "var(--amber)"}"></div></div>
        <span class="phil-count">${p.group} · ${p.count}次</span>
      </div>`
      )
      .join("");
  }

  function renderMaterialsGrid() {
    const src = $("#mat-source-filter").value;
    const q = ($("#mat-search").value || "").trim().toLowerCase();
    const list = DATA.materials.filter((m) => {
      if (src !== "all" && m.sourceType !== src) return false;
      if (q) {
        const hay = [m.title, m.theme, m.summary, m.emotionTags.join(" "), m.philosophers.join(" ")].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    $("#materials-grid").innerHTML = list
      .slice(0, 24)
      .map(
        (m) => `
      <article class="mat-card">
        <div class="mat-top">
          <span>${esc(m.date)} · ${esc(m.sourceType)}</span>
          <span class="badge ${m.status === "已选题" ? "badge-jade" : "badge-muted"}" style="padding:1px 8px;font-size:10.5px;">${esc(m.status)}</span>
        </div>
        <h3 class="mat-title">${esc(m.title)}</h3>
        <p class="mat-summary">${esc(m.summary || m.theme || "—")}</p>
        <div class="tag-row">
          ${m.philosophers.slice(0, 3).map((p) => `<span class="mini-tag phil">${esc(p)}</span>`).join("")}
          ${m.emotionTags.slice(0, 4).map((t) => `<span class="mini-tag">${esc(t)}</span>`).join("")}
        </div>
      </article>`
      )
      .join("");
  }

  // ---------- Growth Tab ----------
  function renderGrowthTab() {
    $("#milestones-timeline").innerHTML = DATA.milestones
      .map(
        (m) => `
      <div class="tl-item">
        <span class="tl-dot"></span>
        <div class="tl-date"><span>${esc(m.date)}</span><span class="badge badge-amber" style="padding:1px 7px;font-size:10px;">${esc(m.tag)}</span></div>
        <h3 class="tl-title">${esc(m.title)}</h3>
        <p class="tl-detail">${esc(m.detail)}</p>
      </div>`
      )
      .join("");
  }

  // ---------- CSV Export ----------
  function initExport() {
    $("#btn-export-csv").addEventListener("click", () => {
      const headers = ["发布日期", "平台", "类型", "版本", "标题", "发布状态", "总展现", "总阅读", "总点赞", "总评论", "公开链接"];
      const rows = DATA.posts.map((p) => [
        p.date,
        p.platform,
        p.contentType,
        p.editorialVersion,
        p.title,
        p.publishStatus,
        p.metrics?.totalImpressions ?? "",
        p.metrics?.totalReads ?? "",
        p.metrics?.totalLikes ?? "",
        p.metrics?.totalComments ?? "",
        p.url,
      ]);
      const csv = "\uFEFF" + [headers, ...rows].map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `yicai-space-dashboard-${DATA.meta.dateRange.end}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
    });
  }

  // ---------- Boot ----------
  async function boot() {
    initTheme();
    initTabs();
    initDrawer();
    initExport();

    try {
      const res = await fetch("./data/dashboard.json", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      DATA = await res.json();
    } catch (err) {
      document.querySelector(".main-content").innerHTML = `<div class="card" style="padding:36px;text-align:center;">
        <h2 style="font-family:var(--font-serif);margin-top:0;">未能加载 data/dashboard.json</h2>
        <p style="color:var(--text-muted);">请通过本地服务（<code>npm run serve</code>）或 GitHub Pages 访问此看板（${esc(err.message)}）。</p>
      </div>`;
      return;
    }

    renderHero();
    renderOverview();
    initPostsControls();
    renderPosts();
    renderAnalytics();
    renderMaterialsTab();
    renderGrowthTab();
  }

  boot();
})();
