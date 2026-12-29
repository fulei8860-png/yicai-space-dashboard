/**
 * 异彩空间 · 零依赖原生 SVG 数据可视化模块
 * 支持悬停 Tooltip、响应式缩放、深浅双主题色彩变量
 */
(function (global) {
  const SVG_NS = "http://www.w3.org/2000/svg";

  function el(tag, attrs = {}, parent = null) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, String(v));
    }
    if (parent) parent.appendChild(node);
    return node;
  }

  function fmt(n) {
    return Number(n || 0).toLocaleString("en-US");
  }

  function showTip(evt, html) {
    const tip = document.getElementById("chart-tooltip");
    if (!tip) return;
    tip.innerHTML = html;
    tip.hidden = false;
    const x = Math.min(window.innerWidth - 295, evt.clientX + 14);
    const y = Math.min(window.innerHeight - 130, evt.clientY + 14);
    tip.style.left = `${Math.max(8, x)}px`;
    tip.style.top = `${Math.max(8, y)}px`;
  }

  function hideTip() {
    const tip = document.getElementById("chart-tooltip");
    if (tip) tip.hidden = true;
  }

  /**
   * 1. 每日复盘展现量 & 评论数双轴折线面积图
   */
  function renderTrendChart(container, data) {
    container.innerHTML = "";
    if (!data || !data.length) {
      container.innerHTML = `<div style="color:var(--text-muted);padding:40px;text-align:center;">暂无趋势数据</div>`;
      return;
    }

    const W = 720, H = 270;
    const pad = { top: 24, right: 44, bottom: 38, left: 54 };
    const cw = W - pad.left - pad.right;
    const ch = H - pad.top - pad.bottom;

    const svg = el("svg", {
      viewBox: `0 0 ${W} ${H}`,
      width: "100%",
      style: "display:block;overflow:visible;",
    });

    const defs = el("defs", {}, svg);
    const grad = el("linearGradient", { id: "trendArea", x1: "0%", y1: "0%", x2: "0%", y2: "100%" }, defs);
    el("stop", { offset: "0%", "stop-color": "#d99b4e", "stop-opacity": "0.34" }, grad);
    el("stop", { offset: "100%", "stop-color": "#d99b4e", "stop-opacity": "0.02" }, grad);

    const maxImp = Math.max(...data.map((d) => d.impressions), 100);
    const niceMaxImp = Math.ceil(maxImp / 1000) * 1000;
    const maxCmt = Math.max(...data.map((d) => d.comments), 10);
    const niceMaxCmt = Math.ceil(maxCmt / 10) * 10;

    // Gridlines
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (ch / 4) * i;
      el("line", {
        x1: pad.left,
        y1: y,
        x2: W - pad.right,
        y2: y,
        stroke: "var(--border)",
        "stroke-dasharray": i === 4 ? "0" : "3 4",
      }, svg);
      const val = Math.round(niceMaxImp * (1 - i / 4));
      const lbl = el("text", {
        x: pad.left - 8,
        y: y + 4,
        "text-anchor": "end",
        fill: "var(--text-muted)",
        "font-size": "10.5",
      }, svg);
      lbl.textContent = val >= 1000 ? `${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k` : val;

      const cval = Math.round(niceMaxCmt * (1 - i / 4));
      const clbl = el("text", {
        x: W - pad.right + 8,
        y: y + 4,
        "text-anchor": "start",
        fill: "var(--jade)",
        "font-size": "10",
      }, svg);
      clbl.textContent = `${cval}评`;
    }

    const xAt = (i) => pad.left + (data.length > 1 ? (i / (data.length - 1)) * cw : cw / 2);
    const yImp = (v) => pad.top + ch - (v / niceMaxImp) * ch;
    const yCmt = (v) => pad.top + ch - (v / niceMaxCmt) * ch;

    // Comment bars (subtle jade background bars)
    const barW = Math.max(8, Math.min(20, cw / Math.max(data.length, 1) * 0.42));
    data.forEach((d, i) => {
      const x = xAt(i) - barW / 2;
      const y = yCmt(d.comments);
      const h = Math.max(0, pad.top + ch - y);
      el("rect", {
        x, y, width: barW, height: h,
        rx: 3,
        fill: "var(--jade)",
        opacity: "0.28",
      }, svg);
    });

    // Impressions area + line
    const impPts = data.map((d, i) => [xAt(i), yImp(d.impressions)]);
    const lineD = impPts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    const areaD = `${lineD} L${impPts[impPts.length - 1][0].toFixed(1)},${pad.top + ch} L${impPts[0][0].toFixed(1)},${pad.top + ch} Z`;
    el("path", { d: areaD, fill: "url(#trendArea)" }, svg);
    el("path", { d: lineD, fill: "none", stroke: "var(--amber)", "stroke-width": "2.6", "stroke-linecap": "round", "stroke-linejoin": "round" }, svg);

    // X labels + interactive hover bands
    const step = data.length > 10 ? 2 : 1;
    data.forEach((d, i) => {
      const x = xAt(i);
      const y = yImp(d.impressions);

      if (i % step === 0 || i === data.length - 1) {
        const tx = el("text", {
          x,
          y: H - 14,
          "text-anchor": "middle",
          fill: "var(--text-muted)",
          "font-size": "10.5",
        }, svg);
        tx.textContent = d.date.slice(5);
      }

      el("circle", {
        cx: x, cy: y,
        r: i === data.length - 1 ? 5 : 3.5,
        fill: "var(--amber)",
        stroke: "var(--bg-elev)",
        "stroke-width": "2",
      }, svg);

      // Transparent hover hit area
      const hitW = cw / Math.max(data.length, 1);
      const hit = el("rect", {
        x: x - hitW / 2,
        y: pad.top,
        width: hitW,
        height: ch,
        fill: "transparent",
        style: "cursor:pointer;",
      }, svg);
      hit.addEventListener("mousemove", (evt) => {
        showTip(
          evt,
          `<strong>${d.date} · ${d.platform}</strong>
          展现量：<b>${fmt(d.impressions)}</b><br/>
          表格阅读：<b>${fmt(d.reads)}</b> ｜ 点赞：<b>${fmt(d.likes)}</b><br/>
          评论互动：<b>${fmt(d.comments)}</b>`
        );
      });
      hit.addEventListener("mouseleave", hideTip);
    });

    // Top mini legend
    const lg = el("g", { transform: `translate(${pad.left}, 10)` }, svg);
    el("line", { x1: 0, y1: 0, x2: 16, y2: 0, stroke: "var(--amber)", "stroke-width": "2.6" }, lg);
    const l1 = el("text", { x: 22, y: 4, fill: "var(--text-muted)", "font-size": "11" }, lg);
    l1.textContent = "复盘窗口展现量（左轴）";
    el("rect", { x: 162, y: -5, width: 12, height: 9, rx: 2, fill: "var(--jade)", opacity: "0.45" }, lg);
    const l2 = el("text", { x: 180, y: 4, fill: "var(--text-muted)", "font-size": "11" }, lg);
    l2.textContent = "评论数（右轴）";

    container.appendChild(svg);
  }

  /**
   * 2. 平台矩阵占比环形图
   */
  function renderDonutChart(container, breakdown) {
    container.innerHTML = "";
    const entries = Object.entries(breakdown || {}).sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((s, [, v]) => s + v, 0);
    if (!total) return;

    const palette = {
      "今日头条": "#d99b4e",
      "知乎": "#5b9a8b",
      "小红书": "#d46f56",
    };

    const size = 186, r = 68, cx = size / 2, cy = size / 2;
    const circ = 2 * Math.PI * r;
    const svg = el("svg", { viewBox: `0 0 ${size} ${size}`, width: size, height: size });

    let offset = 0;
    entries.forEach(([name, count]) => {
      const frac = count / total;
      const dash = frac * circ;
      const seg = el("circle", {
        cx, cy, r,
        fill: "none",
        stroke: palette[name] || "#6e8bb5",
        "stroke-width": "20",
        "stroke-dasharray": `${Math.max(2, dash - 2)} ${circ}`,
        "stroke-dashoffset": -offset,
        transform: `rotate(-90 ${cx} ${cy})`,
        style: "cursor:pointer;transition:opacity 0.2s;",
      }, svg);
      seg.addEventListener("mousemove", (evt) => {
        showTip(evt, `<strong>${name}</strong>归档终稿：<b>${count} 篇</b>（${(frac * 100).toFixed(1)}%）`);
      });
      seg.addEventListener("mouseleave", hideTip);
      offset += dash;
    });

    const t1 = el("text", { x: cx, y: cy - 3, "text-anchor": "middle", fill: "var(--text)", "font-family": "Georgia, serif", "font-size": "28", "font-weight": "700" }, svg);
    t1.textContent = total;
    const t2 = el("text", { x: cx, y: cy + 17, "text-anchor": "middle", fill: "var(--text-muted)", "font-size": "11" }, svg);
    t2.textContent = "归档总终稿";

    container.appendChild(svg);
  }

  /**
   * 3. 展现 × 评论爆款象限散点图
   */
  function renderScatterChart(container, works) {
    container.innerHTML = "";
    const active = (works || []).filter((w) => w.impressions > 0);
    if (!active.length) {
      container.innerHTML = `<div style="color:var(--text-muted);padding:40px;text-align:center;">暂无作品数据</div>`;
      return;
    }

    const W = 540, H = 290;
    const pad = { top: 24, right: 24, bottom: 38, left: 50 };
    const cw = W - pad.left - pad.right;
    const ch = H - pad.top - pad.bottom;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", style: "display:block;overflow:visible;" });

    const rawMaxX = Math.max(...active.map((w) => w.impressions), 1000);
    const maxX = Math.ceil(rawMaxX / 1000) * 1000;
    const rawMaxY = Math.max(...active.map((w) => w.comments), 10);
    const maxY = Math.ceil(rawMaxY / 10) * 10;

    const xAt = (v) => pad.left + (v / maxX) * cw;
    const yAt = (v) => pad.top + ch - (v / maxY) * ch;

    // Quadrant median dashed guides
    const avgX = active.reduce((s, w) => s + w.impressions, 0) / active.length;
    el("line", { x1: xAt(avgX), y1: pad.top, x2: xAt(avgX), y2: pad.top + ch, stroke: "var(--border)", "stroke-dasharray": "4 4" }, svg);
    const qLbl = el("text", { x: W - pad.right - 4, y: pad.top + 14, "text-anchor": "end", fill: "var(--amber)", "font-size": "10.5", opacity: "0.8" }, svg);
    qLbl.textContent = "高展现 · 强共鸣爆款区";

    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (ch / 4) * i;
      el("line", { x1: pad.left, y1: y, x2: W - pad.right, y2: y, stroke: "var(--border)", "stroke-dasharray": i === 4 ? "0" : "2 4" }, svg);
      const yl = el("text", { x: pad.left - 8, y: y + 4, "text-anchor": "end", fill: "var(--text-muted)", "font-size": "10" }, svg);
      yl.textContent = Math.round(maxY * (1 - i / 4));

      const x = pad.left + (cw / 4) * i;
      const xv = Math.round((maxX / 4) * i);
      const xl = el("text", { x, y: H - 14, "text-anchor": "middle", fill: "var(--text-muted)", "font-size": "10" }, svg);
      xl.textContent = xv >= 1000 ? `${(xv / 1000).toFixed(xv % 1000 === 0 ? 0 : 1)}k` : xv;
    }

    const axX = el("text", { x: pad.left + cw / 2, y: H - 1, "text-anchor": "middle", fill: "var(--text-muted)", "font-size": "10" }, svg);
    axX.textContent = "展现量";

    const placedLabels = [];
    active.forEach((w) => {
      const isMicro = w.workType === "定制微头条";
      const r = Math.max(5.5, Math.min(18, 5 + Math.sqrt(w.reads || 0) * 2.1));
      const cx = xAt(w.impressions);
      const cy = yAt(w.comments);
      const c = el("circle", {
        cx,
        cy,
        r,
        fill: isMicro ? "var(--amber)" : "var(--jade)",
        "fill-opacity": isMicro ? "0.78" : "0.72",
        stroke: "var(--bg-elev)",
        "stroke-width": "1.6",
        style: "cursor:pointer;",
      }, svg);

      c.addEventListener("mousemove", (evt) => {
        showTip(
          evt,
          `<strong>${w.publishDate} · ${w.workType}</strong>
          ${w.title}<br/>
          展现：<b>${fmt(w.impressions)}</b> ｜ 阅读：<b>${fmt(w.reads)}</b><br/>
          评论：<b>${fmt(w.comments)}</b> ｜ CTR：<b>${w.ctr}%</b>`
        );
      });
      c.addEventListener("mouseleave", hideTip);

      // Label top outliers with smart collision avoidance
      if (w.comments >= 18 || w.impressions >= 3000) {
        let lx = cx;
        let ly = cy - r - 6;
        let anchor = "middle";
        const collides = placedLabels.some((p) => Math.abs(p.x - lx) < 68 && Math.abs(p.y - ly) < 15);
        if (collides) {
          // Place below if colliding above
          ly = cy + r + 13;
          if (placedLabels.some((p) => Math.abs(p.x - lx) < 68 && Math.abs(p.y - ly) < 15)) {
            lx = cx - r - 6;
            ly = cy + 4;
            anchor = "end";
          }
        }
        placedLabels.push({ x: lx, y: ly });
        const lbl = el("text", {
          x: lx,
          y: ly,
          "text-anchor": anchor,
          fill: "var(--text-soft)",
          "font-size": "10",
        }, svg);
        lbl.textContent = `${w.publishDate.slice(5)} (${w.comments}评)`;
      }
    });

    container.appendChild(svg);
  }

  global.YicaiCharts = { renderTrendChart, renderDonutChart, renderScatterChart, showTip, hideTip };
})(window);
