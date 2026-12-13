/* NOEVO STUDIO — página inicial e agendamento */
(function () {
  const { sb, $, $$, esc, reveal, enter, stagger, money, duration, dayKey, addDays, weekdayOf, fmtKey, toast, friendlyError, requireLogin } = window.App;

  const state = { services: [], barbers: [], hours: [], serviceId: null, barberId: null, day: null, time: null, slotsToken: 0 };
  const DAYS_AHEAD = 30;
  const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

  const svc = () => state.services.find((s) => s.id === state.serviceId);
  const barber = () => state.barbers.find((b) => b.id === state.barberId);
  const hoursFor = (key) => state.hours.find((h) => h.weekday === weekdayOf(key));
  const isOpen = (key) => { const h = hoursFor(key); return !!(h && h.opens); };
  const hhmm = (t) => (t ? t.slice(0, 5).replace(/^0/, "").replace(":00", "h").replace(":", "h") : "");

  async function load() {
    const [s, b, h] = await Promise.all([
      sb.from("services").select("id, name, description, duration_min, price_cents").eq("active", true).order("sort_order"),
      sb.from("barbers").select("id, name, specialty, bio, photo_url").eq("active", true).order("sort_order"),
      sb.from("business_hours").select("*").order("weekday"),
    ]);
    if (s.error || b.error || h.error) throw s.error || b.error || h.error;
    state.services = s.data; state.barbers = b.data; state.hours = h.data;
  }

  /* ---------- vitrine ---------- */
  function renderServices() {
    const list = $("[data-services-list]");
    list.removeAttribute("aria-busy");
    list.innerHTML = state.services.map((s, i) => `
      <li class="menu-board__row reveal" style="--i:${i}">
        <div class="menu-board__name">
          <strong>${esc(s.name)}</strong>
          ${s.description ? `<span>${esc(s.description)}</span>` : ""}
        </div>
        <span class="menu-board__leader" aria-hidden="true"></span>
        <span class="menu-board__time">${duration(s.duration_min)}</span>
        <span class="menu-board__price">${money(s.price_cents)}</span>
        <button type="button" class="btn btn--outline btn--sm" data-pick-service="${s.id}" aria-label="Agendar ${esc(s.name)}">Agendar</button>
      </li>`).join("");
  }

  function renderTeam() {
    const list = $("[data-team-list]");
    list.removeAttribute("aria-busy");
    list.innerHTML = state.barbers.map((b, i) => `
      <li class="team__member">
        <div class="team__photo reveal" style="--i:${i}">${b.photo_url ? `<img src="${esc(b.photo_url)}" alt="${esc(b.name)}" loading="lazy">` : ""}</div>
        <h3 class="team__name">${esc(b.name)}</h3>
        ${b.specialty ? `<p class="team__role">${esc(b.specialty)}</p>` : ""}
        ${b.bio ? `<p class="team__bio">${esc(b.bio)}</p>` : ""}
        <button type="button" class="link" data-pick-barber="${b.id}">Agendar com ${esc(b.name.split(" ")[0])}</button>
      </li>`).join("");
  }

  function renderHours() {
    const open = state.hours.filter((h) => h.opens);
    if (!open.length) return;
    const first = open[0], same = open.every((h) => h.opens === first.opens && h.closes === first.closes);
    const days = open.map((h) => h.weekday);
    const contiguous = days.every((d, i) => i === 0 || d === days[i - 1] + 1);
    const range = contiguous && days.length > 1 ? `${WEEKDAYS[days[0]]} a ${WEEKDAYS[days[days.length - 1]]}` : days.map((d) => WEEKDAYS[d]).join(", ");
    const text = same ? `${range[0].toUpperCase() + range.slice(1)}, das ${hhmm(first.opens)} às ${hhmm(first.closes)}` : range;
    $$("[data-hours]").forEach((el) => (el.textContent = text));
  }

  /* ---------- escolhas do agendamento ---------- */
  function renderChoices() {
    $('[data-choices="service"]').innerHTML = state.services.map((s) => `
      <label class="choice">
        <input type="radio" name="service" value="${s.id}">
        <span class="choice__body"><strong>${esc(s.name)}</strong><span>${duration(s.duration_min)}</span><em>${money(s.price_cents)}</em></span>
      </label>`).join("");

    $('[data-choices="barber"]').innerHTML = state.barbers.map((b) => `
      <label class="choice choice--barber">
        <input type="radio" name="barber" value="${b.id}">
        <span class="choice__body">
          ${b.photo_url ? `<img src="${esc(b.photo_url)}" alt="" loading="lazy">` : `<span class="choice__initial">${esc(b.name[0])}</span>`}
          <strong>${esc(b.name)}</strong>
        </span>
      </label>`).join("");
  }

  function renderDays() {
    const track = $("[data-days-track]");
    const today = dayKey();
    let html = "";
    for (let i = 0; i < DAYS_AHEAD; i++) {
      const key = addDays(today, i);
      const open = isOpen(key);
      const wd = i === 0 ? "Hoje" : i === 1 ? "Amanhã" : fmtKey(key, { weekday: "short" }).replace(".", "");
      html += `
        <label class="day${open ? "" : " is-closed"}">
          <input type="radio" name="day" value="${key}" ${open ? "" : "disabled"}>
          <span class="day__body"><span class="day__wd">${esc(wd)}</span><strong>${fmtKey(key, { day: "2-digit" })}</strong><span class="day__m">${fmtKey(key, { month: "short" }).replace(".", "")}</span></span>
        </label>`;
    }
    track.innerHTML = html;
    stagger(track, 10);
  }

  async function loadSlots() {
    const box = $("[data-slots]");
    state.time = null;
    updateTicket();
    if (!state.serviceId || !state.barberId || !state.day) {
      box.innerHTML = `<p class="slots__empty">Escolha serviço, barbeiro e dia para ver os horários livres.</p>`;
      return;
    }
    const token = ++state.slotsToken;
    box.setAttribute("aria-busy", "true");
    box.innerHTML = `<p class="slots__empty">Buscando horários…</p>`;
    const { data, error } = await sb.rpc("get_available_slots", { p_barber: state.barberId, p_service: state.serviceId, p_date: state.day });
    if (token !== state.slotsToken) return;
    box.removeAttribute("aria-busy");
    if (error) {
      box.innerHTML = `<p class="slots__empty">Não foi possível carregar os horários. ${esc(friendlyError(error))}</p>`;
      return;
    }
    if (!data.length) {
      box.innerHTML = `<p class="slots__empty">Sem horários livres com ${esc(barber().name.split(" ")[0])} nesse dia. Tente outro dia ou outro barbeiro.</p>`;
      return;
    }
    const groups = { Manhã: [], Tarde: [], Noite: [] };
    data.forEach(({ slot }) => {
      const h = +slot.slice(0, 2);
      groups[h < 12 ? "Manhã" : h < 18 ? "Tarde" : "Noite"].push(slot);
    });
    let n = 0;
    box.innerHTML = Object.entries(groups).filter(([, v]) => v.length).map(([label, slots]) => `
      <div class="slots__group"><span class="slots__label">${label}</span>
        <div class="slots__grid stagger">${slots.map((t) => `<label class="slot" style="--i:${Math.min(n++, 16)}"><input type="radio" name="time" value="${t}"><span>${t}</span></label>`).join("")}</div>
      </div>`).join("");
    enter(box);
  }

  function updateTicket() {
    const s = svc(), b = barber();
    const set = (k, v) => {
      const el = $(`[data-t="${k}"]`), text = v || "—";
      if (el.textContent !== text) { el.textContent = text; if (v) enter(el, "is-changed"); }
    };
    set("service", s && `${s.name} · ${duration(s.duration_min)}`);
    set("barber", b && b.name);
    set("day", state.day && fmtKey(state.day, { weekday: "long", day: "numeric", month: "long" }));
    set("time", state.time);
    set("price", s && money(s.price_cents));
    $("[data-confirm]").disabled = !(s && b && state.day && state.time);
    $("[data-booking-error]").textContent = "";
  }

  function pick(name, value) {
    const input = $(`[data-booking] input[name="${name}"][value="${value}"]`);
    if (input) { input.checked = true; input.dispatchEvent(new Event("change", { bubbles: true })); }
  }

  function scrollToBooking(stepName) {
    const target = $(`[data-step="${stepName}"]`) || $("#agendar");
    scrollToEl(target);
  }

  function scrollToEl(target) {
    target.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }

  /* Depois de cada escolha, leva a pessoa para a próxima etapa que falta. */
  function nextStep() {
    if (!state.serviceId) return $('[data-step="service"]');
    if (!state.barberId) return $('[data-step="barber"]');
    if (!state.day) return $('[data-step="day"]');
    if (!state.time) return $("[data-slots]");
    return $('[data-step="notes"]');
  }

  let advanceTimer = 0;
  function advance(afterSlots) {
    clearTimeout(advanceTimer);
    advanceTimer = setTimeout(() => scrollToEl(nextStep()), afterSlots ? 120 : 260);
  }

  function bindBooking() {
    const form = $("[data-booking]");
    form.addEventListener("change", (e) => {
      const { name, value } = e.target;
      const manual = e.isTrusted;
      if (name === "service") { state.serviceId = value; loadSlots().then(() => manual && advance(true)); }
      if (name === "barber") { state.barberId = value; loadSlots().then(() => manual && advance(true)); }
      if (name === "day") { state.day = value; loadSlots().then(() => manual && advance(true)); }
      if (name === "time") { state.time = value; updateTicket(); if (manual) advance(); }
    });

    document.addEventListener("click", (e) => {
      const ps = e.target.closest("[data-pick-service]");
      if (ps) { pick("service", ps.dataset.pickService); scrollToBooking(state.barberId ? "day" : "barber"); }
      const pb = e.target.closest("[data-pick-barber]");
      if (pb) { pick("barber", pb.dataset.pickBarber); scrollToBooking(state.serviceId ? "day" : "service"); }
    });

    const track = $("[data-days-track]");
    $("[data-days-prev]").addEventListener("click", () => track.scrollBy({ left: -track.clientWidth * 0.8, behavior: "smooth" }));
    $("[data-days-next]").addEventListener("click", () => track.scrollBy({ left: track.clientWidth * 0.8, behavior: "smooth" }));

    $("[data-confirm]").addEventListener("click", confirmBooking);
    $("[data-new-booking]").addEventListener("click", resetBooking);
  }

  async function confirmBooking() {
    const btn = $("[data-confirm]");
    const errEl = $("[data-booking-error]");
    errEl.textContent = "";
    try {
      await requireLogin("Entre ou crie sua conta para confirmar o horário.");
    } catch { return; }

    btn.disabled = true;
    btn.textContent = "Confirmando…";
    const notes = $('[data-booking] [name="notes"]').value;
    const { data, error } = await sb.rpc("book_appointment", {
      p_barber: state.barberId, p_service: state.serviceId, p_date: state.day, p_time: state.time, p_notes: notes || null,
    });
    btn.textContent = "Confirmar agendamento";
    if (error) {
      errEl.textContent = friendlyError(error);
      btn.disabled = false;
      if (/disponível|ocupado/i.test(error.message)) loadSlots();
      return;
    }
    showDone(data);
  }

  function icsFor(a) {
    const f = (iso) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const b = barber();
    return "data:text/calendar;charset=utf-8," + encodeURIComponent([
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//NOEVO STUDIO//Agendamento//PT", "BEGIN:VEVENT",
      `UID:${a.id}@noevostudio`, `DTSTAMP:${f(new Date().toISOString())}`, `DTSTART:${f(a.starts_at)}`, `DTEND:${f(a.ends_at)}`,
      `SUMMARY:${a.service_name} na NOEVO STUDIO`, `DESCRIPTION:Com ${b ? b.name : "seu barbeiro"}.`,
      `LOCATION:NOEVO STUDIO — ${window.NOEVO.city}`, "END:VEVENT", "END:VCALENDAR",
    ].join("\r\n"));
  }

  function showDone(a) {
    const b = barber();
    const body = $(".ticket__body"), done = $(".ticket__done");
    $("[data-done-summary]").textContent =
      `${a.service_name} com ${b ? b.name : "seu barbeiro"}, ${fmtKey(state.day, { weekday: "long", day: "numeric", month: "long" })} às ${state.time}.`;
    $("[data-ics]").href = icsFor(a);
    body.hidden = true;
    done.hidden = false;
    $("[data-ticket]").classList.add("is-done");
    done.querySelector("a").focus({ preventScroll: true });
    toast("Horário marcado.", "ok");
  }

  function resetBooking() {
    $("[data-booking]").reset();
    Object.assign(state, { serviceId: null, barberId: null, day: null, time: null });
    $(".ticket__body").hidden = false;
    $(".ticket__done").hidden = true;
    $("[data-ticket]").classList.remove("is-done");
    loadSlots();
    scrollToBooking("service");
  }

  function initHeroVideo() {
    const v = $("[data-hero-video]");
    if (!v) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const show = () => v.classList.add("is-playing");
    if (reduce.matches) { v.removeAttribute("autoplay"); v.pause(); show(); return; }
    v.addEventListener("playing", show, { once: true });
    if (!v.paused) show();
    v.play().catch(show); // sem autoplay (economia de dados): fica o quadro parado
    // pausa quando o hero sai da tela, para poupar bateria
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(([e]) => { if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }).observe(v);
    }
  }

  document.addEventListener("DOMContentLoaded", async () => {
    initHeroVideo();
    $$("[data-city]").forEach((el) => (el.textContent = window.NOEVO.city));
    bindBooking();
    try {
      await load();
    } catch (e) {
      const msg = `<li class="menu-board__error">Não foi possível carregar os dados agora. Atualize a página em instantes.</li>`;
      $("[data-services-list]").innerHTML = msg;
      $("[data-team-list]").innerHTML = msg;
      toast("Sem conexão com o servidor.", "error");
      return;
    }
    renderServices();
    renderTeam();
    reveal();
    renderHours();
    renderChoices();
    renderDays();
    updateTicket();
  });
})();
