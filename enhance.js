/* ============================================================
   DeepSeek Harness 桌面版 · 外观插件(设置集成版)
   ------------------------------------------------------------
   在「设置」界面注册一个「外观」导航项:
   上传背景照片 + 调节透明度 + 选择展示范围(水平/垂直位置) + 一键移除,
   设置持久化。通过 window.dshAppearance(preload)与主进程 IPC 通信。
   ============================================================ */
(function () {
  "use strict";
  if (window.__DSH_APPEARANCE__) return;
  window.__DSH_APPEARANCE__ = true;

  var api = window.dshAppearance;
  if (!api || typeof api.load !== "function") return; // 仅桌面版生效

  /* ---------- 样式 ---------- */
  var style = document.createElement("style");
  style.textContent = [
    "/* DSH 外观插件(设置集成) */",
    "#dsm-wallpaper{position:fixed;inset:0;z-index:0;pointer-events:none;overflow:hidden}",
    "#dsm-wallpaper img{width:100%;height:100%;object-fit:cover;display:block}",
    "body[data-dsh-wallpaper='1']{background:#0b1220}",
    ".dsm-appearance-section{max-width:640px;display:flex;flex-direction:column;gap:18px}",
    ".dsm-appearance-section .dsm-card{border-radius:16px;padding:18px;",
    "border:1px solid var(--dsw-alias-border-l2,#e4e4e8);",
    "background:color-mix(in srgb, var(--dsw-alias-bg-layer-1,#fff) 88%, transparent);",
    "box-shadow:0 2px 8px rgba(0,0,0,.05)}",
    ".dsm-appearance-section .dsm-card-title{font-size:14px;font-weight:600;",
    "color:var(--dsw-alias-label-primary);margin-bottom:12px}",
    ".dsm-appearance-section .dsm-preview{position:relative;width:100%;height:150px;border-radius:12px;overflow:hidden;",
    "background:rgba(127,127,127,.12);border:1px solid var(--dsw-alias-border-l2,#e4e4e8)}",
    ".dsm-appearance-section .dsm-preview img{width:100%;height:100%;object-fit:cover;display:block}",
    ".dsm-appearance-section .dsm-preview .dsm-empty{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;",
    "font-size:13px;color:var(--dsw-alias-label-secondary)}",
    ".dsm-appearance-section .dsm-row{display:flex;align-items:center;gap:12px;margin-top:14px}",
    ".dsm-appearance-section .dsm-row label{flex:none;width:48px;font-size:13px;color:var(--dsw-alias-label-secondary)}",
    ".dsm-appearance-section .dsm-subtitle{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary);margin-top:16px}",
    ".dsm-appearance-section input[type=range]:disabled{opacity:.35;cursor:not-allowed}",
    ".dsm-appearance-section input[type=range]{flex:1;-webkit-appearance:none;appearance:none;height:4px;border-radius:2px;",
    "background:var(--dsw-alias-border-l2,#d9d9de);outline:none;cursor:pointer}",
    ".dsm-appearance-section input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:20px;height:20px;border-radius:50%;",
    "background:var(--dsw-alias-brand-primary,#4d6bfe);box-shadow:0 2px 6px rgba(0,0,0,.25);cursor:pointer}",
    ".dsm-appearance-section .dsm-val{flex:none;width:40px;text-align:right;font-size:12px;",
    "color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}",
    ".dsm-appearance-section .dsm-actions{display:flex;gap:10px;margin-top:16px}",
    ".dsm-appearance-section .dsm-btn{flex:none;border:none;border-radius:10px;padding:9px 18px;font-size:13px;font-weight:600;",
    "cursor:pointer;transition:opacity .15s ease,transform .12s ease}",
    ".dsm-appearance-section .dsm-btn:active{transform:scale(.97)}",
    ".dsm-appearance-section .dsm-btn-primary{background:var(--dsw-alias-brand-primary,#4d6bfe);color:#fff}",
    ".dsm-appearance-section .dsm-btn-ghost{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));",
    "color:var(--dsw-alias-label-primary)}",
    ".dsm-appearance-section .dsm-btn-danger{background:color-mix(in srgb, var(--dsw-alias-state-error-primary,#ff3b30) 14%, transparent);",
    "color:var(--dsw-alias-state-error-primary,#ff3b30)}"
  ].join("\n");
  document.head.appendChild(style);

  /* ---------- 壁纸层 ---------- */
  function wallpaper() {
    var el = document.getElementById("dsm-wallpaper");
    if (!el) {
      el = document.createElement("div");
      el.id = "dsm-wallpaper";
      document.documentElement.appendChild(el);
    }
    return el;
  }

  function apply(background, opacity, posX, posY) {
    var el = wallpaper();
    var img = el.querySelector("img");
    if (background) {
      if (!img) {
        img = document.createElement("img");
        el.appendChild(img);
      }
      if (img.src !== background) img.src = background;
      img.style.objectPosition = (posX == null ? 50 : posX) + "% " + (posY == null ? 50 : posY) + "%";
      el.style.opacity = String(Math.max(0, Math.min(100, opacity)) / 100);
      document.body.setAttribute("data-dsh-wallpaper", "1");
    } else {
      if (img) img.remove();
      el.style.opacity = "0";
      document.body.removeAttribute("data-dsh-wallpaper");
    }
  }

  /* ---------- 设置内容区 UI ---------- */
  var current = { background: null, opacity: 30, posX: 50, posY: 50 };

  function buildSection() {
    var root = document.createElement("div");
    root.className = "dsm-appearance-section";

    var card = document.createElement("div");
    card.className = "dsm-card";

    var title = document.createElement("div");
    title.className = "dsm-card-title";
    title.textContent = "背景照片与透明度";

    var preview = document.createElement("div");
    preview.className = "dsm-preview";
    var img = document.createElement("img");
    img.style.display = "none";
    var empty = document.createElement("div");
    empty.className = "dsm-empty";
    empty.textContent = "暂无背景照片";
    preview.appendChild(img);
    preview.appendChild(empty);

    var row = document.createElement("div");
    row.className = "dsm-row";
    var label = document.createElement("label");
    label.textContent = "透明度";
    var slider = document.createElement("input");
    slider.type = "range";
    slider.min = "0"; slider.max = "100"; slider.step = "1";
    var val = document.createElement("span");
    val.className = "dsm-val";
    row.appendChild(label);
    row.appendChild(slider);
    row.appendChild(val);

    // 展示范围:控制照片在壁纸层中的可见区域(object-position)
    var rangeTitle = document.createElement("div");
    rangeTitle.className = "dsm-subtitle";
    rangeTitle.textContent = "展示范围";
    function makeRange(labelText) {
      var r = document.createElement("div");
      r.className = "dsm-row";
      var l = document.createElement("label");
      l.textContent = labelText;
      var s = document.createElement("input");
      s.type = "range";
      s.min = "0"; s.max = "100"; s.step = "1";
      var v = document.createElement("span");
      v.className = "dsm-val";
      r.appendChild(l);
      r.appendChild(s);
      r.appendChild(v);
      return { row: r, slider: s, val: v };
    }
    var posXRange = makeRange("水平");
    var posYRange = makeRange("垂直");

    var actions = document.createElement("div");
    actions.className = "dsm-actions";
    var chooseBtn = document.createElement("button");
    chooseBtn.className = "dsm-btn dsm-btn-primary";
    chooseBtn.textContent = "选择照片";
    var removeBtn = document.createElement("button");
    removeBtn.className = "dsm-btn dsm-btn-danger";
    removeBtn.textContent = "移除";
    actions.appendChild(chooseBtn);
    actions.appendChild(removeBtn);

    card.appendChild(title);
    card.appendChild(preview);
    card.appendChild(row);
    card.appendChild(rangeTitle);
    card.appendChild(posXRange.row);
    card.appendChild(posYRange.row);
    card.appendChild(actions);
    root.appendChild(card);

    function refresh() {
      if (current.background) {
        img.src = current.background;
        img.style.display = "block";
        img.style.opacity = String(current.opacity / 100);
        img.style.objectPosition = current.posX + "% " + current.posY + "%";
        empty.style.display = "none";
      } else {
        img.style.display = "none";
        empty.style.display = "flex";
      }
      slider.value = String(current.opacity);
      val.textContent = current.opacity + "%";
      posXRange.slider.value = String(current.posX);
      posXRange.val.textContent = current.posX + "%";
      posYRange.slider.value = String(current.posY);
      posYRange.val.textContent = current.posY + "%";
      var hasBg = !!current.background;
      posXRange.slider.disabled = !hasBg;
      posYRange.slider.disabled = !hasBg;
    }

    function persist() { api.save({ background: current.background, opacity: current.opacity, posX: current.posX, posY: current.posY }); }

    slider.addEventListener("input", function () {
      current.opacity = Number(slider.value);
      val.textContent = current.opacity + "%";
      apply(current.background, current.opacity, current.posX, current.posY);
      img.style.opacity = String(current.opacity / 100);
    });
    slider.addEventListener("change", persist);

    posXRange.slider.addEventListener("input", function () {
      current.posX = Number(posXRange.slider.value);
      posXRange.val.textContent = current.posX + "%";
      img.style.objectPosition = current.posX + "% " + current.posY + "%";
      apply(current.background, current.opacity, current.posX, current.posY);
    });
    posXRange.slider.addEventListener("change", persist);

    posYRange.slider.addEventListener("input", function () {
      current.posY = Number(posYRange.slider.value);
      posYRange.val.textContent = current.posY + "%";
      img.style.objectPosition = current.posX + "% " + current.posY + "%";
      apply(current.background, current.opacity, current.posX, current.posY);
    });
    posYRange.slider.addEventListener("change", persist);

    chooseBtn.addEventListener("click", async function () {
      try {
        var picked = await api.choose();
        if (picked && picked.canceled !== true && picked.dataUrl) {
          current.background = picked.dataUrl;
          apply(current.background, current.opacity, current.posX, current.posY);
          refresh();
          persist();
        }
      } catch (err) {
        console.error("[外观] 选择照片失败:", err);
      }
    });

    removeBtn.addEventListener("click", function () {
      current.background = null;
      apply(null, current.opacity);
      refresh();
      persist();
    });

    refresh();
    return root;
  }

  /* ---------- 注入设置导航「外观」项 ---------- */
  var hiddenNodes = [];

  function appearanceContent() {
    return document.querySelector(".VOzbGW_content") || document.querySelector(".VOzbGW_panel");
  }

  // 还原被外观面板藏起的内容区(React 管理的 header/options)
  function restoreContent() {
    var content = appearanceContent();
    if (content) content.querySelectorAll(".dsm-appearance-section").forEach(function (n) { n.remove(); });
    hiddenNodes.forEach(function (n) { if (n.parentNode) n.style.display = ""; });
    hiddenNodes = [];
  }

  function showAppearancePanel() {
    var content = appearanceContent();
    if (!content) return;
    restoreContent();
    Array.prototype.forEach.call(content.children, function (n) {
      hiddenNodes.push(n);
      n.style.display = "none";
    });
    content.appendChild(buildSection());
  }

  function injectNav() {
    var navList = document.querySelector(".VOzbGW_navList");
    if (!navList || navList.querySelector("[data-dsm-appearance-nav]")) return;

    var cell = document.createElement("button");
    cell.type = "button";
    cell.setAttribute("data-dsm-appearance-nav", "1");
    cell.className = "VOzbGW_navCell";
    cell.style.cssText = "text-align:left;width:100%;border:none;background:transparent;cursor:pointer;font:inherit;";

    var icon = document.createElement("span");
    icon.className = "VOzbGW_navIcon";
    icon.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/><circle cx="12" cy="12" r="3.5"/></svg>';
    var label = document.createElement("span");
    label.className = "VOzbGW_navLabel";
    label.textContent = "外观";
    cell.appendChild(icon);
    cell.appendChild(label);

    cell.addEventListener("click", function () {
      // 高亮我,取消其它高亮
      navList.querySelectorAll(".VOzbGW_navCell").forEach(function (c) { c.classList.remove("VOzbGW_active"); });
      cell.classList.add("VOzbGW_active");
      showAppearancePanel();
      // React 渲染落定后,再清除注册项的回退高亮(activeId 非注册 id 会回退到首项)
      setTimeout(function () {
        if (cell.classList.contains("VOzbGW_active")) {
          navList.querySelectorAll(".VOzbGW_navCell").forEach(function (c) {
            if (c !== cell) c.classList.remove("VOzbGW_active");
          });
        }
      }, 0);
    });

    navList.appendChild(cell);

    // 点击其它设置项时,先还原被藏起的内容区,React 重新渲染后即可正常切换
    navList.addEventListener("click", function (ev) {
      var target = ev.target;
      while (target && target !== navList) {
        if (target === cell) return; // 外观项自行处理
        target = target.parentElement;
      }
      cell.classList.remove("VOzbGW_active");
      restoreContent();
    }, true);
  }

  // 设置面板打开时机不定,轮询注入(带防抖)
  var obs = new MutationObserver(function () {
    if (window.__DSM_INJECTING__) return;
    window.__DSM_INJECTING__ = true;
    injectNav();
    window.__DSM_INJECTING__ = false;
  });
  obs.observe(document.body, { subtree: true, childList: true });
  setInterval(injectNav, 1500);

  /* ---------- 启动恢复 ---------- */
  api.load().then(function (cfg) {
    current.opacity = typeof cfg.opacity === "number" ? cfg.opacity : 30;
    current.background = cfg.background || null;
    current.posX = typeof cfg.posX === "number" ? cfg.posX : 50;
    current.posY = typeof cfg.posY === "number" ? cfg.posY : 50;
    apply(current.background, current.opacity, current.posX, current.posY);
  }).catch(function () { /* 无配置,保持默认 */ });
})();
