"use strict";

const exams = window.EXAMS;
const app = document.querySelector("#app");
const dialog = document.querySelector("#confirmation");
const storagePrefix = "architect-practice:v1:";
const letters = "ABCD";
const fallback = new Map();
let year = Number(read("year")) === 113 ? 113 : 114;
let current;
let questionIndex = 0;
let paperPage = 1;
let pane = "questions";
let reviewing = false;
let timer;
let pendingConfirmation;

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(storagePrefix + key)) ?? fallback.get(key);
  } catch {
    return fallback.get(key);
  }
}

function save(key, value) {
  fallback.set(key, value);
  try {
    localStorage.setItem(storagePrefix + key, JSON.stringify(value));
  } catch {
    // The page remains usable when local storage is unavailable.
  }
}

function book(exam) {
  return read(exam.id) ?? { draft: null, entries: [] };
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function timeLimit(exam) {
  return `${exam.minutes / 60} 小時`;
}

function paperAsset(exam, file) {
  return `papers/${exam.id}/${file}`;
}

function examFormat(exam) {
  if (!exam.key.length) return { name: "設計與繪圖", theme: "design", icon: "◇", meta: "紙筆繪圖" };
  if (exam.written.length) return { name: "混合題", theme: "mixed", icon: "≈", meta: `${exam.key.length} 題測驗＋申論` };
  return { name: "測驗題", theme: "choice", icon: "✓", meta: `${exam.key.length} 題測驗` };
}

function navigate(hash) {
  if (location.hash === hash) {
    renderRoute();
  } else {
    location.hash = hash;
  }
}

function draftState(exam, practice) {
  const now = Date.now();
  return {
    started: now, deadline: practice ? null : now + exam.minutes * 60000,
    answers: Array(exam.key.length).fill(""), flagged: [], notes: "", cursor: 0,
  };
}

function hasExpired(run) {
  return run.deadline !== null && run.deadline <= Date.now();
}

function reviewPath(exam, run) {
  return `#review/${exam.id}/${run.started}${run.deadline === null ? "/practice" : ""}`;
}

function grade(exam, answers) {
  return exam.key.map((accepted, index) => accepted.includes("*") || accepted.includes(answers[index]));
}

function score(exam, run) {
  const correct = grade(exam, run.answers).filter(Boolean).length;
  return {
    correct,
    attempted: run.answers.filter(Boolean).length,
    points: Number((correct * exam.points).toFixed(2)),
    total: Math.round(exam.key.length * exam.points),
  };
}

function finish(exam, draftKey) {
  const data = book(exam);
  const draft = data[draftKey];
  if (!draft) return;
  const timedOut = hasExpired(draft);
  const run = { ...draft, submitted: timedOut ? draft.deadline : Date.now(), timedOut };
  data.entries.unshift(run);
  data[draftKey] = null;
  save(exam.id, data);
  if (dialog.open) dialog.close();
  navigate(reviewPath(exam, run));
}

function expirationCheck() {
  const seconds = Math.max(0, Math.ceil((current.run.deadline - Date.now()) / 1000));
  if (!seconds) {
    clearInterval(timer);
    finish(current.exam, current.draftKey);
    return;
  }
  const clock = document.querySelector("#clock");
  clock.textContent = [Math.floor(seconds / 3600), Math.floor(seconds % 3600 / 60), seconds % 60]
    .map(n => String(n).padStart(2, "0")).join(":");
  clock.classList.toggle("urgent", seconds <= 300);
}

function home() {
  const cards = exams.filter(exam => exam.year === year).map(exam => {
    const format = examFormat(exam);
    const data = book(exam);
    const label = data.draft ? (hasExpired(data.draft) ? "查看到期結果" : "繼續模擬考") : "限時模擬考";
    const practiceLabel = data.practice ? "繼續不計時練習" : "不計時練習";
    return `
      <article class="exam-card">
        <p class="card-kind"><span class="card-icon ${format.theme}" aria-hidden="true">${format.icon}</span>${format.name}</p>
        <h3>${exam.subject}</h3>
        <p class="card-meta">${timeLimit(exam)} · ${format.meta}</p>
        <div class="card-action">
          <button class="button" data-action="start" data-id="${exam.id}" aria-label="${label}，${exam.subject}">${label}</button>
          <button class="button secondary" data-action="practice" data-id="${exam.id}" aria-label="${practiceLabel}，${exam.subject}">${practiceLabel}</button>
          ${data.entries.length ? '<span class="status-text">已有作答紀錄</span>' : ""}
        </div>
      </article>`;
  }).join("");
  app.innerHTML = `
    <section class="hero" aria-labelledby="hero-title">
      <div class="hero-plan" aria-hidden="true"><img src="site-plan.webp" alt=""></div>
      <div class="hero-content">
        <p class="eyebrow">第五堂課 · 113／114 年考古題</p>
        <h1 id="hero-title">建築師模擬考</h1>
        <p>可選限時模擬考或不計時練習。交卷後依考選部更正答案檢討測驗題。</p>
        <button class="button primary" data-action="catalog">選擇考卷</button>
      </div>
    </section>
    <section class="catalog" id="catalog" aria-labelledby="catalog-title">
      <div class="section-head">
        <div><h2 id="catalog-title">選擇考卷</h2><p>每個年次皆提供六科正式試題。</p></div>
        <div class="segments" role="group" aria-label="考試年次">
          ${[114, 113].map(option => `<button data-action="year" data-year="${option}" aria-pressed="${option === year}">${option} 年</button>`).join("")}
        </div>
      </div>
      <div class="exam-grid">${cards}</div>
    </section>`;
}

function records() {
  const entries = exams.flatMap(exam => book(exam).entries.map(run => ({ exam, run })))
    .sort((left, right) => right.run.submitted - left.run.submitted);
  app.innerHTML = `
    <h1 class="section-title">作答紀錄</h1>
    <p class="intro">紀錄儲存在目前使用的瀏覽器。</p>
    ${entries.length ? `<div class="record-stack">${entries.map(({ exam, run }) => {
      const result = score(exam, run);
      const summary = exam.key.length ? `測驗得分 ${result.points}／${result.total}` : "已完成設計練習";
      const mode = run.deadline === null ? "不計時練習" : "限時模擬考";
      const date = new Intl.DateTimeFormat("zh-TW", { dateStyle: "medium", timeStyle: "short" }).format(run.submitted);
      return `<article class="record-row panel">
        <div><h2>${exam.year} 年 · ${exam.subject}</h2><p class="small">${date} · ${mode} · ${summary}</p></div>
        <a class="button" href="${reviewPath(exam, run)}">查看檢討</a>
      </article>`;
    }).join("")}</div>` : '<div class="panel empty"><p>目前還沒有交卷紀錄。</p><a href="#home">返回選擇考卷</a></div>'}`;
}

function examShell() {
  const { exam, run } = current;
  const practice = run.deadline === null;
  const result = score(exam, run);
  const reviewSummary = exam.key.length ? `
    <p>測驗題得分</p><p class="score">${result.points}／${result.total} 分</p>
    <p>答對 ${result.correct} 題 · 已作答 ${result.attempted}／${exam.key.length} 題</p>
    ${exam.written.length ? '<p class="small">申論題配分 40 分，請自行檢討。</p>' : ""}`
    : '<p>設計練習已完成。請對照原題核對圖面、文字說明與題目要求。</p>';
  app.innerHTML = `
    <header class="quiz-head">
      <div><p>${exam.year} 年建築師考試 · ${practice ? "不計時練習" : "限時模擬考"}${reviewing ? " · 作答檢討" : ""}</p><h1>${exam.subject}</h1></div>
      <div class="quiz-actions">
        ${reviewing ? `<a class="button secondary" href="#records">作答紀錄</a>
          <a class="button primary" href="${paperAsset(exam, "review.pdf")}" target="_blank" rel="noopener">開啟考後合併卷</a>` :
          `${practice ? "" : '<span id="clock" class="time" role="timer" aria-label="剩餘時間"></span>'}
          <button class="button primary" data-action="submit">交卷</button>`}
      </div>
    </header>
    <div class="quiz-layout">
      <div class="work">
        ${reviewing ? `<section class="panel results" aria-label="作答結果"><h2>${run.timedOut ? "時間到，已自動交卷" : "已交卷"}</h2>${reviewSummary}</section>` : ""}
        <div class="pane-switch" role="group" aria-label="作答區切換">
          ${exam.key.length ? '<button class="button secondary" data-action="pane" data-pane="questions">測驗作答</button>' : ""}
          <button class="button secondary" data-action="pane" data-pane="paper">原卷圖面</button>
          ${exam.written.length ? `<button class="button secondary" data-action="pane" data-pane="writing">${exam.key.length ? "申論作答" : "設計筆記"}</button>` : ""}
        </div>
        <section id="workspace" class="panel"></section>
      </div>
      <aside id="answer-sheet" class="panel side" aria-label="作答進度"></aside>
    </div>`;
  renderWorkspace();
}

function renderWorkspace() {
  for (const button of app.querySelectorAll("[data-pane]")) {
    button.setAttribute("aria-pressed", String(button.dataset.pane === pane));
  }
  const workspace = document.querySelector("#workspace");
  if (pane === "questions") workspace.innerHTML = questionMarkup();
  if (pane === "paper") workspace.innerHTML = paperMarkup();
  if (pane === "writing") workspace.innerHTML = writingMarkup();
  renderProgress();
}

function questionMarkup() {
  const { exam, run } = current;
  const number = questionIndex + 1;
  const question = exam.questions[questionIndex];
  const answer = run.answers[questionIndex];
  const starred = run.flagged.includes(questionIndex);
  const enabledMulti = answer.length > 1;
  const accepted = exam.key[questionIndex];
  const corrected = exam.corrected.includes(number);
  const reviewText = accepted.includes("*") ? "依官方更正，本題一律給分" : accepted.join("／");
  return `
    <div class="panel-head">
      <h2 id="question-heading" tabindex="-1">第 ${number} 題 <span class="small">／ ${exam.key.length}</span></h2>
      <div class="question-links">
        <a href="${paperAsset(exam, `q-${number}.webp`)}" target="_blank" rel="noopener">放大題圖</a>
        <button class="link-button" data-action="paper-question">查看原卷第 ${question.page} 頁</button>
      </div>
    </div>
    <div class="choice-content">
      <img class="question-image" src="${paperAsset(exam, `q-${number}.webp`)}" width="${question.width}" height="${question.height}" alt="${escapeHTML(question.text || `原卷第 ${number} 題圖文`)}">
    </div>
    ${reviewing ? `
      <div class="review-answer">
        <p>你的答案　<strong>${answer || "未作答"}</strong></p>
        <p>給分答案　<strong>${reviewText}</strong></p>
        ${corrected ? '<p class="small">已套用考選部更正答案。</p>' : ""}
      </div>` : `
      <div class="options" role="group" aria-label="選擇答案">${[...letters].map(letter =>
        `<button class="option" data-action="choose" data-letter="${letter}" aria-pressed="${answer.includes(letter)}">${letter}</button>`
      ).join("")}</div>
      <div class="answer-tools small">
        <label><input id="multi" type="checkbox" ${enabledMulti ? "checked" : ""}>允許複選</label>
        <button class="link-button" data-action="clear">清除答案</button>
        <button class="link-button" data-action="flag" aria-pressed="${starred}">${starred ? "取消標記" : "標記待檢查"}</button>
      </div>`}
    <div class="paging">
      <button class="button secondary" data-action="question" data-index="${questionIndex - 1}" ${number === 1 ? "disabled" : ""}>上一題</button>
      <button class="button secondary" data-action="question" data-index="${questionIndex + 1}" ${number === exam.key.length ? "disabled" : ""}>下一題</button>
    </div>`;
}

function paperMarkup() {
  const { exam } = current;
  const page = exam.pages[paperPage - 1];
  return `
    <div class="panel-head">
      <h2>試題原卷 <span class="small">第 ${paperPage}／${exam.pages.length} 頁</span></h2>
      <a href="${paperAsset(exam, "question.pdf")}" target="_blank" rel="noopener">開啟試題 PDF</a>
    </div>
    <img class="paper-image" src="${paperAsset(exam, `page-${paperPage}.webp`)}" width="${page.width}" height="${page.height}" alt="${exam.subject}試題第 ${paperPage} 頁。可開啟原卷 PDF 以放大或閱讀文字。">
    <div class="paging">
      <button class="button secondary" data-action="page" data-page="${paperPage - 1}" ${paperPage === 1 ? "disabled" : ""}>上一頁</button>
      <button class="button secondary" data-action="page" data-page="${paperPage + 1}" ${paperPage === exam.pages.length ? "disabled" : ""}>下一頁</button>
    </div>`;
}

function writingMarkup() {
  const { exam, run } = current;
  const label = exam.key.length ? "申論作答" : "設計筆記";
  return `<div class="written">
    <div class="panel-head"><h2>${label}</h2><button class="link-button" data-action="paper-writing">查看題目</button></div>
    <p class="small">${exam.key.length ? "公式與圖解可用紙筆完成。此區供作答及考後自評。" : "請按原卷要求用紙筆完成圖面。可在此記下構想、配置與檢查事項。"}</p>
    ${reviewing ? `<p class="writing-preview">${escapeHTML(run.notes || "沒有文字紀錄。")}</p>` :
      `<label class="sr-only" for="notes">${label}</label><textarea id="notes" maxlength="50000" placeholder="輸入${label}">${escapeHTML(run.notes)}</textarea>`}
  </div>`;
}

function renderProgress() {
  const { exam, run } = current;
  const count = run.answers.filter(Boolean).length;
  const results = reviewing ? grade(exam, run.answers) : [];
  document.querySelector("#answer-sheet").innerHTML = exam.key.length ? `
    <h2>題號總覽</h2><p class="small" aria-live="polite">已作答 ${count}／${exam.key.length} · 待檢查 ${run.flagged.length}</p>
    <progress class="progress" max="${exam.key.length}" value="${count}" aria-label="測驗題作答進度"></progress>
    <div class="number-grid">${run.answers.map((answer, index) => {
      const flag = run.flagged.includes(index);
      const status = reviewing ? (results[index] ? "correct" : "incorrect") : (answer ? "answered" : "");
      const description = reviewing ? (results[index] ? "得分" : "未得分") : (answer ? "已作答" : "未作答");
      return `<button class="${status} ${flag ? "flagged" : ""}" data-action="question" data-index="${index}" aria-current="${index === questionIndex && pane === "questions"}" aria-label="第 ${index + 1} 題，${description}${flag ? "，待檢查" : ""}">${index + 1}</button>`;
    }).join("")}</div>` : `
    <h2>設計練習</h2><p class="small">原考試時間 ${timeLimit(exam)} · 原卷共 ${exam.pages.length} 頁</p>
    <p class="small">用紙筆完成圖面，並依原題要求逐項檢查。</p>`;
}

function renderRoute() {
  clearInterval(timer);
  const [route, id, runId, reviewMode] = location.hash.slice(1).split("/");
  const review = route === "review";
  const practice = route === "practice" || (review && reviewMode === "practice");
  const draftKey = practice ? "practice" : "draft";
  const exam = exams.find(item => item.id === id);
  const mainNav = route === "records" || review ? "records" : "home";
  for (const link of document.querySelectorAll("[data-nav]")) {
    if (link.dataset.nav === mainNav) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  current = null;
  if (!exam || (route !== "exam" && !review && !practice)) {
    if (route === "records") records();
    else home();
    window.scrollTo(0, 0);
    return;
  }
  const data = book(exam);
  const run = review
    ? data.entries.find(entry => entry.started === Number(runId) && (entry.deadline === null) === practice)
    : data[draftKey];
  if (review && !run) {
    navigate("#records");
    return;
  }
  const actual = run ?? draftState(exam, practice);
  if (!run) {
    data[draftKey] = actual;
    save(exam.id, data);
  }
  if (!review && hasExpired(actual)) {
    finish(exam, draftKey);
    return;
  }
  current = { exam, run: actual, draftKey };
  reviewing = review;
  questionIndex = review ? 0 : actual.cursor;
  paperPage = 1;
  pane = exam.key.length ? "questions" : "paper";
  examShell();
  if (!review && !practice) {
    expirationCheck();
    timer = setInterval(expirationCheck, 250);
  }
  window.scrollTo(0, 0);
}

function saveDraft() {
  const { exam, run, draftKey } = current;
  const data = book(exam);
  if (!reviewing && data[draftKey]?.started === run.started) {
    data[draftKey] = run;
    save(exam.id, data);
  }
}

function showQuestion(index) {
  if (index < 0 || index >= current.exam.key.length) return;
  questionIndex = index;
  if (!reviewing) {
    current.run.cursor = index;
    saveDraft();
  }
  pane = "questions";
  renderWorkspace();
  document.querySelector("#question-heading").focus({ preventScroll: true });
  if (window.matchMedia("(max-width: 640px)").matches) document.querySelector("#workspace").scrollIntoView({ block: "start" });
}

function confirmStart(exam) {
  document.querySelector("#dialog-title").textContent = `開始${exam.subject}`;
  document.querySelector("#dialog-detail").textContent = `本卷考試時間為 ${timeLimit(exam)}。開始後會持續倒數，時間到自動交卷。`;
  document.querySelector("#dialog-submit").textContent = "開始計時";
  pendingConfirmation = () => navigate(`#exam/${exam.id}`);
  dialog.returnValue = "";
  dialog.showModal();
}

function confirmSubmit() {
  const { exam, run, draftKey } = current;
  const unanswered = run.answers.filter(value => !value).length;
  document.querySelector("#dialog-title").textContent = "確定交卷？";
  document.querySelector("#dialog-detail").textContent = unanswered
    ? `還有 ${unanswered} 題未作答。交卷後即可檢討，這次的作答會保存為紀錄。`
    : "交卷後即可檢討，這次的作答會保存為紀錄。";
  document.querySelector("#dialog-submit").textContent = "交卷並檢討";
  pendingConfirmation = () => finish(exam, draftKey);
  dialog.returnValue = "";
  dialog.showModal();
}

dialog.addEventListener("close", () => {
  const callback = pendingConfirmation;
  pendingConfirmation = null;
  if (dialog.returnValue === "confirm") callback?.();
});

app.addEventListener("input", event => {
  if (event.target.id === "notes" && current && !reviewing) {
    if (hasExpired(current.run)) {
      finish(current.exam, current.draftKey);
      return;
    }
    current.run.notes = event.target.value;
    saveDraft();
  }
});

app.addEventListener("click", event => {
  const trigger = event.target.closest("[data-action]");
  if (!trigger) return;
  const action = trigger.dataset.action;
  if (action === "catalog") {
    document.querySelector("#catalog").scrollIntoView({ block: "start" });
    document.querySelector("[data-year][aria-pressed='true']").focus({ preventScroll: true });
  }
  if (action === "year") {
    year = Number(trigger.dataset.year);
    save("year", year);
    home();
    app.querySelector(`[data-year="${year}"]`).focus({ preventScroll: true });
  }
  if (action === "start") {
    const exam = exams.find(item => item.id === trigger.dataset.id);
    if (book(exam).draft) navigate(`#exam/${exam.id}`);
    else confirmStart(exam);
  }
  if (action === "practice") navigate(`#practice/${trigger.dataset.id}`);
  if (!current) return;
  if (!reviewing && hasExpired(current.run)) {
    finish(current.exam, current.draftKey);
    return;
  }
  if (action === "submit") confirmSubmit();
  if (action === "question") showQuestion(Number(trigger.dataset.index));
  if (action === "pane") {
    pane = trigger.dataset.pane;
    renderWorkspace();
  }
  if (action === "page") {
    paperPage = Number(trigger.dataset.page);
    renderWorkspace();
    app.querySelector(`[data-action="page"][data-page="${paperPage + 1}"]:not(:disabled)`)?.focus({ preventScroll: true });
  }
  if (action === "paper-question" || action === "paper-writing") {
    paperPage = action === "paper-question" ? current.exam.questions[questionIndex].page : current.exam.written[0];
    pane = "paper";
    renderWorkspace();
  }
  if (reviewing) return;
  if (action === "choose" || action === "clear") {
    const multi = document.querySelector("#multi").checked;
    const letter = trigger.dataset.letter;
    const previous = current.run.answers[questionIndex];
    let answer = letter ?? "";
    if (action === "choose" && multi) {
      answer = [...letters].filter(option => option === letter ? !previous.includes(option) : previous.includes(option)).join("");
    }
    current.run.answers[questionIndex] = answer;
    saveDraft();
    for (const option of app.querySelectorAll("[data-letter]")) {
      option.setAttribute("aria-pressed", String(answer.includes(option.dataset.letter)));
    }
    renderProgress();
  }
  if (action === "flag") {
    const flags = current.run.flagged;
    const hasFlag = flags.includes(questionIndex);
    current.run.flagged = hasFlag ? flags.filter(index => index !== questionIndex) : [...flags, questionIndex];
    saveDraft();
    trigger.textContent = hasFlag ? "標記待檢查" : "取消標記";
    trigger.setAttribute("aria-pressed", String(!hasFlag));
    renderProgress();
  }
});

window.addEventListener("hashchange", () => {
  if (location.hash !== "#main") renderRoute();
});
renderRoute();
