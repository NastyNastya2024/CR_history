/* Запускается из auth.js после успешного входа */
window.startApp = function () {
  "use strict";
  if (window.__appStarted) return;
  window.__appStarted = true;
  const D = window.DEMO;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  /* ---------- форматирование ---------- */
  const nf = new Intl.NumberFormat("ru-RU");
  const NB = " ";
  const rub = (v) => nf.format(Math.round(v)) + NB + "₽";
  const short = (v) => {
    const a = Math.abs(v);
    if (a >= 1e6) return (v / 1e6).toLocaleString("ru-RU", { maximumFractionDigits: 2 }) + NB + "млн" + NB + "₽";
    if (a >= 1e3) return nf.format(Math.round(v / 1e3)) + NB + "тыс" + NB + "₽";
    return rub(v);
  };
  const round1k = (v) => Math.round(v / 1000) * 1000;
  const pct = (v) => v.toLocaleString("ru-RU", { maximumFractionDigits: 1 }) + NB + "%";
  const fmtPP = (v) => v.toLocaleString("ru-RU", { maximumFractionDigits: 1 }) + NB + "п.п.";
  const plural = (n, a, b, c) => { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 10 || h >= 20) ? b : c; };
  const termText = (m) => (m % 12 === 0 ? `${m / 12}${NB}${plural(m / 12, "год", "года", "лет")}` : `${m}${NB}мес`);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  /* ---------- финансы ---------- */
  const annuity = (P, ratePct, n) => { const r = ratePct / 1200; return r === 0 ? P / n : (P * r) / (1 - Math.pow(1 + r, -n)); };
  const monthsLeft = (P, ratePct, A) => { const r = ratePct / 1200; return -Math.log(1 - (P * r) / A) / Math.log(1 + r); };


  /* ---------- даты ---------- */
  const DAY = 864e5;
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const addDays = (n) => new Date(today.getTime() + n * DAY);
  const fmtD = (d) => d.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
  const daysLeft = (d) => Math.round((d.getTime() - today.getTime()) / DAY);
  const leftText = (d) => { const n = daysLeft(d); return n <= 0 ? "истекает сегодня" : n === 1 ? "остался 1 день" : `${n} ${plural(n, "день", "дня", "дней")} до конца срока`; };

  const loanById = Object.fromEntries(D.loans.map((l) => [l.id, l]));
  const bankById = Object.fromEntries(D.banks.map((b) => [b.id, b]));
  const active = D.loans.filter((l) => l.balance > 0);
  const totalDebt = active.reduce((s, l) => s + l.balance, 0);
  const totalPay = active.reduce((s, l) => s + l.payment, 0);
  const totalOrig = active.reduce((s, l) => s + l.original, 0);
  const avgRate = active.reduce((s, l) => s + l.balance * l.rate, 0) / totalDebt;
  const pdnOf = (pay) => Math.round((pay / D.client.incomeCpg) * 100);
  const pdn = pdnOf(totalPay);

  /* ---------- состояние ---------- */
  const DEFAULT = { picked: ["alfa", "tbank"], term: 60, cash: 0, focus: null, scenario: "new", offers: [], archive: [], request: null, chosen: null, leadId: null };
  /* v6: три пожелания клиента — срок, ставка, платёж. У каждого направление: −1 «меньше», 0 «не важно», +1 «больше».
     Пожелания общие для обоих сценариев (рефинансирование и новый кредит) и сохраняются при переключении. */
  const GOAL_ORDER = ["term", "rate", "pay"];
  const PREF_DEFAULT = { term: 0, rate: 0, pay: -1 };
  const PREF = Object.assign({}, PREF_DEFAULT);
  const has = (g) => PREF[g] !== 0;
  const goals = () => GOAL_ORDER.filter(has);
  const PARAM = { term: "Срок кредита", rate: "Ставка кредита", pay: "Ежемесячный платёж" };
  const wishText = (g) => ({ term: "срок", rate: "ставка", pay: "платёж" })[g] + " " + (PREF[g] < 0 ? (g === "rate" ? "ниже" : "меньше") : (g === "rate" ? "выше" : "больше"));
  const todayText = new Date().toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }).replace(/\s?г\.?$/, "");
  const S = JSON.parse(JSON.stringify(DEFAULT));
  let optionOn = false; // запасной функционал «опцион»: включается флажком в демо-полосе
  let selfBan = "none"; // самозапрет (демо): none | banks (запрет только для банков) | full (полный запрет)

  /* Самозапрет проверяется онлайн-запросом в КИ: показываем статус и условия по справочнику кодов,
     учитываем дату вступления в силу снятия и период охлаждения. При запрете запрос банкам не уходит. */
  const SB = { banks: { title: "Установлен самозапрет: только для банков", cond: "Банки не смогут выдать кредит, запрет не касается МФО." },
               full: { title: "Установлен самозапрет: полный запрет", cond: "Запрет действует для банков и МФО." } };
  function banItem() {
    if (selfBan === "none") return `<li class="is-ok"><b>Самозапрета на кредиты нет</b><small>Проверено по КИ ${todayText}</small></li>`;
    const b = SB[selfBan], d = D.selfBan;
    return `<li class="is-bad"><b>${b.title}</b><small>${b.cond} Установлен ${d.since}. Снятие запрета вступает в силу не сразу: дата и период охлаждения указаны в вашей КИ. Пока запрет действует, банки откажут, поэтому запрос не отправляем. <a class="link" href="#">Как снять запрет на Госуслугах</a></small></li>`;
  }
  const blockedByBan = () => selfBan !== "none";

  /* ---------- предложения банков: хранятся, пока действуют ---------- */
  function makeOffer(b, received, validUntil, extra) {
    return Object.assign({ id: b.id, bank: b.bank, mark: b.mark, color: b.color, rate: b.offer.rate, amountMax: b.offer.amountMax, termMax: b.offer.termMax, receivedAt: received, validUntil, fresh: false, improved: false }, extra || {});
  }
  function seedScenario(sc) {
    S.offers = []; S.archive = []; S.request = null; S.chosen = null; S.focus = null;
    if (sc === "saved") S.offers = D.savedOffers.map((x) => makeOffer(bankById[x.bank], addDays(-x.receivedAgo), addDays(x.validIn)));
    if (sc === "expired") S.offers = D.savedOffers.map((x, i) => makeOffer(bankById[x.bank], addDays(-x.receivedAgo - 8), addDays(-1 - i)));
  }
  const validOffers = () => S.offers.filter((o) => daysLeft(o.validUntil) >= 0);
  const expiredOffers = () => S.offers.filter((o) => daysLeft(o.validUntil) < 0);
  const ownBank = (bankName, loans) => loans.some((l) => l.bank === bankName);
  const cutoffFail = (b) => !!(b.cutoff && b.cutoff.metric === "pdn" && pdn > b.cutoff.max);
  const fits = (o, principal, loans) => o.amountMax >= principal && !ownBank(o.bank, loans);
  // Решение встречи 02.12: «лучшее» предложение не определяем. Расчёт «сейчас → после» идёт по тому предложению,
  // которое выбрал клиент (S.focus); пока не выбрано, показываем только текущие значения.
  function focusOffer(principal, loans) {
    return S.focus ? validOffers().find((o) => o.id === S.focus && fits(o, principal, loans)) || null : null;
  }

  // offerOv: undefined — предложение, выбранное клиентом (или нет), null — без предложения, объект — конкретное
  function calc(offerOv, termOverride) {
    const loans = S.picked.map((id) => loanById[id]);
    if (!loans.length) return null;
    const base = loans.reduce((s, l) => s + l.balance, 0);
    const curPay = loans.reduce((s, l) => s + l.payment, 0);
    const curInterest = loans.reduce((s, l) => s + (l.payment * monthsLeft(l.balance, l.rate, l.payment) - l.balance), 0);
    const curMonths = Math.max(...loans.map((l) => monthsLeft(l.balance, l.rate, l.payment)));
    const curRate = loans.reduce((s, l) => s + l.balance * l.rate, 0) / base;
    const extra = S.cash;
    const principal = base + extra;
    const offer = offerOv === undefined ? focusOffer(principal, loans) : offerOv;
    const out = { loans, base, curPay, curInterest, curMonths, curRate, extra, principal, offer };
    if (!offer) return out;
    const term = termOverride || Math.min(S.term, offer.termMax);
    const newPay = annuity(principal, offer.rate, term);
    const refiPay = annuity(base, offer.rate, term);
    const refiInterest = refiPay * term - base;
    return Object.assign(out, {
      term, newPay, newInterest: newPay * term - principal, refiPay, refiInterest,
      payDiff: curPay - newPay, intDiff: curInterest - refiInterest,
      pdnAfter: pdnOf(totalPay - curPay + newPay)
    });
  }

  // расчёт для подсказки по сроку: по выбранному предложению, а если не выбрано — по первому подходящему (только для подсказки)
  function termCalc(t) {
    const c = calc(undefined, t);
    if (c && !c.offer) {
      const o = validOffers().find((x) => fits(x, c.principal, c.loans));
      if (o) return calc(o, t);
    }
    return c;
  }
  // Срок запроса по пожеланиям клиента
  function recommendTerm() {
    const c0 = termCalc(60);
    const remain = c0 ? Math.max(12, Math.min(60, Math.ceil(c0.curMonths / 3) * 3)) : 36;
    if (PREF.term < 0) {
      const cur = c0 ? Math.round(c0.curMonths) : 24;
      return { term: Math.max(12, Math.floor((cur - 1) / 3) * 3), note: cur <= 12 ? "короче 1 года банки не дают" : "короче, чем у текущих кредитов" };
    }
    if (PREF.term > 0) return { term: 60, note: "дольше, чем у текущих кредитов (максимум 5 лет)" };
    const wantPay = PREF.pay < 0, wantRate = PREF.rate < 0, payUp = PREF.pay > 0;
    if (wantPay && !wantRate) return { term: 60, note: "самый длинный срок — самый низкий платёж" };
    if (payUp && !wantPay) return { term: Math.max(12, remain - 3), note: "короче срок — выше платёж, меньше переплата" };
    if (wantRate && !wantPay) return { term: remain, note: "как у текущих кредитов — меньше переплата" };
    if (wantPay && wantRate) {
      if (c0 && c0.offer) {
        for (let t = 60; t >= 12; t -= 3) {
          const c = termCalc(t);
          if (c.payDiff > 0 && c.intDiff >= 0) return { term: t, note: "платёж ниже и переплата не растёт" };
        }
        return { term: remain, note: "обе цели сразу недостижимы — приоритет переплате" };
      }
      return { term: remain, note: "подберём по предложениям банков" };
    }
    return { term: remain, note: "как у текущих кредитов" };
  }

  // Совпадает ли результат по предложению с пожеланием клиента (направление относительно текущих кредитов)
  function goalStatus(c) {
    const cmp = (d, diff) => (d < 0 ? diff < 0 : d > 0 ? diff > 0 : true);
    return {
      term: { ok: cmp(PREF.term, c.term - Math.round(c.curMonths)) },
      rate: { ok: cmp(PREF.rate, Math.round((c.offer.rate - c.curRate) * 10)) },
      pay: { ok: cmp(PREF.pay, Math.round(c.newPay - c.curPay)) }
    };
  }

  function gainText(cc) {
    const parts = [];
    if (has("pay")) parts.push(`${cc.payDiff >= 0 ? "−" : "+"}${short(round1k(Math.abs(cc.payDiff)))} в месяц`);
    if (has("rate")) parts.push(`ставка ${pct(cc.offer.rate)}`);
    if (has("term")) parts.push(`срок ${termText(cc.term)}`);
    if (cc.extra) parts.push(`+${short(cc.extra)} на руки`);
    if (!parts.length) parts.push(`платёж ${short(cc.newPay)}/мес`);
    return parts.join(" · ");
  }

  /* ---------- 0. Заголовок ---------- */
  function renderHeader() {
    const c = calc(), valid = validOffers(), exp = expiredOffers();
    $("#saveEyebrow").innerHTML = `${D.client.firstName}, данные на ${todayText}`;
    const req = S.request;
    const reqDone = req && req.answers.length === req.sent.length;
    if (valid.length) {
      const first = valid.map((o) => o.validUntil).sort((a, b) => a - b)[0];
      $("#saveTitle").innerHTML = c && c.offer
        ? `Расчёт по предложению ${c.offer.bank}: <span class="nowrap">${gainText(c)}</span>`
        : `У вас есть предложения банков: ${valid.length}`;
      $("#saveSource").innerHTML = `Это реальные ответы банков, а не оценка. Выберите любое: порядок в списке — только подсказка, «лучшее» мы за вас не выбираем. Ближайшее предложение действует до <b>${fmtD(first)}</b>. Условия могли измениться, нажмите «Смотреть новые», чтобы обновить список.`;
    } else if (exp.length) {
      const last = exp.map((o) => o.validUntil).sort((a, b) => b - a)[0];
      $("#saveTitle").textContent = "Прошлые предложения банков устарели";
      $("#saveSource").innerHTML = `Срок действия закончился ${fmtD(last)}. Мы перенесли их в архив. Нажмите «Смотреть новые», чтобы получить актуальные условия.`;
    } else if (reqDone) {
      $("#saveTitle").textContent = "Банки пока не дали предложений";
      $("#saveSource").innerHTML = `Подробности — в разделе <a class="link" href="#apps">«Мои заявки»</a>. Попробуйте позже: условия банков меняются.`;
    } else {
      $("#saveTitle").innerHTML = `Сейчас вы платите по кредитам <span class="nowrap">${short(totalPay)}</span> в месяц`;
      $("#saveSource").innerHTML = `Экономию мы заранее не оцениваем: условия рефинансирования называют сами банки. Запрос уйдёт в ${D.banks.length} банков, но только с набором обезличенных показателей — без ФИО, паспорта и телефона.`;
    }
  }

  /* ---------- 1. Главный блок ---------- */
  function renderPick() {
    $("#loanPick").innerHTML = active.map((l) => {
      const can = l.refi === "can", on = can && S.picked.includes(l.id);
      const status = can ? "" : `<p class="pick__note">${l.refi === "unavailable" ? (l.refiNote || "Сейчас недоступен") : "Не рефинансируется · учтён в нагрузке"}</p>`;
      return `
      <li class="pick__item ${on ? "is-on" : ""} ${can ? "" : "is-off"}">
        <label>
          <input type="checkbox" value="${l.id}" ${on ? "checked" : ""} ${can ? "" : "disabled"}>
          <span class="pick__box" aria-hidden="true"></span>
          <span class="pick__main"><b>${l.kind} · ${l.bank}</b><small>${short(l.balance)} · ${short(l.payment)}/мес</small></span>
          <span class="pick__rate ${can ? "neg" : ""}"><small>ставка</small>${pct(l.rate)}</span>
        </label>
        ${status}
      </li>`;
    }).join("");
  }
  $("#loanPick").addEventListener("change", (e) => {
    const id = e.target.value;
    S.picked = e.target.checked ? [...new Set([...S.picked, id])] : S.picked.filter((x) => x !== id);
    renderAll();
  });

  /* v6. Вверху страницы: 1) выбор сценария — «Рефинансировать текущие кредиты» / «Получить новый кредит»;
     2) три пожелания с направлением «меньше / не важно / больше»: срок, ставка, ежемесячный платёж. */
  $$(".scen").forEach((el) => el.addEventListener("click", (e) => {
    const b = e.target.closest(".scen__btn"); if (!b) return;
    if (b.dataset.scen !== view) setView(b.dataset.scen);
  }));
  $$(".prefs").forEach((el) => el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-p]"); if (!b) return;
    setPref(b.dataset.p, +b.dataset.d);
  }));
  function setPref(p, d) {
    PREF[p] = d;
    if (view === "new" && p === "term" && d !== 0) NC.term = d < 0 ? 36 : 84; // срок нового кредита: короче / длиннее
    S.term = recommendTerm().term;
    renderAll();
  }
  function applyPrefs() { S.term = recommendTerm().term; renderAll(); }
  function renderGoals() {
    $$(".scen__btn").forEach((x) => { const on = x.dataset.scen === view; x.classList.toggle("is-active", on); x.setAttribute("aria-pressed", on); });
    // опорная точка для подсказок: рефинансирование — выбранные текущие кредиты, новый кредит — сравнение предложений между собой
    const c = view === "refi" ? calc(null) : null;
    const now = {
      term: c ? `сейчас ${Math.round(c.curMonths)} мес` : "",
      rate: c ? `сейчас ${pct(c.curRate)}` : "",
      pay: c ? `сейчас ${short(c.curPay)}/мес` : ""
    };
    const dirs = [[-1, "Меньше"], [0, "Не важно"], [1, "Больше"]];
    const html = `
      <div class="prefs__head"><b>Что для вас важно?</b><small>${view === "refi" ? "Меняем относительно ваших текущих кредитов" : "Сравниваем предложения банков между собой"}</small></div>
      ${GOAL_ORDER.map((g) => `
      <div class="pref" role="group" aria-label="${PARAM[g]}">
        <div class="pref__name"><b>${PARAM[g]}</b><small>${view === "refi" ? now[g] : ""}</small></div>
        <div class="pref__seg">${dirs.map(([d, label]) => `<button type="button" class="pref__btn ${PREF[g] === d ? "is-active" : ""} ${d === 0 ? "is-neutral" : ""}" data-p="${g}" data-d="${d}" aria-pressed="${PREF[g] === d}">${d < 0 && g === "rate" ? "Ниже" : d > 0 && g === "rate" ? "Выше" : label}</button>`).join("")}</div>
      </div>`).join("")}`;
    $$(".prefs").forEach((el) => (el.innerHTML = html));
  }
  $("#termRange").addEventListener("input", (e) => { S.term = +e.target.value; renderSave(); renderOffers(); });
  $("#cashRange").addEventListener("input", (e) => { S.cash = +e.target.value; renderSave(); renderOffers(); });

  function renderSave() {
    const c = calc();
    const rec = recommendTerm();
    $("#termRange").value = S.term; $("#termOut").textContent = termText(S.term);
    $("#termHint").textContent = S.term === rec.term ? `· рекомендуем: ${rec.note}` : `· рекомендуем ${termText(rec.term)}`;
    $("#termHint").classList.toggle("is-off", S.term !== rec.term);
    $("#cashRange").max = D.maxExtraCash; $("#cashRange").value = S.cash;
    $("#cashOut").textContent = short(S.cash); $("#cashMax").textContent = short(D.maxExtraCash);
    $("#pickedSum").textContent = c ? `${short(c.base)} · ${short(c.curPay)}/мес` : "";
    const hasSaved = S.offers.length > 0;
    $("#stickyBtn").textContent = hasSaved ? "Смотреть новые" : "Узнать условия банков";

    if (!c) {
      $("#stickyLabel").textContent = "Экономия"; $("#stickyValue").textContent = "—";
      $("#saveResult").innerHTML = `<p class="empty">Отметьте хотя бы один потребительский кредит слева — покажем, что предложат банки.</p>
        <button class="btn btn--secondary btn--block" type="button" data-view-switch="new">Нет подходящих кредитов? Получить новый кредит</button>`;
      return;
    }

    /* Предложение не выбрано (или предложений нет): показываем только текущую нагрузку, без оценок «сколько можно сэкономить» */
    if (!c.offer) {
      const nOff = validOffers().length;
      const plain = (label, v, sub) => `<div class="res-tile"><span class="res-tile__label">${label}</span><span class="res-tile__value">${v}</span><span class="res-tile__sub">${sub}</span></div>`;
      const zone = pdn < 50 ? "безопасный уровень" : pdn < 80 ? "повышенная нагрузка" : "критичная нагрузка";
      $("#stickyLabel").textContent = "Платёж сейчас"; $("#stickyValue").textContent = short(c.curPay);
      $("#saveResult").innerHTML = `
        <p class="res-eyebrow">Что у вас сейчас по выбранным кредитам</p>
        <div class="res-tiles">
          ${plain("Платёж в месяц", short(c.curPay), `${c.loans.length} ${plural(c.loans.length, "кредит", "кредита", "кредитов")}`)}
          ${plain("Переплата", short(c.curInterest), "процентов осталось выплатить")}
          ${plain("Нагрузка (ПДН)", pdn + "%", zone)}
        </div>
        <table class="cmp">
          <thead><tr><th></th><th>Сейчас</th><th>После рефинансирования</th></tr></thead>
          <tbody>
            <tr><th>Платёж в месяц</th><td>${short(c.curPay)}</td><td class="is-new">${nOff ? "выберите предложение" : "покажут банки"}</td></tr>
            <tr><th>Ставка, годовых</th><td>ставка ${pct(c.curRate)}<small>средняя по ${c.loans.length} ${plural(c.loans.length, "кредиту", "кредитам", "кредитам")}</small></td><td class="is-new">${nOff ? "выберите предложение" : "покажут банки"}</td></tr>
            <tr><th>Срок</th><td>${Math.round(c.curMonths)}${NB}мес</td><td class="is-new">${termText(S.term)}, как запросите</td></tr>
            <tr><th>Проценты к выплате</th><td>${short(c.curInterest)}</td><td class="is-new">${nOff ? "выберите предложение" : "покажут банки"}</td></tr>
          </tbody>
        </table>
        <p class="verdict verdict--info">${nOff ? `Предложений банков: ${nOff}. Выберите любое в списке ниже, и мы покажем расчёт «сейчас → после». Какое «лучшее», мы за вас не решаем.` : `${expiredOffers().length ? "Прошлые предложения устарели. " : ""}Выгоду покажем по реальным предложениям банков: заранее мы её не оцениваем.`}</p>
        ${nOff ? `<a class="btn btn--secondary btn--lg btn--block" href="#offers">К предложениям банков</a>` : ""}
        <button class="btn ${nOff ? "btn--text" : "btn--primary btn--lg"} btn--block" type="button" data-start>${hasSaved ? "Смотреть новые предложения" : "Узнать условия банков"}</button>
        <p class="fine">Бесплатно. Банкам уйдёт только набор обезличенных показателей. Ответ обычно за 1–2 минуты.</p>`;
      return;
    }

    const o = c.offer;
    const st = goalStatus(c);
    const tile = (g, label, valueTxt, sub, good) => `
      <div class="res-tile ${has(g) ? "is-goal" : ""} ${good ? "is-good" : "is-bad"}">
        <span class="res-tile__label">${label}${has(g) ? `<i class="res-tile__tag">ваше пожелание: ${wishText(g)}</i>` : ""}</span>
        <span class="res-tile__value">${valueTxt}</span>
        <span class="res-tile__sub">${sub}</span>
      </div>`;
    const tiles =
      tile("pay", "Платёж в месяц", (c.payDiff >= 0 ? "−" : "+") + short(round1k(Math.abs(c.payDiff))), `${short(c.curPay)} → ${short(c.newPay)}`, st.pay.ok) +
      tile("rate", "Ставка, годовых", pct(o.rate), `сейчас ${pct(c.curRate)} (средняя)`, st.rate.ok) +
      tile("term", "Срок", termText(c.term), `сейчас ${Math.round(c.curMonths)}${NB}мес`, st.term.ok);

    const G = goals(), missed = G.filter((g) => !st[g].ok);
    let verdict;
    if (!G.length) {
      verdict = `<p class="verdict verdict--info">Пожеланий не задано: сравните условия и выберите любое предложение. Банк сам погасит выбранные кредиты, останется один платёж.</p>`;
    } else if (!missed.length) {
      verdict = `<p class="verdict verdict--ok">${G.length > 1 ? "Все пожелания выполнены" : "Пожелание выполнено"} (${G.map(wishText).join(", ")}). Банк сам погасит выбранные кредиты, останется один платёж.</p>`;
    } else {
      const conflict = (PREF.term < 0 && PREF.pay < 0) || (PREF.term > 0 && PREF.pay > 0) ? " Срок и платёж обычно меняются в разные стороны: короче срок — выше платёж." : "";
      verdict = `<p class="verdict verdict--warn">Не совпало с пожеланием: ${missed.map(wishText).join(", ")}.${conflict} Измените срок, набор кредитов или выберите другое предложение.</p>`;
    }
    if (c.payDiff > 0 && c.intDiff < 0) verdict += `<p class="verdict verdict--warn">Платёж ниже, но переплата вырастет на ${short(-c.intDiff)}. Чтобы переплата не росла, выберите срок ${termText(recommendTerm().term)} или короче.</p>`;

    const loansLine = c.loans.map((l) => `${l.bank} ${rub(l.payment)}`).join(" + ");
    const loansBal = c.loans.map((l) => rub(l.balance)).join(" + ");
    const loansInt = c.loans.map((l) => `${l.bank} ${short(l.payment * monthsLeft(l.balance, l.rate, l.payment) - l.balance)} (ещё ${Math.round(monthsLeft(l.balance, l.rate, l.payment))} мес)`).join(", ");

    $("#saveResult").innerHTML = `
      <p class="res-eyebrow">Расчёт по выбранному предложению: ${o.bank} · действует до ${fmtD(o.validUntil)} <button class="link" type="button" data-unfocus>Снять выбор</button> · <a class="link" href="#offers">Все предложения</a></p>
      <div class="res-tiles">${tiles}</div>
      <table class="cmp">
        <thead><tr><th></th><th>Сейчас</th><th>После</th></tr></thead>
        <tbody>
          <tr><th>Платёж в месяц</th><td>${short(c.curPay)}</td><td class="is-new">${short(c.newPay)}</td></tr>
          <tr><th>Ставка, годовых</th><td>ставка ${pct(c.curRate)}<small>средняя по ${c.loans.length} ${plural(c.loans.length, "кредиту", "кредитам", "кредитам")}</small></td><td class="is-new">ставка ${pct(o.rate)}<small>предложение ${o.bank}</small></td></tr>
          <tr><th>Срок</th><td>${Math.round(c.curMonths)}${NB}мес</td><td class="is-new">${termText(c.term)}</td></tr>
          <tr><th>Проценты к выплате</th><td>${short(c.curInterest)}</td><td class="is-new">${short(c.refiInterest)}</td></tr>
          ${c.extra ? `<tr><th>Деньги на руки</th><td>—</td><td class="is-new">${short(c.extra)}</td></tr>` : ""}
          <tr><th>Кредитов</th><td>${c.loans.length}</td><td class="is-new">1</td></tr>
          <tr><th>Нагрузка (ПДН)</th><td>${pdn}%</td><td class="is-new">${c.pdnAfter}%</td></tr>
        </tbody>
      </table>
      ${verdict}
      <details class="how">
        <summary>Как мы посчитали</summary>
        <ol class="how__list">
          <li><b>Сейчас платите</b> ${loansLine} = <b>${rub(c.curPay)}</b> в месяц.</li>
          <li><b>Новый кредит</b> закроет остатки ${loansBal}${c.extra ? ` и даст ${rub(c.extra)} на руки` : ""} — всего <b>${rub(c.principal)}</b>. Ставка по предложению ${o.bank}: <b>${pct(o.rate)}</b>, срок ${termText(c.term)}, платежи равными долями — <b>${rub(c.newPay)}</b> в месяц.</li>
          <li><b>Платёж:</b> ${rub(c.curPay)} − ${rub(c.newPay)} = <b class="${c.payDiff >= 0 ? "pos" : "neg"}">${c.payDiff >= 0 ? "" : "−"}${rub(Math.abs(c.payDiff))}</b> ${c.payDiff >= 0 ? "экономии" : "переплаты"} в месяц.</li>
          <li><b>Переплата:</b> по текущим кредитам осталось заплатить процентов ${short(c.curInterest)} — ${loansInt}. По новому кредиту на ту же сумму проценты составят ${short(c.refiInterest)}. Разница — <b class="${c.intDiff >= 0 ? "pos" : "neg"}">${c.intDiff >= 0 ? "экономия " : "рост "}${short(Math.abs(c.intDiff))}</b>.${c.extra ? ` Проценты за деньги сверху (${short(c.newInterest - c.refiInterest)}) в сравнение не входят.` : ""}</li>
          <li><b>Нагрузка (ПДН):</b> ${pdn}% → ${c.pdnAfter}% от дохода ${short(D.client.incomeCpg)}. Учтены все ваши кредиты, в том числе те, которые не рефинансируются.</li>
        </ol>
        <p class="how__note">Расчёт по реальному предложению банка, без страховок и комиссий. Точные условия банк покажет в договоре.</p>
      </details>
      <button class="btn btn--primary btn--lg btn--block" type="button" data-go="${o.id}">Перейти на сайт банка · ${o.bank}</button>
      <button class="btn btn--secondary btn--block" type="button" data-start>Смотреть новые предложения</button>
      <p class="fine">Предложение действует до ${fmtD(o.validUntil)} (${leftText(o.validUntil)}). Не готовы решать сейчас — приходите позже: мы сохраним актуальные предложения.</p>`;

    const main = goals()[0] || "pay";
    $("#stickyLabel").textContent = { pay: "Платёж в месяц", rate: "Ставка", term: "Срок" }[main];
    $("#stickyValue").textContent = main === "pay" ? (c.payDiff >= 0 ? "−" : "+") + short(round1k(Math.abs(c.payDiff))) : main === "rate" ? pct(o.rate) : termText(c.term);
  }

  /* ---------- 2. Предложения банков ---------- */
  // Порядок показа (решение встречи 02.12): одна цель — первым то, что лучше подходит цели; несколько целей — без ранжирования
  // (порядок банков в справочнике). Выбор клиента не ограничивается порядком.
  const bankIdx = (o) => D.banks.findIndex((b) => b.id === o.id);
  function orderOffers(valid, c) {
    const okList = valid.filter((o) => c && fits(o, c.principal, c.loans) && o.amountMax >= c.principal);
    const rest = valid.filter((o) => !okList.includes(o));
    okList.sort((a, b) => bankIdx(a) - bankIdx(b)); rest.sort((a, b) => bankIdx(a) - bankIdx(b));
    let firstFits = false;
    if (goals().length === 1 && okList.length > 1) {
      const g = goals()[0];
      const key = g === "pay" ? (o) => calc(o).newPay : g === "rate" ? (o) => o.rate : (o) => calc(o).term;
      okList.sort((a, b) => PREF[g] * (key(a) - key(b)));
      firstFits = key(okList[0]) !== key(okList[okList.length - 1]); // если у всех одинаково — «первого» нет
    }
    return { list: [...okList, ...rest], firstFits };
  }
  // какие пожелания клиента совпадают с предложением (только факт, без рейтинга)
  function goalMarks(cc) {
    const st = goalStatus(cc), G = goals();
    if (!G.length) return "";
    const yes = G.filter((g) => st[g].ok).map(wishText), no = G.filter((g) => !st[g].ok).map(wishText);
    return `<p class="offer__marks">${yes.length ? `<span class="mark mark--ok">Совпадает: ${yes.join(", ")}</span>` : ""}${no.length ? `<span class="mark mark--no">Не совпадает: ${no.join(", ")}</span>` : ""}</p>`;
  }

  function renderOffers() {
    const c = calc();
    const valid = validOffers(), exp = expiredOffers();
    const req = S.request;
    const running = req && req.answers.length < req.sent.length;
    const acts = [];
    if (valid.length && optionOn && !running) acts.push(`<button class="btn btn--text btn--sm" type="button" data-option>Улучшить условия</button>`);
    if (S.offers.length || (req && req.answers.length)) acts.push(`<button class="btn btn--secondary btn--sm" type="button" data-start>${running ? "Идёт запрос…" : "Смотреть новые"}</button>`);
    $("#offersAct").innerHTML = acts.join("");

    if (!valid.length) {
      $("#offersHint").textContent = exp.length ? "Срок действия предложений закончился" : "Предложений пока нет";
      $("#offersList").innerHTML = `
        <div class="card banks-empty">
          <div>
            <h3 class="h3">${exp.length ? "Получите актуальные предложения" : `Узнайте условия в ${D.banks.length} банках одним запросом`}</h3>
            <p class="muted">${exp.length ? "Старые предложения перенесены в архив. Новый запрос займёт 1–2 минуты." : "Банки получат только обезличенные показатели и сами решат, готовы ли предложить условия. Каждый банк указывает, до какой даты действует его предложение."}</p>
          </div>
          <ul class="bank-row">${D.banks.map((b) => `<li><span class="bank-mark" style="--bank:${b.color}">${b.mark}</span>${b.bank}</li>`).join("")}</ul>
          <button class="btn btn--primary" type="button" data-start>${exp.length ? "Смотреть новые" : "Узнать условия"}</button>
        </div>`;
    } else {
      const oldest = valid.map((o) => o.receivedAt).sort((a, b) => a - b)[0];
      $("#offersHint").textContent = running ? `Обновляем: ответили ${req.answers.length} из ${req.sent.length}` : `Получены ${fmtD(oldest)} · до конца срока можно перейти в банк`;
      const { list, firstFits } = orderOffers(valid, c);
      $("#offersList").innerHTML = list.map((o, i) => {
        const own = ownBank(o.bank, c ? c.loans : []);
        const tooSmall = c && o.amountMax < c.principal;
        const dim = own || tooSmall;
        const cc = c && !dim ? calc(o) : null;
        const soon = daysLeft(o.validUntil) <= 2;
        const picked = c && c.offer && c.offer.id === o.id;
        const top = firstFits && i === 0 && !dim;
        let gain = "";
        if (own) gain = `<p class="offer__no">Не рефинансирует собственный кредит</p>`;
        else if (tooSmall) gain = `<p class="offer__no">Максимальная сумма ${short(o.amountMax)} меньше нужной ${short(c.principal)}</p>`;
        else if (cc) gain = `<div class="offer__gain"><b class="pos">${gainText(cc)}</b><span>платёж ${short(cc.newPay)}/мес на ${termText(cc.term)}</span></div>${goalMarks(cc)}`;
        return `
        <article class="offer card ${dim ? "is-dim" : ""} ${top ? "is-top" : ""} ${picked ? "is-picked" : ""}">
          <header class="offer__head">
            <span class="bank-mark bank-mark--lg" style="--bank:${o.color}">${o.mark}</span>
            <div><b>${o.bank}</b><small>Получено ${fmtD(o.receivedAt)}${o.fresh ? " · новое" : ""}${o.improved ? " · улучшено" : ""}</small></div>
            <span class="badge badge--${soon ? "warn" : "ok"}">До ${fmtD(o.validUntil)}</span>
          </header>
          ${top ? `<p class="offer__top">Идёт первым: лучше всего совпадает с вашим пожеланием (${wishText(goals()[0])}). Это только порядок показа — выбрать можно любое предложение.</p>` : ""}
          <dl class="offer__facts">
            <div><dt>Ставка, годовых</dt><dd>ставка ${pct(o.rate)}</dd></div>
            <div><dt>Сумма</dt><dd>до ${short(o.amountMax)}</dd></div>
            <div><dt>Срок</dt><dd>до ${termText(o.termMax)}</dd></div>
          </dl>
          <p class="offer__closes ${soon ? "is-soon" : ""}">${soon ? "Скоро истекает: " : "Действует: "}${leftText(o.validUntil)}</p>
          ${gain}
          <div class="offer__btns">
            ${dim ? "" : picked
              ? `<button class="btn btn--secondary btn--block" type="button" data-unfocus>Расчёт показан выше · снять</button>`
              : `<button class="btn btn--secondary btn--block" type="button" data-focus="${o.id}">Показать расчёт</button>`}
            <button class="btn ${picked ? "btn--primary" : "btn--secondary"} btn--block" type="button" data-go="${o.id}" ${dim ? "disabled" : ""}>Перейти на сайт банка</button>
          </div>
        </article>`;
      }).join("");
    }

    const arch = [...exp.map((o) => ({ o, why: "Срок действия истёк" })), ...S.archive.map((a) => ({ o: a, why: a.reason }))];
    $("#archiveBox").hidden = !arch.length;
    $("#archiveCount").textContent = arch.length;
    $("#archiveList").innerHTML = arch.map(({ o, why }) =>
      `<div class="mini-row"><span><b>${o.bank}</b><small>ставка ${pct(o.rate)} · до ${fmtD(o.validUntil)} · получено ${fmtD(o.receivedAt)}</small></span><span class="badge">${why}</span></div>`).join("");
  }

  /* ---------- 3. Кредиты: точки входа ---------- */
  // сколько предложений банков подходит под один этот кредит (без выбора «лучшего»)
  function offersFor(l) {
    return validOffers().filter((o) => fits(o, l.balance, [l]));
  }
  function renderLoans() {
    $("#loansSummary").textContent = `${short(totalDebt)} · ${short(totalPay)}/мес · средняя ставка ${pct(avgRate)}`;
    $("#navLoans").textContent = D.loans.length;
    $("#loansTable").innerHTML = `
      <div class="lrow lrow--head" role="row">
        <span role="columnheader">Кредит</span><span role="columnheader">Остаток</span>
        <span role="columnheader">Платёж</span><span role="columnheader">Ставка, годовых</span><span role="columnheader">Рефинансирование</span>
      </div>` + D.loans.map((l) => {
        const paid = l.original ? Math.round(((l.original - l.balance) / l.original) * 100) : 0;
        const isCard = l.kind === "Кредитная карта";
        const can = l.refi === "can";
        let act;
        if (can) {
          const s = offersFor(l);
          act = s.length
            ? `<button class="entry" type="button" data-entry="${l.id}"><b>${s.length} ${plural(s.length, "предложение", "предложения", "предложений")}</b><span>посмотреть и сравнить</span></button>`
            : `<button class="entry" type="button" data-entry="${l.id}"><b>Узнать условия</b><span>предложений пока нет</span></button>`;
        } else act = `<span class="entry-note">${l.refi === "unavailable" ? (l.refiNote || "Недоступно") : isCard && !l.balance ? "Долга нет · не рефинансируется" : "Не рефинансируется · учтён в нагрузке"}</span>`;
        const label = can ? `<i class="status status--can">Можно рефинансировать</i>` : l.refi === "unavailable" ? `<i class="status status--na">Недоступно</i>` : `<i class="status status--other">Не рефинансируется</i>`;
        return `
        <div class="lrow" role="row">
          <span role="cell" class="lrow__name"><b>${l.kind}</b><small>${l.bank} · с ${l.opened}</small>${label}</span>
          <span role="cell" data-l="Остаток"><b>${isCard ? "0 ₽" : short(l.balance)}</b>
            ${isCard ? `<small>лимит ${short(l.limit)}</small>` : `<span class="bar bar--sm"><span style="width:${paid}%"></span></span><small>погашено ${paid}%</small>`}</span>
          <span role="cell" data-l="Платёж">${l.payment ? short(l.payment) : "—"}</span>
          <span role="cell" data-l="Ставка" class="${can ? "neg" : ""}">${isCard ? "—" : pct(l.rate)}</span>
          <span role="cell" class="lrow__act">${act}</span>
        </div>`;
      }).join("");
    $("#closedLoans").innerHTML = D.closedLoans.map((l) =>
      `<div class="mini-row"><span><b>${l.kind}</b><small>${l.bank} · ${short(l.original)}</small></span><span class="badge badge--ok">Закрыт ${l.closed}</span></div>`).join("");
  }
  $("#loansTable").addEventListener("click", (e) => {
    const b = e.target.closest("[data-entry]"); if (!b) return;
    S.picked = [b.dataset.entry];
    S.focus = null;
    applyPrefs();
    $("#offers").scrollIntoView({ behavior: "smooth" });
  });

  /* ---------- 4. Нагрузка ---------- */
  function renderLoad() {
    const zone = pdn < 50 ? ["Безопасно", "ok"] : pdn < 80 ? ["Повышенная", "warn"] : ["Критичная", "no"];
    const paidPct = Math.round(((totalOrig - totalDebt) / totalOrig) * 100);
    const r = D.client;
    $("#kpis").innerHTML = `
      <article class="kpi card">
        <span class="kpi__label">Общий долг</span>
        <strong class="kpi__value">${short(totalDebt)}</strong>
        <div class="bar"><span style="width:${paidPct}%"></span></div>
        <p class="kpi__hint">Погашено ${paidPct}% · ${active.length} ${plural(active.length, "кредит", "кредита", "кредитов")}</p>
        <p class="kpi__hint">Ещё заплатите процентов: <b>${short(D.overpayment.left)}</b></p>
      </article>
      <article class="kpi card">
        <span class="kpi__label">Платежи в месяц</span>
        <strong class="kpi__value">${short(totalPay)}</strong>
        <div class="gauge" role="img" aria-label="Долговая нагрузка ${pdn}%">
          <div class="gauge__track"><span class="gauge__mark" style="left:${Math.min(pdn, 100)}%"></span></div>
          <div class="gauge__scale"><span>0</span><span>50%</span><span>80%</span><span>100%</span></div>
        </div>
        <p class="kpi__hint"><span class="badge badge--${zone[1]}">${zone[0]}</span> ${pdn}% от дохода ${short(r.incomeCpg)}</p>
      </article>
      <article class="kpi card">
        <span class="kpi__label">Кредитный рейтинг</span>
        <strong class="kpi__value">${r.rating} <small>из ${r.ratingMax}</small></strong>
        ${sparkline(r.ratingHistory)}
        <p class="kpi__hint"><span class="badge badge--ok">Отличный</span> +${r.rating - r.ratingHistory[0][1]} за 5 лет</p>
      </article>`;
    $("#loadDetails").innerHTML = `
      <dl class="facts">
        <div><dt>Средняя ставка по кредитам</dt><dd>${pct(avgRate)} <span class="muted">· ключевая ЦБ ${pct(D.keyRateCb)}</span></dd></div>
        <div><dt>Переплата за весь срок</dt><dd>${short(D.overpayment.total)} <span class="badge badge--warn">${D.overpayment.pctOfOriginal}% от суммы кредитов</span></dd></div>
        <div><dt>Уже выплачено процентов</dt><dd>${short(D.overpayment.paid)} из ${short(D.overpayment.total)}</dd></div>
        <div><dt>Доля процентов в платеже сейчас</dt><dd>${D.overpayment.interestShareNow}%</dd></div>
        <div><dt>ПДН по доходу из Госуслуг</dt><dd>${pdn}% · доход ${short(r.incomeCpg)}</dd></div>
        <div><dt>ПДН по доходу, указанному вами</dt><dd><span class="muted">Доход не указан</span> <button class="link" type="button">Указать</button></dd></div>
      </dl>
      <p class="note">ПДН — какую часть дохода съедают платежи по кредитам. Норматив ЦБ: до 50% — безопасно, 50–80% — повышенная нагрузка, выше 80% — банки почти всегда отказывают.</p>`;
  }
  function sparkline(pts) {
    const w = 260, h = 56, min = 650, max = 999;
    const xy = pts.map((p, i) => [(i / (pts.length - 1)) * w, h - ((p[1] - min) / (max - min)) * h]);
    const line = xy.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
    const last = xy[xy.length - 1];
    return `<svg class="spark" viewBox="0 0 ${w} ${h + 16}" preserveAspectRatio="none" role="img" aria-label="Рейтинг вырос с ${pts[0][1]} до ${pts[pts.length - 1][1]}">
      <path d="${line} L ${w} ${h} L 0 ${h} Z" class="spark__area"/>
      <path d="${line}" class="spark__line" vector-effect="non-scaling-stroke"/>
      <circle cx="${last[0]}" cy="${last[1]}" r="3.5" class="spark__dot"/>
      <text x="0" y="${h + 14}">${pts[0][0]}</text><text x="${w}" y="${h + 14}" text-anchor="end">${pts[pts.length - 1][0]}</text>
    </svg>`;
  }

  /* ---------- 5. Заявки ---------- */
  function renderApps() {
    const req = S.request, valid = validOffers();
    let reqCard = "";
    if (req && req.sent.length) {
      const done = req.answers.length, total = req.sent.length;
      const status = S.chosen ? ["Переход в банк", "primary"] : done < total ? [`Ответили ${done} из ${total}`, "warn"] : valid.length ? [`${valid.length} ${plural(valid.length, "предложение", "предложения", "предложений")} сохранено`, "ok"] : ["Предложений нет", "no"];
      const first = valid.length ? valid.map((o) => o.validUntil).sort((a, b) => a - b)[0] : null;
      reqCard = `
      <article class="card app">
        <header class="app__head">
          <div><b>Рефинансирование · ${short(req.principal)}</b><small>Показатели ушли в ${total} ${plural(total, "банк", "банка", "банков")} · сегодня</small></div>
          <span class="badge badge--${status[1]}">${status[0]}</span>
        </header>
        <div class="bar"><span style="width:${(done / total) * 100}%;${done < total ? "background:var(--warn-bar)" : ""}"></span></div>
        <p class="muted">${S.chosen ? `Вы выбрали ${S.offers.find((o) => o.id === S.chosen).bank}. Оформление продолжается на сайте банка.` : done < total ? "Ждём ответы банков. Мы пришлём уведомление, когда ответят все." : valid.length ? `Предложения сохранены. Ближайшее действует до ${fmtD(first)}.` : "Банки не дали предложений. Попробуйте позже."}</p>
        <button class="btn btn--secondary" type="button" data-open-flow>Открыть</button>
      </article>`;
    } else if (valid.length) {
      const first = valid.map((o) => o.validUntil).sort((a, b) => a - b)[0];
      reqCard = `
      <article class="card app">
        <header class="app__head">
          <div><b>Рефинансирование · сохранённые предложения</b><small>Получены ${fmtD(valid.map((o) => o.receivedAt).sort((a, b) => a - b)[0])}</small></div>
          <span class="badge badge--ok">${valid.length} ${plural(valid.length, "предложение", "предложения", "предложений")}</span>
        </header>
        <p class="muted">Ближайшее действует до ${fmtD(first)}. Можно перейти в банк или запросить новые условия.</p>
        <a class="btn btn--secondary" href="#offers">Открыть предложения</a>
      </article>`;
    }
    const ncCard = ncAppCard();
    $("#appsList").innerHTML = (view === "new" ? ncCard + reqCard : reqCard + ncCard) + D.applications.map((a) => `
      <article class="card app">
        <header class="app__head">
          <div><b>${a.bank}</b><small>${a.product} · отправлена ${a.sent}</small></div>
          <span class="badge badge--warn">На рассмотрении</span>
        </header>
        <ol class="track">${a.steps.map((s, i) => `<li class="${i < a.current ? "is-done" : i === a.current ? "is-current" : ""}">${s}</li>`).join("")}</ol>
        <p class="muted">Ответ ожидается ${a.eta}.</p>
      </article>`).join("") + `
      <div class="card tip">
        <b>Один запрос лучше пяти заявок</b>
        <p>Предложения всех банков собраны в одном месте с датой, до которой они действуют. Анкеты на сайтах банков нужны только для выбранного предложения.</p>
      </div>`;
  }

  /* ---------- 6. История ---------- */
  const refusals = D.requests.filter((q) => !q.ok);
  $("#histInsight").innerHTML = `
    <span class="insight__icon" aria-hidden="true">i</span>
    <p>В 2025 году было <b>${refusals.length} отказа</b>, тогда нагрузка была выше. Сейчас она ${pdn}%, это безопасный уровень.</p>`;
  let histFilter = "all", histAll = false;
  $("#hcAll").textContent = D.requests.length; $("#hcOk").textContent = D.requests.filter((q) => q.ok).length;
  $("#hcNo").textContent = refusals.length; $("#navHist").textContent = D.requests.length;
  $("#histMore").textContent = `Показать все ${D.requests.length}`;
  function renderHist() {
    const list = D.requests.filter((q) => histFilter === "all" || (histFilter === "ok" ? q.ok : !q.ok));
    const shown = histAll || histFilter !== "all" ? list : list.slice(0, 5);
    $("#histList").innerHTML = shown.map((q) => `
      <li class="tl">
        <span class="tl__dot ${q.ok ? "ok" : "no"}" aria-hidden="true"></span>
        <div class="tl__main"><b>${q.bank}</b><small>${q.product}${q.detail ? " · " + q.detail : ""}</small></div>
        <div class="tl__side"><span class="badge badge--${q.ok ? "ok" : "no"}">${q.ok ? "Одобрено" : "Отказ"}</span><small>${q.date}</small></div>
      </li>`).join("");
    $("#histMore").hidden = histAll || histFilter !== "all";
  }
  bindChips("#histFilter", (f) => { histFilter = f; renderHist(); });
  $("#histMore").addEventListener("click", () => { histAll = true; renderHist(); });

  /* ---------- ФЛОУ: показатели → ответы банков → выбор → переход в банк ---------- */
  const flow = $("#flow"), body = $("#flowBody");
  let timers = [];
  function openFlow(step) {
    if (!flow.open) flow.showModal ? flow.showModal() : flow.setAttribute("open", "");
    if (step) S.flowStep = step;
    renderFlow();
  }
  function closeFlow() { flow.open && flow.close(); }
  flow.addEventListener("click", (e) => { if (e.target === flow || e.target.closest("[data-close]")) closeFlow(); });

  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-start]")) {
      if (!S.picked.length) { $("#save").scrollIntoView({ behavior: "smooth" }); return; }
      const r = S.request;
      if (r && r.answers.length < r.sent.length) return openFlow("wait");
      openFlow("check");
    }
    const go = e.target.closest("[data-go]");
    if (go) { S.chosen = go.dataset.go; openFlow("go"); }
    const fo = e.target.closest("[data-focus]");
    if (fo) { S.focus = fo.dataset.focus; renderAll(); $("#save").scrollIntoView({ behavior: "smooth" }); }
    if (e.target.closest("[data-unfocus]")) { S.focus = null; renderAll(); }
    if (e.target.closest("[data-open-flow]")) {
      const r = S.request;
      openFlow(S.chosen ? "go" : r && r.answers.length < r.sent.length ? "wait" : "result");
    }
    if (e.target.closest("[data-option]")) startOption();
  });

  const stepNames = ["Показатели", "Ответы банков", "Выбор", "Переход в банк"];

  function renderFlow() {
    const c = calc(undefined);
    const head = (t, sub) => `
      <header class="flow__head">
        <div><h2 class="h3" id="flowTitle">${t}</h2>${sub ? `<p class="muted">${sub}</p>` : ""}</div>
        <button class="icon-btn" data-close aria-label="Закрыть">×</button>
      </header>`;
    const stepper = (i) => `<ol class="flow__steps" aria-label="Шаги">${stepNames.map((s, k) => `<li class="${k < i ? "is-done" : k === i ? "is-current" : ""}">${s}</li>`).join("")}</ol>`;

    /* --- 1. Проверка перед отправкой + что именно уходит в банки --- */
    if (S.flowStep === "check") {
      if (!c) return closeFlow();
      const total = D.banks.filter((b) => !ownBank(b.bank, c.loans) && !cutoffFail(b)).length;
      body.innerHTML = head("Отправим банкам показатели", "Банки не узнают, кто вы: уходит только набор обезличенных данных") + stepper(0) + `
        <dl class="summary">
          <div><dt>Пожелания</dt><dd>${goals().length ? goals().map(wishText).join(", ") : "не заданы"}</dd></div>
          <div><dt>Кредиты</dt><dd>${c.loans.map((l) => `${l.bank} ${short(l.balance)}`).join(", ")}</dd></div>
          <div><dt>Сумма запроса</dt><dd>${rub(c.principal)}${c.extra ? ` <small>(${short(c.extra)} на руки)</small>` : ""}</dd></div>
          <div><dt>Срок</dt><dd>${termText(S.term)}</dd></div>
        </dl>
        <details class="details details--flat metrics">
          <summary>Какие показатели получат банки</summary>
          <dl class="kv">${D.sentMetrics.map(([k, v]) => `<div><dt>${k}</dt><dd>${k.startsWith("Долговая") ? pdn + "% по текущим кредитам" : v}</dd></div>`).join("")}</dl>
          <p class="metrics__no"><b>Не передаём:</b> ${D.notSent.join(", ")}.</p>
          <p class="metrics__no">Если банк согласен, он назовёт условия и срок их действия. Если вам понравится предложение, вы перейдёте на сайт банка и введёте свои данные там.</p>
        </details>
        <ul class="checks">
          <li class="is-ok"><b>Кредитная история актуальна</b><small>Данные на ${todayText}. Отдельно обновлять не нужно.</small></li>
          ${banItem()}
          <li class="is-ok"><b>Закрытые кредиты отмечены закрытыми</b><small>Нашли ошибку в истории? <a class="link" href="#">Оспорить</a></small></li>
        </ul>
        ${blockedByBan() ? `<p class="verdict verdict--warn">Запрос в банки не отправлен: при самозапрете банки откажут. После снятия запрета вернитесь сюда.</p>
        <button class="btn btn--primary btn--lg btn--block" disabled>Отправить показатели</button>` : `
        <label class="consent"><input type="checkbox" id="consent"> <span>Согласна отправить в ${total} ${plural(total, "банк", "банка", "банков")} обезличенный набор показателей. ФИО, паспорт и телефон банкам не передаются.</span></label>
        <button class="btn btn--primary btn--lg btn--block" id="sendReq" disabled>Отправить показатели</button>`}`;
      if (!blockedByBan()) {
        $("#consent").addEventListener("change", (e) => ($("#sendReq").disabled = !e.target.checked));
        $("#sendReq").addEventListener("click", sendRequest);
      }
      return;
    }

    const req = S.request;

    /* --- 2–3. Ожидание ответов и выбор --- */
    if (S.flowStep === "wait" || S.flowStep === "result") {
      if (!req) return closeFlow();
      const total = req.sent.length, done = req.answers.length;
      const all = done === total;
      const offers0 = validOffers().filter((o) => c && fits(o, c.principal, c.loans));
      if (all && !offers0.length) { S.flowStep = "declined"; return renderFlow(); }
      const sentRows = req.sent.map((b) => {
        const a = req.answers.find((x) => x.id === b.id);
        const old = S.offers.find((o) => o.id === b.id && !o.fresh && daysLeft(o.validUntil) >= 0);
        let st, sub = "";
        if (!a) st = `<span class="spinner" aria-hidden="true"></span><span class="muted">Ждём ответ</span>`;
        else if (a.noAnswer) { st = `<span class="badge">Нет ответа</span>`; sub = old ? `<small>Действует прежнее предложение до ${fmtD(old.validUntil)}</small>` : ""; }
        else if (a.ok) st = `<span class="badge badge--ok">Есть предложение</span>`;
        else { st = `<span class="badge badge--no">Отказ</span>`; sub = `<small>${a.reason}</small>`; }
        return `<li class="bank-st ${a ? (a.ok ? "is-ok" : "is-no") : ""}"><span class="bank-mark" style="--bank:${b.color}">${b.mark}</span><span class="bank-st__name">${b.bank}${sub}</span>${st}</li>`;
      }).join("");
      const skippedRows = req.excluded.map(({ b, reason }) =>
        `<li class="bank-st is-skip"><span class="bank-mark" style="--bank:${b.color}">${b.mark}</span><span class="bank-st__name">${b.bank}<small>${reason}</small></span><span class="badge">Не отправляли</span></li>`).join("");
      const ord = orderOffers(offers0, c);
      const sorted = ord.list.map((o) => ({ o, cc: calc(o) }));
      const offers = sorted.map(({ o, cc }, i) => `
        <li class="res ${ord.firstFits && i === 0 ? "is-best" : ""}">
          <span class="bank-mark bank-mark--lg" style="--bank:${o.color}">${o.mark}</span>
          <div class="res__main">
            <b>${o.bank}${o.fresh ? ` <span class="badge badge--primary">Новое</span>` : ""}${o.improved ? ` <span class="badge badge--ok">Улучшено</span>` : ""}${ord.firstFits && i === 0 ? ` <span class="badge badge--primary">Подходит вашей цели</span>` : ""}</b>
            <small>ставка ${pct(o.rate)} · до ${fmtD(o.validUntil)} · ${termText(cc.term)} · платёж ${short(cc.newPay)}/мес</small>
            <span class="pos res__gain">${gainText(cc)}</span>
            ${goalMarks(cc)}
          </div>
          <button class="btn btn--secondary" data-choose="${o.id}">Выбрать</button>
        </li>`).join("");
      body.innerHTML = head(all ? "Все банки ответили" : "Собираем ответы банков", all ? "Выберите подходящее предложение или вернитесь позже" : "Обычно это занимает 1–2 минуты. Окно можно закрыть, ответы сохранятся.") + stepper(all ? 2 : 1) + `
        <div class="progress"><div class="progress__bar"><span style="width:${(done / total) * 100}%"></span></div><span class="progress__txt">Ответили ${done} из ${total}</span></div>
        ${offers ? `<ul class="results">${offers}</ul>` : ""}
        ${all ? `<div class="later">
            <button class="btn btn--secondary btn--block" type="button" data-later>Пока не подходит — приду позже</button>
            ${optionOn ? `<button class="btn btn--text btn--block" type="button" data-option>Улучшить условия (опцион)</button>` : ""}
          </div>` : ""}
        <details class="details details--flat" ${all ? "" : "open"}><summary>Статус по банкам</summary><ul class="bank-list">${sentRows}${skippedRows}</ul></details>`;
      return;
    }

    /* --- Банки не дали предложений --- */
    if (S.flowStep === "declined") {
      const reasons = [...new Set([...req.answers.filter((a) => a.reason).map((a) => a.reason), ...req.excluded.map((x) => x.reason)])];
      const tb = loanById.tbank;
      body.innerHTML = head("Предложений пока нет", "Так бывает. Вот что можно сделать") + stepper(2) + `
        <div class="reasons"><b>Что ответили банки</b><ul>${reasons.map((r) => `<li>${r}</li>`).join("")}</ul></div>
        <ol class="next">
          <li><b>Рефинансируйте один кредит вместо двух</b><p>Меньшая сумма — выше шанс. Например, ${tb.bank}: ${short(tb.balance)}, ставка ${pct(tb.rate)}.</p><button class="btn btn--secondary" data-only="tbank">Посчитать для одного кредита</button></li>
          <li><b>Рассмотрите новый кредит</b><p>Если рефинансирование не подошло, можно запросить условия нового кредита с теми же пожеланиями по сроку, ставке и платежу.</p><button class="btn btn--secondary" data-view-switch="new">Получить новый кредит</button></li>
          <li><b>Проверьте кредитную историю на ошибки</b><p>Закрытый кредит, который висит действующим, повышает нагрузку в глазах банка.</p><a class="link" href="#loans">Открыть мои кредиты →</a></li>
          <li><b>Укажите весь доход</b><p>Подработка и другие доходы снижают ПДН.</p><a class="link" href="#load">Указать доход →</a></li>
          <li><b>Повторите запрос через 30 дней</b><p>Условия банков меняются. Мы напомним, когда можно попробовать снова.</p>
            <label class="consent"><input type="checkbox" id="remind" checked> <span>Напомнить ${fmtD(addDays(30))}</span></label></li>
        </ol>
        <button class="btn btn--primary btn--block" data-close>Понятно</button>`;
      const only = body.querySelector("[data-only]");
      only && only.addEventListener("click", () => { S.picked = ["tbank"]; S.request = null; closeFlow(); applyPrefs(); $("#save").scrollIntoView({ behavior: "smooth" }); });
      return;
    }

    /* --- «Приходите позже»: предложения сохранены --- */
    if (S.flowStep === "later") {
      const valid = validOffers().sort((a, b) => a.validUntil - b.validUntil);
      const first = valid[0];
      body.innerHTML = head("Приходите позже", "Мы сохранили ваши предложения, пока они действуют") + stepper(2) + `
        <ul class="results results--plain">${valid.map((o) => `
          <li class="res"><span class="bank-mark" style="--bank:${o.color}">${o.mark}</span>
            <div class="res__main"><b>${o.bank}</b><small>ставка ${pct(o.rate)} · действует до ${fmtD(o.validUntil)}</small></div></li>`).join("")}</ul>
        <p class="note">Когда вернётесь, мы покажем эти предложения, пока они действуют, и кнопку «Смотреть новые», чтобы обновить список. Предварительных предодобрений мы не показываем: только реальные ответы банков.</p>
        ${first ? `<label class="consent"><input type="checkbox" id="remind" checked> <span>Напомнить за 2 дня до конца срока: ${fmtD(addDays(Math.max(0, daysLeft(first.validUntil) - 2)))}</span></label>` : ""}
        <button class="btn btn--primary btn--block" data-close>Хорошо</button>`;
      return;
    }

    /* --- Опцион (запасной функционал, включается флажком в демо-полосе) --- */
    if (S.flowStep === "option") {
      const o = S.opt, left = Math.max(0, Math.ceil((o.dur - (Date.now() - o.t0)) / 1000));
      const best = validOffers().sort((a, b) => a.rate - b.rate)[0];
      if (!o.done) {
        body.innerHTML = head("Улучшить условия", "Запасной функционал: в MVP, скорее всего, не войдёт") + `
          <div class="lot">
            <p><b>Банки получили обезличенный лот</b></p>
            <ul>
              <li>ваши показатели без имени и контактов;</li>
              <li>лучшая ставка на сейчас: <b>${pct(best.rate)}</b>, без названия банка;</li>
              <li>сумма ${rub(c ? c.principal : 0)}, срок ${termText(S.term)}.</li>
            </ul>
            <div class="progress"><div class="progress__bar"><span style="width:${Math.min(100, ((Date.now() - o.t0) / o.dur) * 100)}%"></span></div><span class="progress__txt">Осталось ${left} с <small>(в продукте окно длится минуты)</small></span></div>
          </div>
          <button class="btn btn--text btn--block" data-close>Закрыть, результат сохранится</button>`;
      } else {
        const imp = o.improvedList;
        body.innerHTML = head(imp.length ? `Улучшили условия: ${imp.length} из ${validOffers().length}` : "Лучше предложить не смогли", imp.length ? "Новые условия уже сохранены" : "Прежние предложения остаются в силе") + `
          ${imp.length ? `<ul class="results results--plain">${imp.map((x) => `
            <li class="res"><span class="bank-mark" style="--bank:${x.color}">${x.mark}</span>
              <div class="res__main"><b>${x.bank}</b><small>ставка <s>${pct(x.was)}</s> → <b>${pct(x.rate)}</b> · действует до ${fmtD(x.validUntil)}</small></div></li>`).join("")}</ul>` : ""}
          <button class="btn btn--primary btn--block" data-close>К предложениям</button>`;
      }
      return;
    }

    /* --- 4. Переход на сайт банка --- */
    if (S.flowStep === "go") {
      const o = S.offers.find((x) => x.id === S.chosen);
      if (!o) return closeFlow();
      const cc = calc(o);
      const url = `https://partner.example/${o.id}/refinance?utm_source=credistory&utm_medium=lk&utm_campaign=refi_${goals().map((g) => g + (PREF[g] < 0 ? "-down" : "-up")).join("_") || "none"}&utm_content=${o.id}&lead_id=${S.leadId}`;
      body.innerHTML = head(`Переход в банк: ${o.bank}`, "Последний шаг — на сайте банка") + stepper(3) + `
        <div class="go">
          <span class="bank-mark bank-mark--lg" style="--bank:${o.color}">${o.mark}</span>
          <dl class="summary summary--tight">
            <div><dt>Сумма</dt><dd>${rub(cc.principal)}</dd></div>
            <div><dt>Ставка, годовых</dt><dd>ставка ${pct(o.rate)}</dd></div>
            <div><dt>Платёж</dt><dd>${short(cc.newPay)}/мес</dd></div>
            <div><dt>Предложение действует</dt><dd>до ${fmtD(o.validUntil)}</dd></div>
          </dl>
        </div>
        <ol class="steps steps--compact">
          <li class="step is-current"><span class="step__dot">1</span><div><b>Перейдите на сайт банка</b><p>Вы введёте свои данные там: мы их банку не передавали</p></div></li>
          <li class="step"><span class="step__dot">2</span><div><b>Оформите заявку и подпишите договор</b><p>Онлайн или в отделении — как предложит банк</p></div></li>
          <li class="step"><span class="step__dot">3</span><div><b>Банк погасит старые кредиты</b><p>Закрытие появится в вашей кредитной истории, мы подтвердим рефинансирование по ней</p></div></li>
        </ol>
        <a class="btn btn--primary btn--lg btn--block" href="#" id="goPartner">Перейти на сайт банка</a>
        <p class="fine">Демо: переход не выполняется. В продукте ссылка содержит метки для учёта лида:<br><code>${esc(url)}</code></p>
        <button class="btn btn--text btn--block" type="button" id="backToResults">${req && req.answers.length ? "Вернуться к предложениям" : "Закрыть"}</button>`;
      $("#goPartner").addEventListener("click", (e) => e.preventDefault());
      $("#backToResults").addEventListener("click", () => { S.chosen = null; renderApps(); if (req && req.answers.length) openFlow("result"); else closeFlow(); });
    }
  }

  function sendRequest() {
    timers.forEach(clearTimeout); timers = [];
    const c = calc(undefined);
    const excluded = [], sent = [];
    D.banks.forEach((b) => {
      if (ownBank(b.bank, c.loans)) excluded.push({ b, reason: "Банк не рефинансирует собственный кредит" });
      else if (cutoffFail(b)) excluded.push({ b, reason: "Не подходит по условиям банка" });
      else sent.push(b);
    });
    S.leadId = "CR-" + Date.now().toString(36).toUpperCase();
    const updating = S.offers.length > 0;
    S.request = { principal: c.principal, sent, excluded, answers: [], started: Date.now(), updating };
    S.chosen = null; S.focus = null;
    S.flowStep = "wait";
    renderFlow(); renderApps(); renderHeader(); renderOffers();
    sent.forEach((b) => {
      timers.push(setTimeout(() => {
        const req = S.request; if (!req) return;
        const silent = updating && S.scenario === "saved" && b.id === "gpb";
        const declineAll = S.scenario === "decline";
        if (silent) req.answers.push({ id: b.id, ok: false, noAnswer: true });
        else if (declineAll) req.answers.push({ id: b.id, ok: false, reason: ["Не подходит по условиям банка", "Банк не готов сделать предложение", "Не подходит по условиям банка"][sent.indexOf(b) % 3] });
        else {
          const delta = updating ? ({ sovcom: -0.2, sber: 0.3 }[b.id] || 0) : 0;
          const prev = S.offers.find((o) => o.id === b.id);
          if (prev) S.archive.unshift(Object.assign({}, prev, { reason: "Заменено новым" }));
          S.offers = S.offers.filter((o) => o.id !== b.id);
          S.offers.push(makeOffer(b, today, addDays(b.offer.validDays), { fresh: updating, rate: Math.round((b.offer.rate + delta) * 10) / 10 }));
          req.answers.push({ id: b.id, ok: true });
        }
        renderAll();
        if (flow.open && (S.flowStep === "wait" || S.flowStep === "result")) renderFlow();
      }, b.delay || 800));
    });
  }
  body.addEventListener("click", (e) => {
    const ch = e.target.closest("[data-choose]");
    if (ch) { S.chosen = ch.dataset.choose; renderApps(); openFlow("go"); return; }
    if (e.target.closest("[data-later]")) { openFlow("later"); renderApps(); return; }
    if (e.target.closest("[data-option]")) startOption();
  });

  /* ---------- Опцион: улучшение условий (запасной функционал) ---------- */
  function startOption() {
    timers.forEach(clearTimeout);
    S.opt = { t0: Date.now(), dur: 10000, done: false, improvedList: [] };
    openFlow("option");
    const tick = setInterval(() => {
      if (!flow.open || S.flowStep !== "option") { if (S.opt.done) clearInterval(tick); }
      if (Date.now() - S.opt.t0 >= S.opt.dur && !S.opt.done) {
        S.opt.done = true; clearInterval(tick);
        validOffers().forEach((o) => {
          const imp = bankById[o.id].improve;
          if (imp) {
            const was = o.rate;
            o.rate = Math.round((o.rate - imp) * 10) / 10; o.improved = true; o.validUntil = addDays(Math.max(daysLeft(o.validUntil), 7));
            S.opt.improvedList.push({ bank: o.bank, mark: o.mark, color: o.color, was, rate: o.rate, validUntil: o.validUntil });
          }
        });
        renderAll();
      }
      if (flow.open && S.flowStep === "option") renderFlow();
    }, 500);
    timers.push(tick);
  }

  /* ==========================================================
     v5. ХАБ «Подбор лучшего кредитного решения»
     Сценарий 1 (по умолчанию): «Взять новый кредит».
     Сценарий 2: «Рефинансировать кредиты» (страница версии 4, выше по коду).
     ========================================================== */
  let view = "new";
  const ncDefaults = () => ({ scenario: "nc", amount: D.ncDefault.amount, term: D.ncDefault.term, offers: [], archive: [], request: null, chosen: null, focus: null, leadId: null, flowStep: null });
  const NC = ncDefaults();
  let ncTimers = [];
  const NC_REF = [18, 25]; // ориентир для оценки нагрузки до ответов банков; это не предложение банка
  const zoneOf = (p) => (p <= 50 ? ["Безопасно", "ok"] : p < 80 ? ["Повышенная", "warn"] : ["Критичная", "no"]);
  // диапазон без знака рубля: «13–15 тыс», «1,2–1,5 млн»; рубль — в подписи плитки
  const rng = (a, b) => {
    const A = round1k(a), B = round1k(b);
    const f = (v) => (B < 1e6 ? nf.format(v / 1e3) : (v / 1e6).toLocaleString("ru-RU", { maximumFractionDigits: 2 }));
    const u = B < 1e6 ? `${NB}тыс` : `${NB}млн`;
    return A === B ? f(A) + u : `${f(A)}–${f(B)}${u}`;
  };
  const rngPct = (a, b) => (a === b ? `${a}%` : `${a}–${b}%`);

  function setView(v, fromSelect) {
    view = v;
    document.body.dataset.view = v;
    if (!fromSelect) $("#scenario").value = v === "new" ? NC.scenario : S.scenario;
    renderAll();
  }
  /* ---------- предложения банков по новому кредиту ---------- */
  function ncMakeOffer(b, received, validUntil, extra) {
    const o = b.ncOffer;
    return Object.assign({ id: b.id, bank: b.bank, mark: b.mark, color: b.color, rate: o.rate, amountMax: o.amountMax, termMax: o.termMax, receivedAt: received, validUntil, fresh: false }, extra || {});
  }
  function ncSeed(sc) {
    NC.offers = []; NC.archive = []; NC.request = null; NC.chosen = null; NC.focus = null;
    if (sc === "nc-saved") NC.offers = D.ncSaved.map((x) => ncMakeOffer(bankById[x.bank], addDays(-x.receivedAgo), addDays(x.validIn)));
    if (sc === "nc-expired") NC.offers = D.ncSaved.map((x, i) => ncMakeOffer(bankById[x.bank], addDays(-x.receivedAgo - 8), addDays(-1 - i)));
  }
  const ncValid = () => NC.offers.filter((o) => daysLeft(o.validUntil) >= 0);
  const ncExpired = () => NC.offers.filter((o) => daysLeft(o.validUntil) < 0);
  function ncCalcFor(o) {
    const term = Math.min(NC.term, o.termMax);
    const pay = annuity(NC.amount, o.rate, term);
    return { o, term, pay, over: pay * term - NC.amount, pdnAfter: pdnOf(totalPay + pay) };
  }
  // максимальная сумма, при которой нагрузка не выше 50% даже по верхней ставке ориентира
  function ncMaxSafe() {
    const r = NC_REF[1] / 1200, allowed = 0.5 * D.client.incomeCpg - totalPay;
    if (allowed <= 0) return 100000;
    const P = (allowed * (1 - Math.pow(1 + r, -NC.term))) / r;
    return Math.max(100000, Math.min(5000000, Math.floor(P / 50000) * 50000));
  }
  // расчёт идёт по предложению, которое выбрал клиент (NC.focus); «лучшее» не определяем
  const ncFocus = () => { const o = NC.focus && ncValid().find((x) => x.id === NC.focus && x.amountMax >= NC.amount); return o ? ncCalcFor(o) : null; };
  const ncKeyOf = (g) => (g === "pay" ? (cc) => cc.pay : g === "rate" ? (cc) => cc.o.rate : (cc) => cc.term);
  // порядок: одна цель — по ней (первым то, что лучше совпадает); несколько целей или нет целей — без ранжирования (порядок банков)
  function ncOrder(list) {
    const base = list.slice().sort((a, b) => D.banks.findIndex((x) => x.id === a.id) - D.banks.findIndex((x) => x.id === b.id));
    if (goals().length !== 1 || base.length < 2) return { list: base, first: false };
    const g = goals()[0], k = ncKeyOf(g);
    const arr = base.slice().sort((a, b) => PREF[g] * (k(ncCalcFor(a)) - k(ncCalcFor(b))));
    return { list: arr, first: k(ncCalcFor(arr[0])) !== k(ncCalcFor(arr[arr.length - 1])) };
  }
  const ncOrdered = (list) => ncOrder(list).list;
  // отметки: какое предложение лучше остальных по выбранному пожеланию (сравнение между предложениями банков)
  function ncMarks(o) {
    const fit = ncValid().filter((x) => x.amountMax >= NC.amount).map(ncCalcFor);
    const cc = ncCalcFor(o), labels = { term: ["Самый короткий срок", "Самый длинный срок"], rate: ["Самая низкая ставка", "Самая высокая ставка"], pay: ["Самый низкий платёж", "Самый высокий платёж"] };
    const out = [];
    goals().forEach((g) => {
      const k = ncKeyOf(g), vals = fit.map(k), mn = Math.min(...vals), mx = Math.max(...vals);
      if (mn === mx) return;
      if (k(cc) === (PREF[g] < 0 ? mn : mx)) out.push(labels[g][PREF[g] < 0 ? 0 : 1]);
    });
    return out.length ? `<p class="offer__marks">${out.map((t) => `<span class="mark mark--ok">${t}</span>`).join("")}</p>` : "";
  }
  function ncRef() {
    const lo = annuity(NC.amount, NC_REF[0], NC.term), hi = annuity(NC.amount, NC_REF[1], NC.term);
    return { lo, hi, overLo: lo * NC.term - NC.amount, overHi: hi * NC.term - NC.amount, pdnLo: pdnOf(totalPay + lo), pdnHi: pdnOf(totalPay + hi) };
  }

  /* ---------- управление параметрами ---------- */
  $("#ncAmount").addEventListener("input", (e) => { NC.amount = +e.target.value; renderNc(); });
  $("#ncTerm").addEventListener("input", (e) => { NC.term = +e.target.value; renderNc(); });
  $("#ncMaxHint").addEventListener("click", (e) => { const b = e.target.closest("[data-nc-max]"); if (!b) return; NC.amount = +b.dataset.ncMax; renderNc(); });
  $("#ncAmountChips").addEventListener("click", (e) => { const b = e.target.closest(".qchip"); if (!b) return; NC.amount = +b.dataset.v; renderNc(); });

  /* ---------- 1. Параметры и результат ---------- */
  function renderNc() {
    const valid = ncValid(), exp = ncExpired(), best = ncFocus();
    const req = NC.request, reqDone = req && req.answers.length === req.sent.length;
    const ref = ncRef(), maxSafe = ncMaxSafe();

    $("#ncEyebrow").textContent = `${D.client.firstName}, данные на ${todayText}`;
    if (valid.length) {
      const first = valid.map((o) => o.validUntil).sort((a, b) => a - b)[0];
      $("#ncTitle").innerHTML = best
        ? `Расчёт по предложению ${best.o.bank}: <span class="nowrap">ставка ${pct(best.o.rate)}</span>`
        : `У вас есть предложения банков: ${valid.length}`;
      $("#ncSource").innerHTML = `Это реальные ответы банков, а не оценка. Выберите любое: «лучшее» мы за вас не выбираем. Ближайшее предложение действует до <b>${fmtD(first)}</b>. Условия могли измениться, нажмите «Смотреть новые», чтобы обновить список.`;
    } else if (exp.length) {
      const last = exp.map((o) => o.validUntil).sort((a, b) => b - a)[0];
      $("#ncTitle").textContent = "Прошлые предложения банков устарели";
      $("#ncSource").innerHTML = `Срок действия закончился ${fmtD(last)}. Мы перенесли их в архив. Нажмите «Смотреть новые», чтобы получить актуальные условия.`;
    } else if (reqDone) {
      $("#ncTitle").textContent = "Банки пока не дали предложений";
      $("#ncSource").innerHTML = `Подробности — в разделе <a class="link" href="#apps">«Мои заявки»</a>. Измените сумму или срок, либо попробуйте позже.`;
    } else {
      $("#ncTitle").innerHTML = `Кредит <span class="nowrap">${short(NC.amount)}</span> на ${termText(NC.term)}`;
      $("#ncSource").innerHTML = `Ставку мы заранее не оцениваем: условия называют сами банки. Запрос уйдёт в ${D.banks.length} банков, но только с набором обезличенных показателей — без ФИО, паспорта и телефона.`;
    }

    $("#ncAmount").value = NC.amount; $("#ncAmountOut").textContent = short(NC.amount);
    $("#ncTerm").value = NC.term; $("#ncTermOut").textContent = termText(NC.term);
    $("#ncMaxHint").innerHTML = `По нагрузке до 50% можно взять до <b>${short(maxSafe)}</b>${NC.amount === maxSafe ? "" : ` · <button class="link" type="button" data-nc-max="${maxSafe}">Поставить максимум</button>`}`;
    $$("#ncAmountChips .qchip").forEach((b) => b.classList.toggle("is-on", +b.dataset.v === NC.amount));

    /* нагрузка: что будет с ПДН (ориентир, не оценка ставки) */
    const zNow = zoneOf(pdn), zAfter = zoneOf(ref.pdnHi);
    const w = (v) => Math.min(100, v);
    $("#ncLoad").innerHTML = `
      <div class="nc-load__row"><span>Нагрузка сейчас</span><b>${pdn}% <span class="badge badge--${zNow[1]}">${zNow[0]}</span></b></div>
      <div class="ncbar" role="img" aria-label="Нагрузка сейчас ${pdn}%, после кредита ${rngPct(ref.pdnLo, ref.pdnHi)}">
        <span class="ncbar__now" style="width:${w(pdn)}%"></span>
        <span class="ncbar__add" style="left:${w(pdn)}%;width:${Math.max(0, w(ref.pdnLo) - w(pdn))}%"></span>
        <span class="ncbar__range" style="left:${w(ref.pdnLo)}%;width:${Math.max(0, w(ref.pdnHi) - w(ref.pdnLo))}%"></span>
        <i class="ncbar__lim" style="left:50%"></i>
      </div>
      <div class="ncbar__scale"><span>0</span><span>50% — предел безопасной зоны</span><span>100%</span></div>
      <p class="nc-load__txt">После кредита нагрузка вырастет до <b>${rngPct(ref.pdnLo, ref.pdnHi)}</b> <span class="badge badge--${zAfter[1]}">${zAfter[0]}</span>. Это ориентир при ставках ${NC_REF[0]}–${NC_REF[1]} %, точные условия назовут банки.${ref.pdnHi > 50 ? " При нагрузке выше 50% банки чаще отказывают: уменьшите сумму или увеличьте срок." : ""}</p>`;

    /* результат */
    const hasSaved = NC.offers.length > 0;
    const startLabel = hasSaved ? "Смотреть новые предложения" : "Узнать условия банков";
    $("#ncStickyBtn").textContent = hasSaved ? "Смотреть новые" : "Узнать условия банков";
    const tile = (label, v, sub, cls, tag) => `<div class="res-tile ${cls || ""}"><span class="res-tile__label">${label}${tag ? `<i class="res-tile__tag">${tag}</i>` : ""}</span><span class="res-tile__value">${v}</span><span class="res-tile__sub">${sub}</span></div>`;

    if (!best) {
      const nOff = valid.filter((o) => o.amountMax >= NC.amount).length;
      $("#ncStickyLabel").textContent = "Платёж, ориентир"; $("#ncStickyValue").textContent = rng(ref.lo, ref.hi) + NB + "₽";
      $("#ncResult").innerHTML = `
        <p class="res-eyebrow">Что ждать от кредита ${short(NC.amount)} на ${termText(NC.term)}</p>
        <div class="res-tiles">
          ${tile("Сумма", `до ${short(maxSafe)}`, "максимум при нагрузке до 50%, ориентир", "")}
          ${tile("Ставка", `${NC_REF[0]}–${NC_REF[1]} %`, "ориентир, точную назовут банки", "")}
          ${tile("Платёж в месяц", rng(ref.lo, ref.hi), `₽ · ${short(NC.amount)} на ${termText(NC.term)}, ориентир`, "")}
        </div>
        <p class="verdict verdict--info">${nOff ? `Предложений банков: ${nOff}. Выберите любое в списке ниже, и мы покажем расчёт. Какое «лучшее», мы за вас не решаем.` : `${exp.length ? "Прошлые предложения устарели. " : ""}Ставку заранее мы не называем: её скажут банки. Ориентир считаем только для оценки вашей нагрузки.`}</p>
        ${nOff ? `<a class="btn btn--secondary btn--lg btn--block" href="#ncOffers">К предложениям банков</a>` : ""}
        <button class="btn ${nOff ? "btn--text" : "btn--primary btn--lg"} btn--block" type="button" data-nc-start>${startLabel}</button>
        <p class="fine">Бесплатно. Банкам уйдёт только набор обезличенных показателей. Ответ обычно за 1–2 минуты.</p>`;
    } else {
      const { o } = best;
      const z = zoneOf(best.pdnAfter);
      const alt = valid.filter((x) => x.id !== o.id).length;
      $("#ncStickyLabel").textContent = "Платёж в месяц"; $("#ncStickyValue").textContent = short(best.pay);
      $("#ncResult").innerHTML = `
        <p class="res-eyebrow">Расчёт по выбранному предложению: ${o.bank} · действует до ${fmtD(o.validUntil)} <button class="link" type="button" data-nc-unfocus>Снять выбор</button> · <a class="link" href="#ncOffers">Все предложения</a></p>
        <div class="res-tiles">
          ${tile("Сумма", short(NC.amount), `банк готов дать до ${short(o.amountMax)}`, "")}
          ${tile("Ставка", pct(o.rate), `предложение ${o.bank}`, "")}
          ${tile("Платёж в месяц", short(best.pay), `${termText(best.term)}, переплата ${short(best.over)}`, "")}
        </div>
        <table class="cmp">
          <thead><tr><th></th><th>Сейчас</th><th>С новым кредитом</th></tr></thead>
          <tbody>
            <tr><th>Сумма на руки</th><td>—</td><td class="is-new">${short(NC.amount)}</td></tr>
            <tr><th>Платежи по кредитам в месяц</th><td>${short(totalPay)}</td><td class="is-new">${short(totalPay + best.pay)}</td></tr>
            <tr><th>Ставка, годовых</th><td>—</td><td class="is-new">ставка ${pct(o.rate)}<small>предложение ${o.bank}</small></td></tr>
            <tr><th>Срок</th><td>—</td><td class="is-new">${termText(best.term)}</td></tr>
            <tr><th>Переплата за срок</th><td>—</td><td class="is-new">${short(best.over)}</td></tr>
            <tr><th>Нагрузка (ПДН)</th><td>${pdn}%</td><td class="is-new">${best.pdnAfter}%</td></tr>
          </tbody>
        </table>
        <p class="verdict verdict--${z[1] === "ok" ? "ok" : "warn"}">${z[1] === "ok" ? "Нагрузка останется в безопасной зоне." : "Нагрузка вырастет выше 50%: банки могут отказать при оформлении."} ${alt ? `Есть ещё ${alt} ${plural(alt, "предложение", "предложения", "предложений")} в списке: сравните и выберите любое.` : ""}</p>
        <details class="how">
          <summary>Как мы посчитали</summary>
          <ol class="how__list">
            <li><b>Кредит:</b> ${rub(NC.amount)} на ${termText(best.term)} по ставке ${pct(o.rate)} (предложение ${o.bank}).</li>
            <li><b>Платёж</b> равными долями: <b>${rub(best.pay)}</b> в месяц.</li>
            <li><b>Переплата:</b> ${rub(best.pay)} × ${best.term} − ${rub(NC.amount)} = <b>${rub(best.over)}</b>.</li>
            <li><b>Нагрузка (ПДН):</b> (${rub(totalPay)} + ${rub(best.pay)}) / ${rub(D.client.incomeCpg)} = <b>${best.pdnAfter}%</b>.</li>
          </ol>
          <p class="how__note">Расчёт по реальному предложению банка, без страховок и комиссий. Точные условия банк покажет в договоре.</p>
        </details>
        <button class="btn btn--primary btn--lg btn--block" type="button" data-nc-go="${o.id}">Перейти на сайт банка · ${o.bank}</button>
        <button class="btn btn--secondary btn--block" type="button" data-nc-start>Смотреть новые предложения</button>
        <p class="fine">Предложение действует до ${fmtD(o.validUntil)} (${leftText(o.validUntil)}). Не готовы решать сейчас — приходите позже: мы сохраним актуальные предложения.</p>`;
    }

    renderNcNudge();
    renderNcOffers();
  }

  /* подсказка: вместо нового кредита можно рефинансировать дорогие */
  function renderNcNudge() {
    const cans = active.filter((l) => l.refi === "can");
    if (!cans.length) { $("#ncNudge").hidden = true; return; }
    $("#ncNudge").hidden = false;
    const sum = cans.reduce((s, l) => s + l.balance, 0), mx = Math.max(...cans.map((l) => l.rate));
    const nRefi = validOffers().length, hasRefi = nRefi > 0;
    $("#ncNudge").innerHTML = `
      <span class="nudge__icon" aria-hidden="true">⇄</span>
      <div class="nudge__txt">
        <b>${hasRefi ? `По рефинансированию уже есть ${nRefi} ${plural(nRefi, "предложение", "предложения", "предложений")} банков` : "Сначала проверьте рефинансирование"}</b>
        <p>${hasRefi
          ? `Ближайшее действует до ${fmtD(validOffers().map((o) => o.validUntil).sort((a, b) => a - b)[0])}. Возможно, вам не нужен новый кредит: освободившихся денег в бюджете может хватить.`
          : `У вас ${cans.length} ${plural(cans.length, "потребительский кредит", "потребительских кредита", "потребительских кредитов")} на ${short(sum)}, ставка до ${pct(mx)}. Если объединить их в один, платёж может снизиться, а новый кредит понадобится не всем. Условия назовут банки.`}</p>
      </div>
      <button class="btn btn--secondary" type="button" data-view-switch="refi">Открыть рефинансирование</button>`;
  }
  document.addEventListener("click", (e) => {
    const sw = e.target.closest("[data-view-switch]");
    if (sw) { e.preventDefault(); closeFlow(); setView(sw.dataset.viewSwitch); window.scrollTo({ top: 0, behavior: "smooth" }); }
  });

  /* ---------- 2. Список предложений ---------- */
  function renderNcOffers() {
    const valid = ncValid(), exp = ncExpired();
    const req = NC.request, running = req && req.answers.length < req.sent.length;
    const acts = [];
    if (NC.offers.length || (req && req.answers.length)) acts.push(`<button class="btn btn--secondary btn--sm" type="button" data-nc-start>${running ? "Идёт запрос…" : "Смотреть новые"}</button>`);
    $("#ncOffersAct").innerHTML = acts.join("");

    if (!valid.length) {
      $("#ncOffersHint").textContent = exp.length ? "Срок действия предложений закончился" : "Предложений пока нет";
      $("#ncOffersList").innerHTML = `
        <div class="card banks-empty">
          <div>
            <h3 class="h3">${exp.length ? "Получите актуальные предложения" : `Узнайте условия в ${D.banks.length} банках одним запросом`}</h3>
            <p class="muted">${exp.length ? "Старые предложения перенесены в архив. Новый запрос займёт 1–2 минуты." : "Банки получат только обезличенные показатели и сами решат, готовы ли предложить условия. Каждый банк указывает, до какой даты действует его предложение."}</p>
          </div>
          <ul class="bank-row">${D.banks.map((b) => `<li><span class="bank-mark" style="--bank:${b.color}">${b.mark}</span>${b.bank}</li>`).join("")}</ul>
          <button class="btn btn--primary" type="button" data-nc-start>${exp.length ? "Смотреть новые" : "Узнать условия"}</button>
        </div>`;
    } else {
      const oldest = valid.map((o) => o.receivedAt).sort((a, b) => a - b)[0];
      $("#ncOffersHint").textContent = running ? `Обновляем: ответили ${req.answers.length} из ${req.sent.length}` : `Получены ${fmtD(oldest)} · до конца срока можно перейти в банк`;
      const ord = ncOrder(valid.filter((o) => o.amountMax >= NC.amount));
      const ordered = [...ord.list, ...ncOrdered(valid.filter((o) => o.amountMax < NC.amount))];
      $("#ncOffersList").innerHTML = ordered.map((o, i) => {
        const tooSmall = o.amountMax < NC.amount;
        const cc = ncCalcFor(o);
        const soon = daysLeft(o.validUntil) <= 2;
        const picked = NC.focus === o.id && !tooSmall;
        const top = ord.first && i === 0 && !tooSmall;
        return `
        <article class="offer card ${tooSmall ? "is-dim" : ""} ${top ? "is-top" : ""} ${picked ? "is-picked" : ""}">
          <header class="offer__head">
            <span class="bank-mark bank-mark--lg" style="--bank:${o.color}">${o.mark}</span>
            <div><b>${o.bank}</b><small>Получено ${fmtD(o.receivedAt)}${o.fresh ? " · новое" : ""}</small></div>
            <span class="badge badge--${soon ? "warn" : "ok"}">До ${fmtD(o.validUntil)}</span>
          </header>
          ${top ? `<p class="offer__top">Идёт первым: лучше остальных по вашему пожеланию (${wishText(goals()[0])}). Это только порядок показа — выбрать можно любое предложение.</p>` : ""}
          <dl class="offer__facts">
            <div><dt>Ставка, годовых</dt><dd>ставка ${pct(o.rate)}</dd></div>
            <div><dt>Сумма</dt><dd>до ${short(o.amountMax)}</dd></div>
            <div><dt>Срок</dt><dd>до ${termText(o.termMax)}</dd></div>
          </dl>
          <p class="offer__closes ${soon ? "is-soon" : ""}">${soon ? "Скоро истекает: " : "Действует: "}${leftText(o.validUntil)}</p>
          ${tooSmall
            ? `<p class="offer__no">Максимальная сумма ${short(o.amountMax)} меньше нужной ${short(NC.amount)}</p>`
            : `<div class="offer__gain"><b class="pos">${short(cc.pay)}/мес</b><span>${termText(cc.term)} · переплата ${short(cc.over)} · нагрузка ${cc.pdnAfter}%</span></div>${ncMarks(o)}`}
          <div class="offer__btns">
            ${tooSmall ? "" : picked
              ? `<button class="btn btn--secondary btn--block" type="button" data-nc-unfocus>Расчёт показан выше · снять</button>`
              : `<button class="btn btn--secondary btn--block" type="button" data-nc-focus="${o.id}">Показать расчёт</button>`}
            <button class="btn ${picked ? "btn--primary" : "btn--secondary"} btn--block" type="button" data-nc-go="${o.id}" ${tooSmall ? "disabled" : ""}>Перейти на сайт банка</button>
          </div>
        </article>`;
      }).join("");
    }

    const arch = [...exp.map((o) => ({ o, why: "Срок действия истёк" })), ...NC.archive.map((a) => ({ o: a, why: a.reason }))];
    $("#ncArchiveBox").hidden = !arch.length;
    $("#ncArchiveCount").textContent = arch.length;
    $("#ncArchiveList").innerHTML = arch.map(({ o, why }) =>
      `<div class="mini-row"><span><b>${o.bank}</b><small>ставка ${pct(o.rate)} · до ${fmtD(o.validUntil)} · получено ${fmtD(o.receivedAt)}</small></span><span class="badge">${why}</span></div>`).join("");
  }

  /* ---------- 3. «Мои заявки»: карточка запроса на новый кредит ---------- */
  function ncAppCard() {
    const req = NC.request, valid = ncValid();
    if (req && req.sent.length) {
      const done = req.answers.length, total = req.sent.length;
      const status = NC.chosen ? ["Переход в банк", "primary"] : done < total ? [`Ответили ${done} из ${total}`, "warn"] : valid.length ? [`${valid.length} ${plural(valid.length, "предложение", "предложения", "предложений")} сохранено`, "ok"] : ["Предложений нет", "no"];
      const first = valid.length ? valid.map((o) => o.validUntil).sort((a, b) => a - b)[0] : null;
      return `
      <article class="card app">
        <header class="app__head">
          <div><b>Новый кредит · ${short(req.amount)} на ${termText(req.term)}</b><small>Показатели ушли в ${total} ${plural(total, "банк", "банка", "банков")} · сегодня</small></div>
          <span class="badge badge--${status[1]}">${status[0]}</span>
        </header>
        <div class="bar"><span style="width:${(done / total) * 100}%;${done < total ? "background:var(--warn-bar)" : ""}"></span></div>
        <p class="muted">${NC.chosen ? `Вы выбрали ${NC.offers.find((o) => o.id === NC.chosen).bank}. Оформление продолжается на сайте банка.` : done < total ? "Ждём ответы банков. Мы пришлём уведомление, когда ответят все." : valid.length ? `Предложения сохранены. Ближайшее действует до ${fmtD(first)}.` : "Банки не дали предложений. Измените сумму или попробуйте позже."}</p>
        <button class="btn btn--secondary" type="button" data-nc-open>Открыть</button>
      </article>`;
    }
    if (valid.length) {
      const first = valid.map((o) => o.validUntil).sort((a, b) => a - b)[0];
      return `
      <article class="card app">
        <header class="app__head">
          <div><b>Новый кредит · сохранённые предложения</b><small>Получены ${fmtD(valid.map((o) => o.receivedAt).sort((a, b) => a - b)[0])}</small></div>
          <span class="badge badge--ok">${valid.length} ${plural(valid.length, "предложение", "предложения", "предложений")}</span>
        </header>
        <p class="muted">Ближайшее действует до ${fmtD(first)}. Можно перейти в банк или запросить новые условия.</p>
        <button class="btn btn--secondary" type="button" data-view-switch="new">Открыть предложения</button>
      </article>`;
    }
    return "";
  }

  /* ---------- ФЛОУ нового кредита ---------- */
  const ncFlow = $("#ncFlow"), ncBody = $("#ncFlowBody");
  function ncOpen(step) {
    if (!ncFlow.open) ncFlow.showModal ? ncFlow.showModal() : ncFlow.setAttribute("open", "");
    if (step) NC.flowStep = step;
    ncRenderFlow();
  }
  function ncClose() { ncFlow.open && ncFlow.close(); }
  ncFlow.addEventListener("click", (e) => { if (e.target === ncFlow || e.target.closest("[data-close]")) ncClose(); });

  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-nc-start]")) {
      const r = NC.request;
      if (r && r.answers.length < r.sent.length) return ncOpen("wait");
      ncOpen("check");
    }
    const nf = e.target.closest("[data-nc-focus]");
    if (nf) { NC.focus = nf.dataset.ncFocus; renderNc(); $("#nc").scrollIntoView({ behavior: "smooth" }); }
    if (e.target.closest("[data-nc-unfocus]")) { NC.focus = null; renderNc(); }
    const go = e.target.closest("[data-nc-go]");
    if (go) { NC.chosen = go.dataset.ncGo; renderNc(); renderApps(); ncOpen("go"); }
    if (e.target.closest("[data-nc-open]")) {
      const r = NC.request;
      ncOpen(NC.chosen ? "go" : r && r.answers.length < r.sent.length ? "wait" : "result");
    }
  });

  
  function ncRenderFlow() {
    const head = (t, sub) => `
      <header class="flow__head">
        <div><h2 class="h3" id="ncFlowTitle">${t}</h2>${sub ? `<p class="muted">${sub}</p>` : ""}</div>
        <button class="icon-btn" data-close aria-label="Закрыть">×</button>
      </header>`;
    const stepper = (i) => `<ol class="flow__steps" aria-label="Шаги">${stepNames.map((s, k) => `<li class="${k < i ? "is-done" : k === i ? "is-current" : ""}">${s}</li>`).join("")}</ol>`;
    const req = NC.request;

    /* --- 1. Что уходит в банки --- */
    if (NC.flowStep === "check") {
      const ref = ncRef();
      const total = D.banks.filter((b) => !cutoffFail(b)).length;
      const metrics = D.sentMetrics.filter(([k]) => !k.startsWith("Рефинансируемые"));
      ncBody.innerHTML = head("Отправим банкам показатели", "Банки не узнают, кто вы: уходит только набор обезличенных данных") + stepper(0) + `
        <dl class="summary">
          <div><dt>Цель</dt><dd>Получить кредит</dd></div>
          <div><dt>Сумма</dt><dd>${rub(NC.amount)}</dd></div>
          <div><dt>Срок</dt><dd>${termText(NC.term)}</dd></div>
          <div><dt>Нагрузка после</dt><dd>${rngPct(ref.pdnLo, ref.pdnHi)} <small>(сейчас ${pdn}%)</small></dd></div>
        </dl>
        <details class="details details--flat metrics">
          <summary>Какие показатели получат банки</summary>
          <dl class="kv">${metrics.map(([k, v]) => `<div><dt>${k}</dt><dd>${k.startsWith("Долговая") ? pdn + "% по текущим кредитам" : k.startsWith("Параметры") ? "цель, сумма, срок" : v}</dd></div>`).join("")}</dl>
          <p class="metrics__no"><b>Не передаём:</b> ${D.notSent.join(", ")}.</p>
          <p class="metrics__no">Если банк согласен, он назовёт условия и срок их действия. Если вам понравится предложение, вы перейдёте на сайт банка и введёте свои данные там.</p>
        </details>
        <ul class="checks">
          <li class="is-ok"><b>Кредитная история актуальна</b><small>Данные на ${todayText}. Отдельно обновлять не нужно.</small></li>
          ${banItem()}
          <li class="is-ok"><b>Закрытые кредиты отмечены закрытыми</b><small>Нашли ошибку в истории? <a class="link" href="#">Оспорить</a></small></li>
        </ul>
        ${blockedByBan() ? `<p class="verdict verdict--warn">Запрос в банки не отправлен: при самозапрете банки откажут. После снятия запрета вернитесь сюда.</p>
        <button class="btn btn--primary btn--lg btn--block" disabled>Отправить показатели</button>` : `
        <label class="consent"><input type="checkbox" id="ncConsent"> <span>Согласна отправить в ${total} ${plural(total, "банк", "банка", "банков")} обезличенный набор показателей. ФИО, паспорт и телефон банкам не передаются.</span></label>
        <button class="btn btn--primary btn--lg btn--block" id="ncSend" disabled>Отправить показатели</button>`}`;
      if (!blockedByBan()) {
        $("#ncConsent").addEventListener("change", (e) => ($("#ncSend").disabled = !e.target.checked));
        $("#ncSend").addEventListener("click", ncSendRequest);
      }
      return;
    }

    /* --- 2–3. Ожидание ответов и выбор --- */
    if (NC.flowStep === "wait" || NC.flowStep === "result") {
      if (!req) return ncClose();
      const total = req.sent.length, done = req.answers.length, all = done === total;
      const fit = ncValid().filter((o) => o.amountMax >= NC.amount);
      if (all && !fit.length) { NC.flowStep = "declined"; return ncRenderFlow(); }
      const sentRows = req.sent.map((b) => {
        const a = req.answers.find((x) => x.id === b.id);
        const old = NC.offers.find((o) => o.id === b.id && !o.fresh && daysLeft(o.validUntil) >= 0);
        let st, sub = "";
        if (!a) st = `<span class="spinner" aria-hidden="true"></span><span class="muted">Ждём ответ</span>`;
        else if (a.noAnswer) { st = `<span class="badge">Нет ответа</span>`; sub = old ? `<small>Действует прежнее предложение до ${fmtD(old.validUntil)}</small>` : ""; }
        else if (a.ok) st = `<span class="badge badge--ok">Есть предложение</span>`;
        else { st = `<span class="badge badge--no">Отказ</span>`; sub = `<small>${a.reason}</small>`; }
        return `<li class="bank-st ${a ? (a.ok ? "is-ok" : "is-no") : ""}"><span class="bank-mark" style="--bank:${b.color}">${b.mark}</span><span class="bank-st__name">${b.bank}${sub}</span>${st}</li>`;
      }).join("");
      const skipped = req.excluded.map(({ b, reason }) =>
        `<li class="bank-st is-skip"><span class="bank-mark" style="--bank:${b.color}">${b.mark}</span><span class="bank-st__name">${b.bank}<small>${reason}</small></span><span class="badge">Не отправляли</span></li>`).join("");
      const sorted = ncOrdered(fit).map(ncCalcFor);
      const offers = sorted.map((cc, i) => `
        <li class="res">
          <span class="bank-mark bank-mark--lg" style="--bank:${cc.o.color}">${cc.o.mark}</span>
          <div class="res__main">
            <b>${cc.o.bank}${cc.o.fresh ? ` <span class="badge badge--primary">Новое</span>` : ""}</b>
            <small>ставка ${pct(cc.o.rate)} · до ${fmtD(cc.o.validUntil)} · ${termText(cc.term)}</small>
            <span class="res__gain">${short(cc.pay)}/мес · переплата ${short(cc.over)}</span>
            ${ncMarks(cc.o)}
          </div>
          <button class="btn btn--secondary" data-nc-choose="${cc.o.id}">Выбрать</button>
        </li>`).join("");
      ncBody.innerHTML = head(all ? "Все банки ответили" : "Собираем ответы банков", all ? "Выберите подходящее предложение или вернитесь позже" : "Обычно это занимает 1–2 минуты. Окно можно закрыть, ответы сохранятся.") + stepper(all ? 2 : 1) + `
        <div class="progress"><div class="progress__bar"><span style="width:${(done / total) * 100}%"></span></div><span class="progress__txt">Ответили ${done} из ${total}</span></div>
        ${offers ? `<ul class="results">${offers}</ul>` : ""}
        ${all ? `<div class="later"><button class="btn btn--secondary btn--block" type="button" data-nc-later>Пока не подходит — приду позже</button></div>` : ""}
        <details class="details details--flat" ${all ? "" : "open"}><summary>Статус по банкам</summary><ul class="bank-list">${sentRows}${skipped}</ul></details>`;
      return;
    }

    /* --- Банки не дали предложений --- */
    if (NC.flowStep === "declined") {
      const reasons = [...new Set([...req.answers.filter((a) => a.reason).map((a) => a.reason), ...req.excluded.map((x) => x.reason)])];
      ncBody.innerHTML = head("Предложений пока нет", "Так бывает. Вот что можно сделать") + stepper(2) + `
        <div class="reasons"><b>Что ответили банки</b><ul>${(reasons.length ? reasons : ["Запрошенная сумма выше лимитов банков"]).map((r) => `<li>${r}</li>`).join("")}</ul></div>
        <ol class="next">
          <li><b>Попробуйте меньшую сумму или больший срок</b><p>Так нагрузка на доход ниже, и шанс получить предложение выше.</p><button class="btn btn--secondary" data-nc-edit>Изменить параметры</button></li>
          <li><b>Проверьте рефинансирование</b><p>Если объединить действующие кредиты, платёж может снизиться, и новый кредит не понадобится.</p><button class="btn btn--secondary" data-view-switch="refi">Открыть рефинансирование</button></li>
          <li><b>Проверьте кредитную историю на ошибки</b><p>Закрытый кредит, который висит действующим, повышает нагрузку в глазах банка.</p><a class="link" href="#load">Открыть нагрузку →</a></li>
          <li><b>Повторите запрос через 30 дней</b><p>Условия банков меняются. Мы напомним, когда можно попробовать снова.</p>
            <label class="consent"><input type="checkbox" id="ncRemind" checked> <span>Напомнить ${fmtD(addDays(30))}</span></label></li>
        </ol>
        <button class="btn btn--primary btn--block" data-close>Понятно</button>`;
      return;
    }

    /* --- «Приходите позже» --- */
    if (NC.flowStep === "later") {
      const valid = ncValid().sort((a, b) => a.validUntil - b.validUntil), first = valid[0];
      ncBody.innerHTML = head("Приходите позже", "Мы сохранили ваши предложения, пока они действуют") + stepper(2) + `
        <ul class="results results--plain">${valid.map((o) => `
          <li class="res"><span class="bank-mark" style="--bank:${o.color}">${o.mark}</span>
            <div class="res__main"><b>${o.bank}</b><small>ставка ${pct(o.rate)} · действует до ${fmtD(o.validUntil)}</small></div></li>`).join("")}</ul>
        <p class="note">Когда вернётесь, мы покажем эти предложения, пока они действуют, и кнопку «Смотреть новые», чтобы обновить список.</p>
        ${first ? `<label class="consent"><input type="checkbox" id="ncRemind" checked> <span>Напомнить за 2 дня до конца срока: ${fmtD(addDays(Math.max(0, daysLeft(first.validUntil) - 2)))}</span></label>` : ""}
        <button class="btn btn--primary btn--block" data-close>Хорошо</button>`;
      return;
    }

    /* --- 4. Переход на сайт банка --- */
    if (NC.flowStep === "go") {
      const o = NC.offers.find((x) => x.id === NC.chosen);
      if (!o) return ncClose();
      const cc = ncCalcFor(o);
      const url = `https://partner.example/${o.id}/credit?utm_source=credistory&utm_medium=lk&utm_campaign=new_credit&utm_content=${o.id}&lead_id=${NC.leadId || "CR-DEMO"}`;
      ncBody.innerHTML = head(`Переход в банк: ${o.bank}`, "Последний шаг — на сайте банка") + stepper(3) + `
        <div class="go">
          <span class="bank-mark bank-mark--lg" style="--bank:${o.color}">${o.mark}</span>
          <dl class="summary summary--tight">
            <div><dt>Сумма</dt><dd>${rub(NC.amount)}</dd></div>
            <div><dt>Ставка, годовых</dt><dd>ставка ${pct(o.rate)}</dd></div>
            <div><dt>Платёж</dt><dd>${short(cc.pay)}/мес · ${termText(cc.term)}</dd></div>
            <div><dt>Предложение действует</dt><dd>до ${fmtD(o.validUntil)}</dd></div>
          </dl>
        </div>
        <ol class="steps steps--compact">
          <li class="step is-current"><span class="step__dot">1</span><div><b>Перейдите на сайт банка</b><p>Вы введёте свои данные там: мы их банку не передавали</p></div></li>
          <li class="step"><span class="step__dot">2</span><div><b>Оформите заявку и подпишите договор</b><p>Онлайн или в отделении — как предложит банк</p></div></li>
          <li class="step"><span class="step__dot">3</span><div><b>Получите деньги</b><p>Новый кредит появится в вашей кредитной истории, мы подтвердим выдачу по ней</p></div></li>
        </ol>
        <a class="btn btn--primary btn--lg btn--block" href="#" id="ncGoPartner">Перейти на сайт банка</a>
        <p class="fine">Демо: переход не выполняется. В продукте ссылка содержит метки для учёта лида:<br><code>${esc(url)}</code></p>
        <button class="btn btn--text btn--block" type="button" id="ncBack">${req && req.answers.length ? "Вернуться к предложениям" : "Закрыть"}</button>`;
      $("#ncGoPartner").addEventListener("click", (e) => e.preventDefault());
      $("#ncBack").addEventListener("click", () => { NC.chosen = null; renderNc(); renderApps(); if (req && req.answers.length) ncOpen("result"); else ncClose(); });
    }
  }

  function ncSendRequest() {
    ncTimers.forEach(clearTimeout); ncTimers = [];
    const excluded = [], sent = [];
    D.banks.forEach((b) => (cutoffFail(b) ? excluded.push({ b, reason: "Не подходит по условиям банка" }) : sent.push(b)));
    NC.leadId = "CR-" + Date.now().toString(36).toUpperCase();
    const updating = NC.offers.length > 0;
    NC.request = { amount: NC.amount, term: NC.term, sent, excluded, answers: [], started: Date.now(), updating };
    NC.chosen = null; NC.focus = null; NC.flowStep = "wait";
    ncRenderFlow(); renderNc(); renderApps();
    sent.forEach((b) => {
      ncTimers.push(setTimeout(() => {
        const r = NC.request; if (!r) return;
        const silent = updating && NC.scenario === "nc-saved" && b.id === "gpb";
        if (silent) r.answers.push({ id: b.id, ok: false, noAnswer: true });
        else if (NC.scenario === "nc-decline") r.answers.push({ id: b.id, ok: false, reason: ["Не подходит по условиям банка", "Банк не готов сделать предложение", "Не подходит по условиям банка"][sent.indexOf(b) % 3] });
        else {
          const delta = updating ? ({ sber: -0.4, sovcom: 0.3 }[b.id] || 0) : 0;
          const prev = NC.offers.find((o) => o.id === b.id);
          if (prev) NC.archive.unshift(Object.assign({}, prev, { reason: "Заменено новым" }));
          NC.offers = NC.offers.filter((o) => o.id !== b.id);
          NC.offers.push(ncMakeOffer(b, today, addDays(b.ncOffer.validDays), { fresh: updating, rate: Math.round((b.ncOffer.rate + delta) * 10) / 10 }));
          r.answers.push({ id: b.id, ok: true });
        }
        renderNc(); renderApps();
        if (ncFlow.open && (NC.flowStep === "wait" || NC.flowStep === "result")) ncRenderFlow();
      }, b.delay || 800));
    });
  }

  ncBody.addEventListener("click", (e) => {
    const ch = e.target.closest("[data-nc-choose]");
    if (ch) { NC.chosen = ch.dataset.ncChoose; renderNc(); renderApps(); ncOpen("go"); return; }
    if (e.target.closest("[data-nc-later]")) { ncOpen("later"); renderApps(); return; }
    if (e.target.closest("[data-nc-edit]")) { ncClose(); $("#nc").scrollIntoView({ behavior: "smooth" }); return; }
    if (e.target.closest("[data-view-switch]")) ncClose();
  });

  /* ---------- ОПРОС ОБ АТРИБУЦИИ (ненавязчивый) ----------
     Показываем, если клиент смотрел предложение банка у нас, а кредит в этом банке
     появился в КИ без перехода по нашей ссылке. Один раз; «Не сейчас» скрывает на 30 дней. */
  const SV_KEY = "refi_survey_" + D.attribution.id;
  const svRead = () => { try { return JSON.parse(localStorage.getItem(SV_KEY) || "null"); } catch (e) { return null; } };
  const svWrite = (v) => { try { localStorage.setItem(SV_KEY, JSON.stringify(v)); } catch (e) { /* без хранилища — до перезагрузки */ } };
  const sv = $("#survey"), A = D.attribution;
  let svAnswer = {};
  function renderSurvey(step) {
    const head = (t) => `
      <div class="survey__head">
        <span class="survey__eyebrow" id="surveyTitle">Вопрос на 10 секунд</span>
        <button class="survey__x" type="button" data-sv="later" aria-label="Не сейчас">×</button>
      </div>
      <p class="survey__q">${t}</p>`;
    if (step === 1) {
      sv.innerHTML = head(`${A.issued} вы оформили ${A.product} в ${A.bankIn}. Помогла ли Кредистория с этим решением?`) + `
        <div class="survey__opts" role="group" aria-label="Ответ">
          <button type="button" class="survey__opt" data-q1="found">Да, нашла это предложение здесь</button>
          <button type="button" class="survey__opt" data-q1="compared">Сравнила здесь, оформила сама в банке</button>
          <button type="button" class="survey__opt" data-q1="no">Нет, решила без Кредистории</button>
        </div>
        <p class="survey__fine">${A.viewed} вы смотрели ${A.viewedWhat} в Кредистории. Ответ анонимен для банка и не влияет на ваши предложения.</p>`;
    } else if (step === 2) {
      sv.innerHTML = head("Спасибо! И последнее: как вы оформили карту?") + `
        <div class="survey__opts" role="group" aria-label="Способ оформления">
          <button type="button" class="survey__opt" data-q2="app">В приложении или на сайте банка</button>
          <button type="button" class="survey__opt" data-q2="call">Банк сам позвонил с предложением</button>
          <button type="button" class="survey__opt" data-q2="office">В отделении</button>
          <button type="button" class="survey__opt survey__opt--ghost" data-q2="skip">Пропустить</button>
        </div>`;
    } else {
      sv.innerHTML = `<div class="survey__done"><span class="survey__ok" aria-hidden="true">✓</span><p><b>Спасибо за ответ.</b> Он помогает нам показывать вам более точные предложения.</p><button class="survey__x" type="button" data-sv="close" aria-label="Закрыть">×</button></div>`;
      setTimeout(() => { if (sv.querySelector(".survey__done")) sv.hidden = true; }, 4000);
    }
  }
  function maybeShowSurvey(force) {
    const st = svRead();
    if (!force && st && (st.answered || (st.snoozeUntil && st.snoozeUntil > Date.now()))) { sv.hidden = true; return; }
    svAnswer = {};
    renderSurvey(1); sv.hidden = false;
  }
  sv.addEventListener("click", (e) => {
    const t = e.target.closest("button"); if (!t) return;
    if (t.dataset.sv === "later") { svWrite({ snoozeUntil: Date.now() + 30 * 864e5 }); sv.hidden = true; console.info("[survey] snoozed 30d"); return; }
    if (t.dataset.sv === "close") { sv.hidden = true; return; }
    if (t.dataset.q1) {
      svAnswer.influence = t.dataset.q1;
      if (t.dataset.q1 === "no") { finish(); } else renderSurvey(2);
    }
    if (t.dataset.q2) { if (t.dataset.q2 !== "skip") svAnswer.channel = t.dataset.q2; finish(); }
    function finish() {
      svWrite({ answered: true, answer: svAnswer, at: new Date().toISOString() });
      // в продукте: событие attribution_survey_answered { attribution_id, bank, influence, channel }
      console.info("[survey] answered", { attribution_id: A.id, bank: A.bank, ...svAnswer });
      renderSurvey(3);
    }
  });
  $("#showSurvey").addEventListener("click", () => { maybeShowSurvey(true); sv.scrollIntoView({ behavior: "smooth", block: "center" }); });
  setTimeout(() => maybeShowSurvey(false), 1500);

  const pp = $("#profilePanel");
  pp.innerHTML = `<div class="container"><div class="card profile">
    <b>${D.client.fullName}</b>
    <span>${D.client.city} · ${D.client.age} года</span><span>Паспорт ${D.client.passport}</span><span>${D.client.phone}</span><span>${D.client.email}</span>
    <button class="btn btn--secondary" type="button" data-logout>Выйти</button>
  </div></div>`;
  $("#profileBtn").addEventListener("click", (e) => { const open = pp.hidden; pp.hidden = !open; e.currentTarget.setAttribute("aria-expanded", open); });

  $("#scenario").addEventListener("change", (e) => {
    const v = e.target.value;
    timers.forEach(clearTimeout); timers = []; ncTimers.forEach(clearTimeout); ncTimers = [];
    closeFlow(); ncClose();
    if (v.indexOf("nc") === 0) { NC.scenario = v; ncSeed(v); NC.amount = D.ncDefault.amount; NC.term = D.ncDefault.term; setView("new", true); }
    else { S.scenario = v; seedScenario(v); S.term = recommendTerm().term; setView("refi", true); }
    renderAll();
  });
  $("#selfBan").addEventListener("change", (e) => { selfBan = e.target.value; if (flow.open && S.flowStep === "check") renderFlow(); if (ncFlow.open && NC.flowStep === "check") ncRenderFlow(); });
  $("#optionFlag").addEventListener("change", (e) => { optionOn = e.target.checked; renderAll(); if (flow.open && (S.flowStep === "wait" || S.flowStep === "result")) renderFlow(); });
  $("#resetDemo").addEventListener("click", () => {
    timers.forEach(clearTimeout); timers = []; ncTimers.forEach(clearTimeout); ncTimers = [];
    closeFlow(); ncClose();
    Object.assign(S, JSON.parse(JSON.stringify(DEFAULT))); seedScenario("new");
    Object.assign(NC, ncDefaults()); ncSeed("nc");
    $("#scenario").value = "nc"; selfBan = "none"; $("#selfBan").value = "none";
    Object.assign(PREF, PREF_DEFAULT);
    setView("new", true);
    applyPrefs();
  });

  function bindChips(sel, cb) {
    $(sel).addEventListener("click", (e) => {
      const b = e.target.closest(".chip"); if (!b) return;
      $$(".chip", $(sel)).forEach((x) => { x.classList.toggle("is-active", x === b); x.setAttribute("aria-selected", x === b); });
      cb(b.dataset.f);
    });
  }

  function renderAll() { renderGoals(); renderHeader(); renderPick(); renderSave(); renderOffers(); renderLoans(); renderNc(); renderApps(); }
  document.body.dataset.view = view;
  renderAll(); renderLoad(); renderHist();

  const links = $$(".subnav a");
  const io = new IntersectionObserver((ents) => ents.forEach((en) => {
    if (en.isIntersecting) links.forEach((a) => a.classList.toggle("is-active", a.getAttribute("href") === "#" + en.target.id));
  }), { rootMargin: "-40% 0px -55% 0px" });
  ["nc", "ncOffers", "save", "offers", "loans", "load", "apps", "history"].forEach((id) => io.observe(document.getElementById(id)));

  const sticky = $("#stickyCta");
  new IntersectionObserver(([en]) => sticky.classList.toggle("is-visible", !en.isIntersecting)).observe($("#saveResult"));
  const ncSticky = $("#ncSticky");
  new IntersectionObserver(([en]) => ncSticky.classList.toggle("is-visible", !en.isIntersecting)).observe($("#ncResult"));
};

