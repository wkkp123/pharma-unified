// 4과목 통합 학습 허브 (약용식물학 · 생약학 · 생약규격학 · 천연물화학)

const NAV_STORAGE_KEY = "pharma_unified_nav_v1";
let scrollSaveTimer = null;

function loadNavState() {
  try {
    const raw = localStorage.getItem(NAV_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return {};
}

function getCurrentScrollKey() {
  if (state.currentView === "drugs") return `drugs:${state.selectedFamilyId || ""}`;
  if (state.currentView === "chemicals") return `chemicals:${state.selectedChemId || ""}`;
  return state.currentView;
}

function getCurrentListScrollKey() {
  return state.currentView;
}

function captureCurrentScroll() {
  const key = getCurrentScrollKey();
  const listKey = getCurrentListScrollKey();
  const detail = document.getElementById("family-stream-pane") || document.querySelector(".detail-pane") || document.querySelector(".page-scroll");
  const list = document.querySelector(".list-scroll");
  if (!state.scrollByKey) state.scrollByKey = {};
  if (!state.listScrollByView) state.listScrollByView = {};
  if (detail) {
    state.scrollByKey[key] = { detail: detail.scrollTop };
  }
  if (list) {
    state.listScrollByView[listKey] = list.scrollTop;
  }
}

function saveNavState() {
  try {
    localStorage.setItem(NAV_STORAGE_KEY, JSON.stringify({
      currentView: state.currentView,
      selectedFamilyId: state.selectedFamilyId,
      selectedChemId: state.selectedChemId,
      drugFilter: state.drugFilter,
      chemFilterGroup: state.chemFilterGroup,
      qbankTab: state.qbankTab,
      hideMnemonics: state.hideMnemonics,
      hideAnswers: state.hideAnswers,
      scrollByKey: state.scrollByKey || {},
      listScrollByView: state.listScrollByView || {},
    }));
  } catch (_) {}
}

function attachScrollPersistence() {
  const onScroll = () => {
    captureCurrentScroll();
    clearTimeout(scrollSaveTimer);
    scrollSaveTimer = setTimeout(saveNavState, 180);
  };
  const detail = document.getElementById("family-stream-pane") || document.querySelector(".detail-pane") || document.querySelector(".page-scroll");
  const list = document.querySelector(".list-scroll");
  if (detail) detail.addEventListener("scroll", onScroll, { passive: true });
  if (list) list.addEventListener("scroll", onScroll, { passive: true });
}

function restoreListScrollSync(ensureActiveVisible = false) {
  const list = document.querySelector(".list-scroll");
  if (!list) return;
  const savedList = state.listScrollByView?.[getCurrentListScrollKey()];
  if (typeof savedList === "number") {
    list.scrollTop = savedList;
  }
  if (ensureActiveVisible) {
    const activeBtn = list.querySelector(".family-list-btn.active, .drug-list-item.active");
    if (activeBtn) activeBtn.scrollIntoView({ block: "nearest" });
  }
}

function restoreCurrentScroll(ensureActiveVisible = false) {
  restoreListScrollSync(ensureActiveVisible);
  const key = getCurrentScrollKey();
  const saved = state.scrollByKey?.[key];
  const detail = document.getElementById("family-stream-pane") || document.querySelector(".detail-pane") || document.querySelector(".page-scroll");
  if (detail && saved && typeof saved.detail === "number") detail.scrollTop = saved.detail;
}

const state = {
  data: null,
  drugsById: {},
  familiesById: {},
  chemsById: {},
  currentView: "drugs",
  selectedFamilyId: null,
  selectedChemId: null,
  drugFilter: "main", // main | all | extra
  drugSearch: "",
  chemFilterGroup: "all",
  chemSearch: "",
  // Per-card collapsible question bank state (all collapsed by default!)
  openQuestionPanels: new Set(),
  questionTabByPanel: {}, // panelKey -> 'all' | 'pharmacognosy' | 'botany' | 'natprod'
  famOnlyFilter: "all",
  famOnlySearch: "",
  famOnlyMask: false,
  specGenSearch: "",
  specGenMask: false,
  qbankTab: "natprod",
  qbankSearch: "",
  hideMnemonics: false,
  hideAnswers: true,
};

function bindKoreanSafeSearch(el, onCommit) {
  if (!el) return;
  let composing = false;
  el.addEventListener("compositionstart", () => { composing = true; });
  el.addEventListener("compositionend", () => {
    composing = false;
    onCommit(el.value);
  });
  el.addEventListener("input", (e) => {
    if (composing || e.isComposing) return;
    onCommit(el.value);
  });
}

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function init() {
  const res = await fetch("./data/unified.json");
  const data = await res.json();
  state.data = data;

  for (const f of data.families) state.familiesById[f.id] = f;
  for (const d of data.drugs) state.drugsById[d.id] = d;
  for (const c of data.chemicals) state.chemsById[c.id] = c;

  if (data.families.length > 0) {
    state.selectedFamilyId = data.families[0].id;
  }
  if (data.chemicals.length > 0) {
    state.selectedChemId = data.chemicals[0].id;
  }

  // Restore last viewed tab, card, filters, and scroll positions
  const nav = loadNavState();
  if (nav.currentView) state.currentView = nav.currentView;
  if (nav.selectedFamilyId && state.familiesById[nav.selectedFamilyId]) state.selectedFamilyId = nav.selectedFamilyId;
  if (nav.selectedChemId && state.chemsById[nav.selectedChemId]) state.selectedChemId = nav.selectedChemId;
  if (nav.drugFilter) state.drugFilter = nav.drugFilter;
  if (nav.chemFilterGroup) state.chemFilterGroup = nav.chemFilterGroup;
  if (nav.qbankTab) state.qbankTab = nav.qbankTab;
  if (typeof nav.hideMnemonics === "boolean") state.hideMnemonics = nav.hideMnemonics;
  if (typeof nav.hideAnswers === "boolean") state.hideAnswers = nav.hideAnswers;
  state.scrollByKey = nav.scrollByKey || {};
  state.listScrollByView = nav.listScrollByView || {};

  document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === state.currentView));
  document.getElementById("toggle-hide-mnemonics").checked = state.hideMnemonics;
  document.getElementById("toggle-hide-answers").checked = state.hideAnswers;

  window.addEventListener("beforeunload", () => {
    captureCurrentScroll();
    saveNavState();
  });

  // Top nav badges & stats
  const s = data.stats;
  document.getElementById("badge-drugs").textContent = s.total_drugs;
  document.getElementById("badge-chems").textContent = s.total_chemicals;
  document.getElementById("badge-fam-only").textContent = s.family_only_count;
  document.getElementById("badge-spec-gen").textContent = s.spec_general_count;
  const totalUnlinked =
    (s.unlinked_questions.pharmacognosy || 0) +
    (s.unlinked_questions.botany || 0) +
    (s.unlinked_questions.natprod || 0);
  document.getElementById("badge-unlinked-q").textContent = totalUnlinked;

  document.getElementById("topbar-stats").textContent =
    `과 ${s.main_families}개 · 생약 ${s.total_drugs}종 · 성분 ${s.total_chemicals}종 · 기출 ${s.linked_questions}/${s.total_questions}문제 연결`;

  bindGlobalControls();
  render();
  requestAnimationFrame(() => restoreCurrentScroll(true));
}

function bindGlobalControls() {
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      switchView(btn.dataset.view);
    });
  });

  const hideMn = document.getElementById("toggle-hide-mnemonics");
  hideMn.addEventListener("change", () => {
    state.hideMnemonics = hideMn.checked;
    render();
  });

  const hideAns = document.getElementById("toggle-hide-answers");
  hideAns.addEventListener("change", () => {
    state.hideAnswers = hideAns.checked;
    render();
  });

  // Global search
  const searchInput = document.getElementById("global-search");
  const clearBtn = document.getElementById("clear-search");
  const dropdown = document.getElementById("search-results");

  searchInput.addEventListener("input", () => {
    const q = searchInput.value.trim();
    clearBtn.classList.toggle("hidden", !q);
    state.activeSearchQuery = q;
    if (!q) {
      dropdown.classList.add("hidden");
      applySearchHighlights(document.getElementById("view-container"), getActiveSearchQuery());
      return;
    }
    renderGlobalSearch(q, dropdown);
    applySearchHighlights(document.getElementById("view-container"), getActiveSearchQuery());
  });

  clearBtn.addEventListener("click", () => {
    searchInput.value = "";
    state.activeSearchQuery = "";
    clearBtn.classList.add("hidden");
    dropdown.classList.add("hidden");
    applySearchHighlights(document.getElementById("view-container"), getActiveSearchQuery());
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-box")) {
      dropdown.classList.add("hidden");
    }
  });

  // Image modal & Quick-Peek close
  const modal = document.getElementById("image-modal");
  document.getElementById("modal-close").addEventListener("click", () => modal.classList.add("hidden"));
  modal.querySelector(".modal-backdrop").addEventListener("click", () => modal.classList.add("hidden"));

  document.getElementById("qp-close-btn").addEventListener("click", closeQuickPeek);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeQuickPeek();
      modal.classList.add("hidden");
    }
  });
}

function openImageModal(src) {
  const modal = document.getElementById("image-modal");
  document.getElementById("modal-img").src = src;
  modal.classList.remove("hidden");
}

function closeQuickPeek() {
  document.getElementById("quick-peek").classList.add("hidden");
}

function switchView(viewName) {
  captureCurrentScroll();
  state.currentView = viewName;
  document.querySelectorAll(".nav-item").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === viewName);
  });
  saveNavState();
  render();
  requestAnimationFrame(restoreCurrentScroll);
}

function jumpToFamily(familyId, scrollToDrugId = null) {
  const fam = state.familiesById[familyId];
  if (!fam) return;
  state.selectedFamilyId = familyId;
  if (!fam.in_main && state.drugFilter === "main") {
    state.drugFilter = "all";
  }
  switchView("drugs");
  if (scrollToDrugId) {
    requestAnimationFrame(() => scrollToDrugCard(scrollToDrugId));
  }
}

function jumpToDrug(drugId) {
  const d = state.drugsById[drugId];
  if (!d) return;
  if (!d.in_main && state.drugFilter === "main") {
    state.drugFilter = "all";
  }
  jumpToFamily(d.family_id, d.id);
}

function scrollToDrugCard(drugId) {
  const el = document.getElementById(`card-${drugId}`);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "start" });
  el.classList.add("highlight-pulse");
  setTimeout(() => el.classList.remove("highlight-pulse"), 1400);
}

function jumpToChemical(chemId) {
  const c = state.chemsById[chemId];
  if (!c) return;
  state.selectedChemId = chemId;
  state.chemFilterGroup = "all";
  switchView("chemicals");
}

/* ===========================
   QUICK-PEEK POPUP DRAWER
   =========================== */
function openQuickPeekChem(chemId) {
  const chem = state.chemsById[chemId];
  if (!chem) return;
  const qp = document.getElementById("quick-peek");
  const badge = document.getElementById("qp-badge");
  const title = document.getElementById("qp-title");
  const sub = document.getElementById("qp-sub");
  const jumpBtn = document.getElementById("qp-jump-btn");
  const body = document.getElementById("qp-body");

  badge.textContent = "⚗️ 화학성분 연결 팝업";
  badge.className = "qp-badge chem";
  title.textContent = chem.name;
  sub.textContent = chem.class_raw || chem.class_group;
  jumpBtn.onclick = () => {
    closeQuickPeek();
    jumpToChemical(chem.id);
  };

  const qAll = [
    ...chem.related_questions.natprod,
    ...chem.related_questions.pharmacognosy,
    ...chem.related_questions.botany,
  ];

  body.innerHTML = `
    <div class="qp-section">
      <div class="qp-section-title">🌿 함유 생약 (${chem.drug_ids.length})</div>
      <div class="chip-list">
        ${chem.drug_ids
          .map((did) => {
            const d = state.drugsById[did];
            if (!d) return "";
            return `<button class="link-chip drug-chip" style="padding:5px 9px;font-size:12px;" data-peek-drug="${esc(d.id)}">🌿 ${esc(d.name_ko)} <span style="opacity:0.75;font-size:11px;">(${esc(d.family_name_ko)})</span></button>`;
          })
          .join("")}
      </div>
      ${chem.drugs_raw ? `<div style="margin-top:6px;font-size:11.5px;color:#6b7280;">원문: ${esc(chem.drugs_raw)}</div>` : ""}
    </div>

    ${
      chem.test_method
        ? `<div class="qp-section">
            <div class="qp-section-title">🧪 확인시험 / 정색반응</div>
            <div class="spec-item"><div class="spec-item-body">${esc(chem.test_method)}</div></div>
          </div>`
        : ""
    }

    ${
      chem.action
        ? `<div class="qp-section">
            <div class="qp-section-title">💊 약리작용 / 특징</div>
            <div class="spec-item" style="border-left-color:var(--natprod);"><div class="spec-item-body">${esc(chem.action)}</div></div>
          </div>`
        : ""
    }

    <div class="qp-section">
      <div class="qp-section-title">📝 연관 기출문제 (${qAll.length}문항)</div>
      <button class="q-answer-toggle" style="width:100%;" id="qp-more-q">화학성분 허브에서 기출 ${qAll.length}문항 보기 ↗</button>
    </div>
  `;

  qp.classList.remove("hidden");
  bindQuickPeekBody(body, () => {
    closeQuickPeek();
    jumpToChemical(chem.id);
  });
}

function openQuickPeekDrug(drugId) {
  const drug = state.drugsById[drugId];
  if (!drug) return;
  const fam = state.familiesById[drug.family_id];
  const qp = document.getElementById("quick-peek");
  const badge = document.getElementById("qp-badge");
  const title = document.getElementById("qp-title");
  const sub = document.getElementById("qp-sub");
  const jumpBtn = document.getElementById("qp-jump-btn");
  const body = document.getElementById("qp-body");
  const blurCls = state.hideMnemonics ? "blurred" : "";

  badge.textContent = `🌿 생약 연결 팝업 · ${drug.family_name_ko}`;
  badge.className = "qp-badge drug";
  title.textContent = drug.name_ko;
  sub.textContent = drug.latin_name || "";
  jumpBtn.onclick = () => {
    closeQuickPeek();
    jumpToDrug(drug.id);
  };

  const qTotal =
    drug.related_questions.pharmacognosy.length +
    drug.related_questions.botany.length +
    drug.related_questions.natprod.length;

  body.innerHTML = `
    <div class="mnemonic-hero" style="padding:12px 14px;margin-bottom:14px;">
      <div class="mnemonic-hero-title" style="margin-bottom:8px;">⭐ 최우선 메인 암기법</div>
      <div class="mnemonic-grid" style="grid-template-columns:1fr;">
        <div class="mnemonic-box">
          <div class="mnemonic-box-label botany">🌿 식물학 (과명 암기법)</div>
          <div class="mnemonic-target">
            <span>${esc(drug.family_name_ko)}</span>
            ${drug.family_name_latin ? `<span class="mnemonic-target-en">(${esc(drug.family_name_latin)})</span>` : ""}
          </div>
          <div class="mnemonic-text ${blurCls}" data-reveal>${esc(drug.main_mnemonics.botany || "— (미입력)")}</div>
          ${fam && fam.family_mnemonic ? `<div style="margin-top:4px;font-size:11.5px;color:#92400e;">과명 팁: ${esc(fam.family_mnemonic)}</div>` : ""}
        </div>
        <div class="mnemonic-box">
          <div class="mnemonic-box-label pharm">💊 생약학 (생약명 암기법)</div>
          <div class="mnemonic-target">
            <span>${esc(drug.name_ko)}</span>
            ${drug.latin_name ? `<span class="mnemonic-target-en">(${esc(drug.latin_name)})</span>` : ""}
          </div>
          <div class="mnemonic-text ${blurCls}" data-reveal>${esc(drug.main_mnemonics.pharmacognosy || "— (미입력)")}</div>
        </div>
      </div>
    </div>

    ${
      drug.origin_plants.length
        ? `<div class="qp-section">
            <div class="qp-section-title">🌱 기원식물 (생약명과 다름)</div>
            ${drug.origin_plants
              .map(
                (o) => `<div class="origin-item"><div class="origin-plant-name">${esc(o.plant_name)}</div><div class="origin-detail">${esc(o.detail)}</div></div>`
              )
              .join("")}
          </div>`
        : ""
    }

    ${
      drug.chemical_ids.length
        ? `<div class="qp-section">
            <div class="qp-section-title">⚗️ 연결된 화학성분 (${drug.chemical_ids.length})</div>
            <div class="chip-list">
              ${drug.chemical_ids
                .map((cid) => {
                  const c = state.chemsById[cid];
                  return c ? `<button class="link-chip" style="padding:5px 9px;font-size:12px;" data-peek-chem="${esc(c.id)}">⚗️ ${esc(c.name)}</button>` : "";
                })
                .join("")}
            </div>
          </div>`
        : ""
    }

    ${
      drug.spec_id_tests.length || drug.spec_details.length
        ? `<div class="qp-section">
            <div class="qp-section-title">🧪 생약규격학 (${drug.spec_id_tests.length + drug.spec_details.length})</div>
            ${drug.spec_id_tests
              .map(
                (t) => `<div class="spec-item"><div class="spec-item-cat">확인시험</div><div class="spec-item-body">${esc(t.method)}</div>${t.mnemonic ? `<div class="spec-sub-mnemonic">💡 ${esc(t.mnemonic)}</div>` : ""}</div>`
              )
              .join("")}
            ${drug.spec_details
              .slice(0, 4)
              .map(
                (s) => `<div class="spec-item"><div class="spec-item-cat">${esc(s.category)}</div><div class="spec-item-body">${esc(s.content)}</div></div>`
              )
              .join("")}
          </div>`
        : ""
    }

    <div class="qp-section">
      <div class="qp-section-title">📝 연관 기출문제 (${qTotal}문항)</div>
      <button class="q-answer-toggle" style="width:100%;" id="qp-more-q">해당 과 도감에서 이동해 보기 ↗</button>
    </div>
  `;

  qp.classList.remove("hidden");
  bindQuickPeekBody(body, () => {
    closeQuickPeek();
    jumpToDrug(drug.id);
  });
}

function bindQuickPeekBody(body, onMore) {
  body.querySelectorAll("[data-peek-drug]").forEach((btn) => {
    btn.addEventListener("click", () => openQuickPeekDrug(btn.dataset.peekDrug));
  });
  body.querySelectorAll("[data-peek-chem]").forEach((btn) => {
    btn.addEventListener("click", () => openQuickPeekChem(btn.dataset.peekChem));
  });
  body.querySelectorAll("[data-reveal]").forEach((el) => {
    el.addEventListener("click", () => el.classList.toggle("revealed"));
  });
  const moreBtn = body.querySelector("#qp-more-q");
  if (moreBtn) moreBtn.addEventListener("click", onMore);
}

/* ===========================
   GLOBAL SEARCH
   =========================== */
function renderGlobalSearch(query, dropdown) {
  const ql = query.toLowerCase();
  const matchedDrugs = state.data.drugs
    .filter((d) => {
      const hay = [
        d.name_ko,
        ...d.aliases,
        d.latin_name,
        d.family_name_ko,
        d.family_name_latin,
        d.main_mnemonics.botany,
        d.main_mnemonics.pharmacognosy,
        ...d.origin_plants.map((o) => o.plant_name),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(ql);
    })
    .slice(0, 8);

  const matchedChems = state.data.chemicals
    .filter((c) => `${c.name} ${c.class_raw} ${c.drugs_raw} ${c.action}`.toLowerCase().includes(ql))
    .slice(0, 6);

  const matchedQs = Object.values(state.data.questions)
    .filter((q) => `${q.front} ${q.back}`.toLowerCase().includes(ql))
    .slice(0, 5);

  if (!matchedDrugs.length && !matchedChems.length && !matchedQs.length) {
    dropdown.innerHTML = `<div class="search-result-item"><span class="search-result-sub">검색 결과가 없습니다.</span></div>`;
    dropdown.classList.remove("hidden");
    return;
  }

  let html = "";
  if (matchedDrugs.length) {
    html += `<div class="search-group-title">🌿 생약 (${matchedDrugs.length})</div>`;
    for (const d of matchedDrugs) {
      html += `
        <div class="search-result-item" data-search-drug="${esc(d.id)}">
          <div class="search-result-title">${esc(d.name_ko)} <span style="color:#6b7280;font-weight:400">${esc(d.latin_name)}</span></div>
          <div class="search-result-sub">${esc(d.family_name_ko)} · ${esc(d.main_mnemonics.pharmacognosy || d.main_mnemonics.botany || "생약 보기")}</div>
        </div>`;
    }
  }
  if (matchedChems.length) {
    html += `<div class="search-group-title">⚗️ 화학성분 (${matchedChems.length})</div>`;
    for (const c of matchedChems) {
      html += `
        <div class="search-result-item" data-search-chem="${esc(c.id)}">
          <div class="search-result-title">${esc(c.name)}</div>
          <div class="search-result-sub">${esc(c.class_group)} · ${esc(c.drugs_raw)}</div>
        </div>`;
    }
  }
  if (matchedQs.length) {
    html += `<div class="search-group-title">📝 기출문제 (${matchedQs.length})</div>`;
    for (const q of matchedQs) {
      html += `
        <div class="search-result-item" data-search-q="${esc(q.id)}">
          <div class="search-result-title">[${esc(q.subject_label)}] ${esc(q.front.slice(0, 58))}...</div>
          <div class="search-result-sub">${esc(q.back.slice(0, 75))}</div>
        </div>`;
    }
  }

  dropdown.innerHTML = html;
  dropdown.classList.remove("hidden");

  dropdown.querySelectorAll("[data-search-drug]").forEach((el) => {
    el.addEventListener("click", () => {
      state.activeSearchQuery = query;
      dropdown.classList.add("hidden");
      jumpToDrug(el.dataset.searchDrug);
    });
  });
  dropdown.querySelectorAll("[data-search-chem]").forEach((el) => {
    el.addEventListener("click", () => {
      state.activeSearchQuery = query;
      dropdown.classList.add("hidden");
      jumpToChemical(el.dataset.searchChem);
    });
  });
  dropdown.querySelectorAll("[data-search-q]").forEach((el) => {
    el.addEventListener("click", () => {
      state.activeSearchQuery = query;
      dropdown.classList.add("hidden");
      state.qbankTab = "all_questions";
      state.qbankSearch = query;
      switchView("standalone-qbank");
    });
  });
}

function getActiveSearchQuery() {
  const parts = [];
  if (state.activeSearchQuery) parts.push(state.activeSearchQuery);
  if (state.currentView === "drugs" && state.drugSearch) parts.push(state.drugSearch);
  if (state.currentView === "chemicals" && state.chemSearch) parts.push(state.chemSearch);
  if (state.currentView === "family-only" && state.famOnlySearch) parts.push(state.famOnlySearch);
  if (state.currentView === "spec-general" && state.specGenSearch) parts.push(state.specGenSearch);
  if (state.currentView === "standalone-qbank" && state.qbankSearch) parts.push(state.qbankSearch);
  return parts.join(" ").trim();
}

function applySearchHighlights(rootEl, query) {
  if (!rootEl) return;
  rootEl.querySelectorAll("mark.search-hit").forEach((m) => {
    const parent = m.parentNode;
    if (!parent) return;
    while (m.firstChild) parent.insertBefore(m.firstChild, m);
    parent.removeChild(m);
    parent.normalize();
  });

  const q = (query || "").trim();
  if (!q) return;

  const tokens = Array.from(new Set(q.split(/\s+/).filter(Boolean)))
    .sort((a, b) => b.length - a.length);
  if (!tokens.length) return;

  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const regex = new RegExp(`(${escaped.join("|")})`, "gi");

  const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
      const p = node.parentElement;
      if (!p) return NodeFilter.FILTER_REJECT;
      if (p.closest("script, style, textarea, input, select, option, button, svg, mark.search-hit, .list-pane")) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const textNodes = [];
  let n;
  while ((n = walker.nextNode())) textNodes.push(n);

  for (const node of textNodes) {
    const val = node.nodeValue;
    regex.lastIndex = 0;
    if (!regex.test(val)) continue;
    regex.lastIndex = 0;

    const frag = document.createDocumentFragment();
    let lastIdx = 0;
    let match;
    while ((match = regex.exec(val)) !== null) {
      if (match.index > lastIdx) {
        frag.appendChild(document.createTextNode(val.slice(lastIdx, match.index)));
      }
      const mark = document.createElement("mark");
      mark.className = "search-hit";
      mark.textContent = match[0];
      frag.appendChild(mark);
      lastIdx = match.index + match[0].length;
      if (match[0].length === 0) break;
    }
    if (lastIdx < val.length) {
      frag.appendChild(document.createTextNode(val.slice(lastIdx)));
    }
    if (node.parentNode) {
      node.parentNode.replaceChild(frag, node);
    }
  }
}

function render() {
  const container = document.getElementById("view-container");
  if (!state.data) return;

  const prevList = document.querySelector(".list-scroll");
  if (prevList) {
    if (!state.listScrollByView) state.listScrollByView = {};
    state.listScrollByView[getCurrentListScrollKey()] = prevList.scrollTop;
  }

  if (state.currentView === "drugs") {
    renderDrugsView(container);
  } else if (state.currentView === "chemicals") {
    renderChemicalsView(container);
  } else if (state.currentView === "family-only") {
    renderFamilyOnlyView(container);
  } else if (state.currentView === "spec-general") {
    renderSpecGeneralView(container);
  } else if (state.currentView === "standalone-qbank") {
    renderStandaloneQbankView(container);
  }
  applySearchHighlights(container, getActiveSearchQuery());
  restoreListScrollSync(false);
  attachScrollPersistence();
  saveNavState();
}

/* ===========================
   VIEW 1: 과 · 생약 통합 도감 (과 선택 → 소속 생약 줄줄이 보기!)
   =========================== */
function renderDrugsView(container) {
  const fSearch = state.drugSearch.trim().toLowerCase();

  const filteredFamilies = state.data.families
    .map((fam) => {
      const famDrugs = fam.drug_ids
        .map((id) => state.drugsById[id])
        .filter((d) => {
          if (!d) return false;
          if (state.drugFilter === "main" && !d.in_main) return false;
          if (state.drugFilter === "extra" && d.in_main) return false;
          if (fSearch) {
            const hay = [
              fam.name_ko,
              fam.name_latin,
              fam.family_mnemonic,
              d.name_ko,
              ...d.aliases,
              d.latin_name,
              d.main_mnemonics.botany,
              d.main_mnemonics.pharmacognosy,
              ...d.origin_plants.map((o) => o.plant_name),
            ]
              .join(" ")
              .toLowerCase();
            return hay.includes(fSearch);
          }
          return true;
        });
      return { fam, famDrugs };
    })
    .filter(({ famDrugs }) => famDrugs.length > 0);

  let activeEntry = filteredFamilies.find((x) => x.fam.id === state.selectedFamilyId);
  if (!activeEntry && filteredFamilies.length > 0) {
    activeEntry = filteredFamilies[0];
    state.selectedFamilyId = activeEntry.fam.id;
  }

  container.innerHTML = `
    <div class="split-view">
      <div class="list-pane">
        <div class="list-controls">
          <input
            type="text"
            id="drug-list-search"
            class="list-filter-input"
            placeholder="과명 · 생약명 · 암기법 필터..."
            value="${esc(state.drugSearch)}"
          />
          <div class="pill-tabs">
            <button class="pill-btn ${state.drugFilter === "main" ? "active" : ""}" data-df="main">메인 기준표</button>
            <button class="pill-btn ${state.drugFilter === "all" ? "active" : ""}" data-df="all">전체</button>
            <button class="pill-btn ${state.drugFilter === "extra" ? "active" : ""}" data-df="extra">추가 생약</button>
          </div>
        </div>
        <div class="list-scroll">
          ${filteredFamilies
            .map(({ fam, famDrugs }) => {
              const isActive = activeEntry && fam.id === activeEntry.fam.id;
              return `
                <button class="family-list-btn ${isActive ? "active" : ""}" data-select-fam="${esc(fam.id)}">
                  <div class="family-title-wrap">
                    <div class="family-title">${fam.in_main && fam.order < 58 ? `${Math.floor(fam.order)}. ` : ""}${esc(fam.name_ko)}</div>
                    ${fam.name_latin ? `<div class="family-latin">${esc(fam.name_latin)}</div>` : ""}
                    ${fam.family_mnemonic ? `<div class="family-mn-preview ${state.hideMnemonics ? "mnemonic-text blurred" : ""}">${esc(fam.family_mnemonic)}</div>` : ""}
                  </div>
                  <span class="family-count">${famDrugs.length}</span>
                </button>`;
            })
            .join("")}
        </div>
      </div>

      <div class="detail-pane" id="family-stream-pane">
        ${activeEntry ? renderFamilyStreamHTML(activeEntry.fam, activeEntry.famDrugs) : `<div class="empty-hint">일치하는 과가 없습니다.</div>`}
      </div>
    </div>
  `;

  const searchEl = document.getElementById("drug-list-search");
  bindKoreanSafeSearch(searchEl, (val) => {
    state.drugSearch = val;
    render();
    const el = document.getElementById("drug-list-search");
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  });

  container.querySelectorAll("[data-df]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.drugFilter = btn.dataset.df;
      render();
    });
  });

  container.querySelectorAll("[data-select-fam]").forEach((btn) => {
    btn.addEventListener("click", () => {
      captureCurrentScroll();
      state.selectedFamilyId = btn.dataset.selectFam;
      render();
      requestAnimationFrame(restoreCurrentScroll);
    });
  });

  container.querySelectorAll("[data-scroll-drug]").forEach((btn) => {
    btn.addEventListener("click", () => scrollToDrugCard(btn.dataset.scrollDrug));
  });

  bindDetailInteractions(container);
}

function renderFamilyStreamHTML(fam, famDrugs) {
  const blurCls = state.hideMnemonics ? "blurred" : "";
  return `
    <div class="family-hero-banner">
      <div class="family-hero-top">
        <div>
          <span class="badge badge-botany" style="margin-bottom:6px;">🌿 과(Family) 전체 모아보기 · 총 ${famDrugs.length}종</span>
          <h2 class="family-hero-title">
            ${fam.in_main && fam.order < 58 ? `${Math.floor(fam.order)}. ` : ""}${esc(fam.name_ko)}
            ${fam.name_latin ? `<span class="family-hero-latin">(${esc(fam.name_latin)})</span>` : ""}
          </h2>
        </div>
      </div>
      ${
        fam.family_mnemonic
          ? `<div class="family-hero-mn">🏷️ 과명 암기법: <span class="mnemonic-text ${blurCls}" data-reveal>${esc(fam.family_mnemonic)}</span></div>`
          : ""
      }
      <div class="drug-anchor-bar">
        ${famDrugs
          .map((d) => `<button class="anchor-pill" data-scroll-drug="${esc(d.id)}">${esc(d.name_ko)}</button>`)
          .join("")}
      </div>
    </div>

    ${famDrugs.map((drug) => renderDrugCardInStreamHTML(drug)).join("")}
  `;
}

function renderDrugCardInStreamHTML(drug) {
  const blurCls = state.hideMnemonics ? "blurred" : "";
  const aliasesExtra = drug.aliases.filter((a) => a !== drug.canonical_name);

  const qPharm = drug.related_questions.pharmacognosy;
  const qBot = drug.related_questions.botany;
  const qNat = drug.related_questions.natprod;
  const qAll = [...qPharm, ...qBot, ...qNat];

  const panelKey = `drug_${drug.id}`;
  const isQOpen = state.openQuestionPanels.has(panelKey);
  const activeQTab = state.questionTabByPanel[panelKey] || "all";

  let activeQIds = qAll;
  if (activeQTab === "pharmacognosy") activeQIds = qPharm;
  if (activeQTab === "botany") activeQIds = qBot;
  if (activeQTab === "natprod") activeQIds = qNat;

  return `
    <article class="drug-stream-card" id="card-${esc(drug.id)}">
      <div class="drug-card-header">
        <div class="detail-title-row">
          <h3 class="drug-card-title">${esc(drug.name_ko)}</h3>
          ${drug.latin_name ? `<span class="detail-latin">${esc(drug.latin_name)}</span>` : ""}
        </div>
        <div class="detail-meta-row">
          ${drug.in_main ? `<span class="badge badge-main">⭐ 메인 기준표</span>` : `<span class="badge badge-gray">추가 생약</span>`}
          ${aliasesExtra.length ? `<span class="badge badge-gray">이명: ${esc(aliasesExtra.join(" / "))}</span>` : ""}
        </div>
      </div>

      <!-- 최우선 메인 암기법 -->
      <div class="mnemonic-hero">
        <div class="mnemonic-hero-title">
          <span>⭐ 최우선 메인 암기법</span>
          ${state.hideMnemonics ? `<span style="font-size:11px;font-weight:500;">클릭 시 공개</span>` : ""}
        </div>
        <div class="mnemonic-grid">
          <div class="mnemonic-box">
            <div class="mnemonic-box-label botany">🌿 식물학 (과명 암기법)</div>
            <div class="mnemonic-target">
              <span>${esc(drug.family_name_ko)}</span>
              ${drug.family_name_latin ? `<span class="mnemonic-target-en">(${esc(drug.family_name_latin)})</span>` : ""}
            </div>
            <div class="mnemonic-text ${blurCls}" data-reveal>${esc(drug.main_mnemonics.botany || "— (미입력)")}</div>
          </div>
          <div class="mnemonic-box">
            <div class="mnemonic-box-label pharm">💊 생약학 (생약명 암기법)</div>
            <div class="mnemonic-target">
              <span>${esc(drug.name_ko)}</span>
              ${drug.latin_name ? `<span class="mnemonic-target-en">(${esc(drug.latin_name)})</span>` : ""}
            </div>
            <div class="mnemonic-text ${blurCls}" data-reveal>${esc(drug.main_mnemonics.pharmacognosy || "— (미입력)")}</div>
          </div>
        </div>
      </div>

      <!-- 기원식물 -->
      ${
        drug.origin_plants.length
          ? `<div class="drug-sub-block">
              <div class="drug-sub-label"><span class="badge badge-botany">기원식물</span> 생약명과 다른 주의 항목</div>
              ${drug.origin_plants
                .map(
                  (o) => `<div class="origin-item"><div class="origin-plant-name">🌱 ${esc(o.plant_name)}</div><div class="origin-detail">${esc(o.detail)}</div></div>`
                )
                .join("")}
            </div>`
          : ""
      }

      <!-- 화학성분 (클릭 시 우측 팝업!) -->
      ${
        drug.chemical_ids.length
          ? `<div class="drug-sub-block">
              <div class="drug-sub-label"><span class="badge badge-natprod">화학성분</span> 클릭 시 우측 팝업으로 확인</div>
              <div class="chip-list">
                ${drug.chemical_ids
                  .map((cid) => {
                    const c = state.chemsById[cid];
                    if (!c) return "";
                    return `<button class="link-chip" data-jump-chem="${esc(c.id)}">⚗️ ${esc(c.name)} <span style="font-size:11px;opacity:0.75;">(${esc(c.class_group)})</span></button>`;
                  })
                  .join("")}
              </div>
            </div>`
          : ""
      }

      <!-- 생약규격학 -->
      ${
        drug.spec_id_tests.length || drug.spec_details.length
          ? `<div class="drug-sub-block">
              <div class="drug-sub-label"><span class="badge badge-spec">생약규격학</span> 확인시험 · 정량법 · 지표성분 · 성상</div>
              ${drug.spec_id_tests
                .map(
                  (t) => `
                <div class="spec-item">
                  <div class="spec-item-cat">확인시험 (생규 암기법)</div>
                  <div class="spec-item-body">${esc(t.method)}</div>
                  ${t.mnemonic ? `<div class="spec-sub-mnemonic">💡 보조 암기법: <span class="${blurCls}" data-reveal>${esc(t.mnemonic)}</span></div>` : ""}
                </div>`
                )
                .join("")}
              ${drug.spec_details
                .map(
                  (s) => `
                <div class="spec-item">
                  <div class="spec-item-cat">${esc(s.category)}</div>
                  <div class="spec-item-body">${esc(s.content)}</div>
                  ${s.extra_mnemonic ? `<div class="spec-sub-mnemonic">💡 보조 암기법: <span class="${blurCls}" data-reveal>${esc(s.extra_mnemonic)}</span></div>` : ""}
                </div>`
                )
                .join("")}
            </div>`
          : ""
      }

      <!-- 연관 기출문제 (기본 접힘 -> 필요할 때 꺼내보기!) -->
      ${
        qAll.length > 0
          ? `<div class="q-collapse-wrap">
              <button class="q-collapse-trigger" data-toggle-qpanel="${esc(panelKey)}">
                <span>📝 연관 기출문제 ${qAll.length}문항 ${isQOpen ? "접기 ▴" : "꺼내보기 ▾"}</span>
                <span class="q-collapse-counts">생약 ${qPharm.length} · 식물 ${qBot.length} · 천연물 ${qNat.length}</span>
              </button>
              ${
                isQOpen
                  ? `<div class="q-collapse-body">
                      <div class="q-tabs">
                        <button class="q-tab-btn ${activeQTab === "all" ? "active" : ""}" data-qpanel="${esc(panelKey)}" data-qtab="all">전체 (${qAll.length})</button>
                        <button class="q-tab-btn ${activeQTab === "pharmacognosy" ? "active" : ""}" data-qpanel="${esc(panelKey)}" data-qtab="pharmacognosy">생약학 (${qPharm.length})</button>
                        <button class="q-tab-btn ${activeQTab === "botany" ? "active" : ""}" data-qpanel="${esc(panelKey)}" data-qtab="botany">약용식물학 (${qBot.length})</button>
                        <button class="q-tab-btn ${activeQTab === "natprod" ? "active" : ""}" data-qpanel="${esc(panelKey)}" data-qtab="natprod">천연물화학 (${qNat.length})</button>
                      </div>
                      ${activeQIds.map((qid) => renderQuestionCardHTML(state.data.questions[qid])).join("")}
                    </div>`
                  : ""
              }
            </div>`
          : ""
      }
    </article>
  `;
}

/* ===========================
   VIEW 2: 화학성분 계열 허브
   =========================== */
function renderChemicalsView(container) {
  const groups = ["all", ...Array.from(new Set(state.data.chemicals.map((c) => c.class_group)))];
  const cSearch = state.chemSearch.trim().toLowerCase();

  const filtered = state.data.chemicals.filter((c) => {
    if (state.chemFilterGroup !== "all" && c.class_group !== state.chemFilterGroup) return false;
    if (cSearch) {
      return `${c.name} ${c.class_raw} ${c.drugs_raw} ${c.test_method} ${c.action}`.toLowerCase().includes(cSearch);
    }
    return true;
  });

  const selected = state.chemsById[state.selectedChemId] || filtered[0];

  container.innerHTML = `
    <div class="split-view">
      <div class="list-pane">
        <div class="list-controls">
          <input
            type="text"
            id="chem-list-search"
            class="list-filter-input"
            placeholder="성분명 · 계열 · 생약 · 작용 검색..."
            value="${esc(state.chemSearch)}"
          />
          <div class="pill-tabs">
            ${groups
              .map(
                (g) => `
              <button class="pill-btn ${state.chemFilterGroup === g ? "active" : ""}" data-cg="${esc(g)}">
                ${g === "all" ? "전체" : esc(g)}
              </button>`
              )
              .join("")}
          </div>
        </div>
        <div class="list-scroll">
          ${filtered
            .map(
              (c) => `
            <button class="drug-list-item ${selected && c.id === selected.id ? "active" : ""}" data-chem-id="${esc(c.id)}">
              <div>
                <div class="drug-item-name">${esc(c.name)}</div>
                <div style="font-size:11px;color:#6b7280;">${esc(c.class_group)}</div>
              </div>
              <span class="family-count">${c.drug_ids.length}생약</span>
            </button>`
            )
            .join("")}
        </div>
      </div>

      <div class="detail-pane">
        ${selected ? renderChemicalDetailHTML(selected) : `<div class="empty-hint">화학성분을 선택해 주세요.</div>`}
      </div>
    </div>
  `;

  const searchEl = document.getElementById("chem-list-search");
  bindKoreanSafeSearch(searchEl, (val) => {
    state.chemSearch = val;
    render();
    const el = document.getElementById("chem-list-search");
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  });

  container.querySelectorAll("[data-cg]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.chemFilterGroup = btn.dataset.cg;
      render();
    });
  });

  container.querySelectorAll("[data-chem-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selectedChemId = btn.dataset.chemId;
      render();
    });
  });

  bindDetailInteractions(container);
}

function renderChemicalDetailHTML(chem) {
  const qPharm = chem.related_questions.pharmacognosy;
  const qBot = chem.related_questions.botany;
  const qNat = chem.related_questions.natprod;
  const qAll = [...qNat, ...qPharm, ...qBot];

  const panelKey = `chem_${chem.id}`;
  const isQOpen = state.openQuestionPanels.has(panelKey);
  const activeQTab = state.questionTabByPanel[panelKey] || "all";

  let activeQIds = qAll;
  if (activeQTab === "pharmacognosy") activeQIds = qPharm;
  if (activeQTab === "botany") activeQIds = qBot;
  if (activeQTab === "natprod") activeQIds = qNat;

  return `
    <div class="section-card">
      <div class="detail-title-row" style="margin-bottom:8px;">
        <h2 class="family-hero-title">${esc(chem.name)}</h2>
      </div>
      <div class="detail-meta-row" style="margin-bottom:14px;">
        <span class="badge badge-natprod">⚗️ ${esc(chem.class_raw || chem.class_group)}</span>
      </div>

      <div class="drug-sub-block">
        <div class="drug-sub-label"><span class="badge badge-pharm">생약 연결</span> 클릭 시 우측 팝업으로 확인 (${chem.drug_ids.length})</div>
        <div class="chip-list" style="margin-bottom:8px;">
          ${chem.drug_ids
            .map((did) => {
              const d = state.drugsById[did];
              if (!d) return "";
              return `<button class="link-chip drug-chip" data-jump-drug="${esc(d.id)}">🌿 ${esc(d.name_ko)} <span style="font-size:11px;opacity:0.75;">(${esc(d.family_name_ko)})</span></button>`;
            })
            .join("")}
        </div>
        ${chem.drugs_raw ? `<div style="font-size:12px;color:#6b7280;">원문 표기: ${esc(chem.drugs_raw)}</div>` : ""}
      </div>

      ${
        chem.test_method
          ? `<div class="drug-sub-block">
              <div class="spec-item">
                <div class="spec-item-cat">확인시험 / 정색반응</div>
                <div class="spec-item-body">${esc(chem.test_method)}</div>
              </div>
            </div>`
          : ""
      }
      ${
        chem.action
          ? `<div class="drug-sub-block">
              <div class="spec-item" style="border-left-color: var(--natprod);">
                <div class="spec-item-cat" style="color: var(--natprod);">약리작용 / 특징</div>
                <div class="spec-item-body">${esc(chem.action)}</div>
              </div>
            </div>`
          : ""
      }

      ${
        qAll.length > 0
          ? `<div class="q-collapse-wrap">
              <button class="q-collapse-trigger" data-toggle-qpanel="${esc(panelKey)}">
                <span>📝 연관 기출문제 ${qAll.length}문항 ${isQOpen ? "접기 ▴" : "꺼내보기 ▾"}</span>
                <span class="q-collapse-counts">천연물 ${qNat.length} · 생약 ${qPharm.length} · 식물 ${qBot.length}</span>
              </button>
              ${
                isQOpen
                  ? `<div class="q-collapse-body">
                      <div class="q-tabs">
                        <button class="q-tab-btn ${activeQTab === "all" ? "active" : ""}" data-qpanel="${esc(panelKey)}" data-qtab="all">전체 (${qAll.length})</button>
                        <button class="q-tab-btn ${activeQTab === "natprod" ? "active" : ""}" data-qpanel="${esc(panelKey)}" data-qtab="natprod">천연물화학 (${qNat.length})</button>
                        <button class="q-tab-btn ${activeQTab === "pharmacognosy" ? "active" : ""}" data-qpanel="${esc(panelKey)}" data-qtab="pharmacognosy">생약학 (${qPharm.length})</button>
                        <button class="q-tab-btn ${activeQTab === "botany" ? "active" : ""}" data-qpanel="${esc(panelKey)}" data-qtab="botany">약용식물학 (${qBot.length})</button>
                      </div>
                      ${activeQIds.map((qid) => renderQuestionCardHTML(state.data.questions[qid])).join("")}
                    </div>`
                  : ""
              }
            </div>`
          : ""
      }
    </div>
  `;
}

/* ===========================
   VIEW 3: 과명만 암기 (독립 메뉴)
   =========================== */
function renderFamilyOnlyView(container) {
  const s = state.famOnlySearch.trim().toLowerCase();
  const items = state.data.standalone.family_only.filter((x) => {
    if (state.famOnlyFilter === "main" && !x.main_family_id) return false;
    if (s) return `${x.latin} ${x.ko}`.toLowerCase().includes(s);
    return true;
  });

  container.innerHTML = `
    <div class="page-scroll">
      <div class="page-header">
        <div>
          <h2 class="page-title">🏷️ 생약 과명만 암기 (${items.length} / ${state.data.standalone.family_only.length})</h2>
          <p class="page-sub">라틴 과명 ↔ 한글 과명 집중 암기장입니다. 메인 과는 바로 통합 도감으로 이동할 수 있습니다.</p>
        </div>
        <div class="pill-tabs">
          <input type="text" id="fam-only-search" class="list-filter-input" style="width:220px;" placeholder="라틴명 · 한글 과명 검색..." value="${esc(state.famOnlySearch)}" />
          <button class="pill-btn ${state.famOnlyFilter === "all" ? "active" : ""}" data-fof="all">전체</button>
          <button class="pill-btn ${state.famOnlyFilter === "main" ? "active" : ""}" data-fof="main">메인 과 포함만</button>
          <button class="pill-btn ${state.famOnlyMask ? "active" : ""}" id="toggle-fam-mask">한글 과명 가리기</button>
        </div>
      </div>

      <div class="grid-cards">
        ${items
          .map((item) => {
            const fam = item.main_family_id ? state.familiesById[item.main_family_id] : null;
            return `
              <div class="flash-card" data-flash-card>
                <div class="flash-front" style="font-family: ui-monospace, monospace;">${esc(item.latin)}</div>
                <div class="flash-back ${state.famOnlyMask ? "masked" : ""}">
                  <strong>${esc(item.ko)}</strong>
                  ${fam && fam.family_mnemonic ? `<div style="margin-top:4px;font-size:12px;color:#92400e;">⭐ ${esc(fam.family_mnemonic)}</div>` : ""}
                </div>
                ${
                  fam && fam.drug_ids.length
                    ? `<div style="margin-top:8px;">
                        <button class="q-answer-toggle" data-open-fam="${esc(fam.id)}">해당 과 도감 열기 →</button>
                      </div>`
                    : ""
                }
              </div>`;
          })
          .join("")}
      </div>
    </div>
  `;

  const searchEl = document.getElementById("fam-only-search");
  bindKoreanSafeSearch(searchEl, (val) => {
    state.famOnlySearch = val;
    render();
    const el = document.getElementById("fam-only-search");
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  });

  container.querySelectorAll("[data-fof]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.famOnlyFilter = btn.dataset.fof;
      render();
    });
  });

  document.getElementById("toggle-fam-mask").addEventListener("click", () => {
    state.famOnlyMask = !state.famOnlyMask;
    render();
  });

  container.querySelectorAll("[data-flash-card]").forEach((card) => {
    card.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      const b = card.querySelector(".flash-back");
      if (b) b.classList.toggle("masked");
    });
  });

  container.querySelectorAll("[data-open-fam]").forEach((btn) => {
    btn.addEventListener("click", () => jumpToFamily(btn.dataset.openFam));
  });
}

/* ===========================
   VIEW 4: 생규 일반 · 시액 정리
   =========================== */
function renderSpecGeneralView(container) {
  const s = state.specGenSearch.trim().toLowerCase();
  const items = state.data.standalone.spec_general.filter((x) => {
    if (!s) return true;
    return `${x.front} ${x.back} ${x.source}`.toLowerCase().includes(s);
  });

  container.innerHTML = `
    <div class="page-scroll">
      <div class="page-header">
        <div>
          <h2 class="page-title">🧪 생약규격학 일반 개념 · 시액 (${items.length})</h2>
          <p class="page-sub">개별 생약 1종에 묶이지 않는 공통 시험법, 시액, 정량·순도시험 일반 개념 모음입니다.</p>
        </div>
        <div class="pill-tabs">
          <input type="text" id="spec-gen-search" class="list-filter-input" style="width:240px;" placeholder="시액 · 개념 검색..." value="${esc(state.specGenSearch)}" />
          <button class="pill-btn ${state.specGenMask ? "active" : ""}" id="toggle-spec-mask">뒷면 가리기 (클릭 공개)</button>
        </div>
      </div>

      <div class="grid-cards">
        ${items
          .map(
            (item) => `
          <div class="flash-card" data-flash-card>
            <div style="margin-bottom:6px;"><span class="badge badge-spec">${esc(item.source)}</span></div>
            <div class="flash-front">${esc(item.front)}</div>
            <div class="flash-back ${state.specGenMask ? "masked" : ""}">${esc(item.back)}</div>
          </div>`
          )
          .join("")}
      </div>
    </div>
  `;

  const searchEl = document.getElementById("spec-gen-search");
  bindKoreanSafeSearch(searchEl, (val) => {
    state.specGenSearch = val;
    render();
    const el = document.getElementById("spec-gen-search");
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  });

  document.getElementById("toggle-spec-mask").addEventListener("click", () => {
    state.specGenMask = !state.specGenMask;
    render();
  });

  container.querySelectorAll("[data-flash-card]").forEach((card) => {
    card.addEventListener("click", () => {
      const b = card.querySelector(".flash-back");
      if (b) b.classList.toggle("masked");
    });
  });
}

/* ===========================
   VIEW 5: 독립 문제은행 (이론 + 전체 검색)
   =========================== */
function renderStandaloneQbankView(container) {
  const unlinked = state.data.standalone.unlinked_questions;
  const s = state.qbankSearch.trim().toLowerCase();

  let qids = [];
  if (state.qbankTab === "all_questions") {
    qids = Object.keys(state.data.questions);
  } else {
    qids = unlinked[state.qbankTab] || [];
  }

  const filtered = qids
    .map((id) => state.data.questions[id])
    .filter((q) => {
      if (!s) return true;
      return `${q.front} ${q.back}`.toLowerCase().includes(s);
    });

  const displayed = filtered.slice(0, 150);

  container.innerHTML = `
    <div class="page-scroll">
      <div class="page-header">
        <div>
          <h2 class="page-title">📝 독립 문제은행 (일반 이론 · 미연결 문항)</h2>
          <p class="page-sub">특정 생약/성분과 1:1로 묶이지 않는 일반이론·생합성·선도화합물·형태학 문항입니다.</p>
        </div>
        <input type="text" id="qbank-search" class="list-filter-input" style="width:260px;" placeholder="문제 · 해설 키워드 검색..." value="${esc(state.qbankSearch)}" />
      </div>

      <div class="q-tabs">
        <button class="q-tab-btn ${state.qbankTab === "natprod" ? "active" : ""}" data-qbt="natprod">천연물화학 이론 (${unlinked.natprod.length})</button>
        <button class="q-tab-btn ${state.qbankTab === "botany" ? "active" : ""}" data-qbt="botany">약용식물학 이론 (${unlinked.botany.length})</button>
        <button class="q-tab-btn ${state.qbankTab === "pharmacognosy" ? "active" : ""}" data-qbt="pharmacognosy">생약학 이론 (${unlinked.pharmacognosy.length})</button>
        <button class="q-tab-btn ${state.qbankTab === "all_questions" ? "active" : ""}" data-qbt="all_questions">전체 3과목 문제 (${state.data.stats.total_questions})</button>
      </div>

      <div style="margin-bottom:10px;font-size:12px;color:#6b7280;">
        표시 중: ${displayed.length} / ${filtered.length} 문항 ${filtered.length > 150 ? "(검색어로 좁혀 보세요)" : ""}
      </div>

      ${displayed.map((q) => renderQuestionCardHTML(q, true)).join("")}
    </div>
  `;

  const searchEl = document.getElementById("qbank-search");
  bindKoreanSafeSearch(searchEl, (val) => {
    state.qbankSearch = val;
    render();
    const el = document.getElementById("qbank-search");
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  });

  container.querySelectorAll("[data-qbt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.qbankTab = btn.dataset.qbt;
      render();
    });
  });

  bindDetailInteractions(container);
}

/* ===========================
   SHARED QUESTION CARD + BINDERS
   =========================== */
function renderQuestionCardHTML(q, showLinkedChips = false) {
  if (!q) return "";
  const subjClass =
    q.subject === "botany"
      ? "badge-botany"
      : q.subject === "natprod"
      ? "badge-natprod"
      : "badge-pharm";

  const imgsHTML =
    q.images && q.images.length
      ? `<div class="q-images">
          ${q.images
            .map((fn) => `<img src="./media/${encodeURIComponent(fn)}" alt="문제 이미지" loading="lazy" data-zoom-img="./media/${encodeURIComponent(fn)}" />`)
            .join("")}
        </div>`
      : "";

  const linkedChipsHTML =
    showLinkedChips && (q.linked_drug_ids.length || q.linked_chem_ids.length)
      ? `<div class="chip-list" style="margin-top:8px;">
          ${q.linked_drug_ids
            .slice(0, 5)
            .map((did) => {
              const d = state.drugsById[did];
              return d ? `<button class="link-chip drug-chip" style="padding:3px 8px;font-size:11px;" data-jump-drug="${esc(d.id)}">🌿 ${esc(d.name_ko)}</button>` : "";
            })
            .join("")}
          ${q.linked_chem_ids
            .slice(0, 4)
            .map((cid) => {
              const c = state.chemsById[cid];
              return c ? `<button class="link-chip" style="padding:3px 8px;font-size:11px;" data-jump-chem="${esc(c.id)}">⚗️ ${esc(c.name)}</button>` : "";
            })
            .join("")}
        </div>`
      : "";

  return `
    <div class="q-card">
      <div class="q-card-top">
        <span class="badge ${subjClass}">${esc(q.subject_label)}</span>
      </div>
      <div class="q-front">${esc(q.front)}</div>
      ${imgsHTML}
      <button class="q-answer-toggle" data-toggle-ans>
        ${state.hideAnswers ? "정답 · 해설 보기" : "정답 · 해설 접기"}
      </button>
      <div class="q-back ${state.hideAnswers ? "hidden" : ""}">${esc(q.back)}</div>
      ${linkedChipsHTML}
    </div>
  `;
}

function bindDetailInteractions(container) {
  container.querySelectorAll("[data-reveal]").forEach((el) => {
    el.addEventListener("click", () => el.classList.toggle("revealed"));
  });

  container.querySelectorAll("[data-jump-drug]").forEach((btn) => {
    btn.addEventListener("click", () => openQuickPeekDrug(btn.dataset.jumpDrug));
  });

  container.querySelectorAll("[data-jump-chem]").forEach((btn) => {
    btn.addEventListener("click", () => openQuickPeekChem(btn.dataset.jumpChem));
  });

  container.querySelectorAll("[data-toggle-qpanel]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.toggleQpanel;
      const scrollPane = document.getElementById("family-stream-pane") || container.querySelector(".detail-pane");
      const savedScroll = scrollPane ? scrollPane.scrollTop : 0;
      if (state.openQuestionPanels.has(key)) {
        state.openQuestionPanels.delete(key);
      } else {
        state.openQuestionPanels.add(key);
      }
      render();
      const newPane = document.getElementById("family-stream-pane") || container.querySelector(".detail-pane");
      if (newPane) newPane.scrollTop = savedScroll;
    });
  });

  container.querySelectorAll("[data-qpanel][data-qtab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const scrollPane = document.getElementById("family-stream-pane") || container.querySelector(".detail-pane");
      const savedScroll = scrollPane ? scrollPane.scrollTop : 0;
      state.questionTabByPanel[btn.dataset.qpanel] = btn.dataset.qtab;
      render();
      const newPane = document.getElementById("family-stream-pane") || container.querySelector(".detail-pane");
      if (newPane) newPane.scrollTop = savedScroll;
    });
  });

  container.querySelectorAll("[data-toggle-ans]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const back = btn.nextElementSibling;
      const isHidden = back.classList.toggle("hidden");
      btn.textContent = isHidden ? "정답 · 해설 보기" : "정답 · 해설 접기";
    });
  });

  container.querySelectorAll("[data-zoom-img]").forEach((img) => {
    img.addEventListener("click", () => openImageModal(img.dataset.zoomImg));
  });
}

init().catch((err) => {
  console.error(err);
  document.getElementById("view-container").innerHTML =
    `<div class="loading-state">데이터 로딩 실패: ${esc(err.message)}</div>`;
});
