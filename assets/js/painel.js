/* NOEVO STUDIO — painel da equipe */
(function () {
  const { sb, $, $$, esc, enter, stagger, money, duration, dayKey, addDays, fmtKey, fmtTime, fmtDate, formatPhone, waLink, toast, friendlyError, getProfile, onAuth, signOut } = window.App;

  const STATUS = { confirmed: "Confirmado", completed: "Concluído", no_show: "Faltou", cancelled: "Cancelado" };
  const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  const st = { profile: null, isAdmin: false, myBarber: null, barbers: [], day: dayKey(), timer: null };

  const dayStart = (key) => `${key}T00:00:00-03:00`;
  const dayEnd = (key) => `${addDays(key, 1)}T00:00:00-03:00`;
  const barberName = (id) => (st.barbers.find((b) => b.id === id) || {}).name || "—";
  const reais = (cents) => (cents / 100).toFixed(2).replace(".", ",");
  const toCents = (v) => Math.round(parseFloat(String(v).replace(/\./g, "").replace(",", ".")) * 100);

  /* ---------- acesso ---------- */
  async function boot(profile) {
    st.profile = profile;
    const staff = profile && (profile.role === "barber" || profile.role === "admin");
    $("[data-gate]").hidden = !!staff;
    $("[data-app]").hidden = !staff;
    enter(staff ? $("[data-app]") : $("[data-gate]"));
    $("[data-user]").hidden = !profile;
    if (profile) $("[data-user-name]").textContent = profile.full_name || profile.email || "";
    if (!profile) { $("[data-gate-text]").textContent = "Entre com o e-mail ou celular da sua conta."; return; }
    if (!staff) {
      $("[data-gate-text]").textContent = "Sua conta não tem acesso ao painel. Peça a um administrador da barbearia para liberar.";
      $("[data-gate] [data-open-auth]").hidden = true;
      return;
    }
    st.isAdmin = profile.role === "admin";
    $$("[data-admin]").forEach((el) => (el.hidden = !st.isAdmin));
    const { data: mine } = await sb.rpc("my_barber_id");
    st.myBarber = mine;
    await loadBarbers();
    loadAgenda();
    clearInterval(st.timer);
    st.timer = setInterval(() => { if (!document.hidden && !$('[data-panel="agenda"]').hidden) loadAgenda(true); }, 60000);
  }

  async function loadBarbers() {
    const { data } = await sb.from("barbers").select("*").order("sort_order");
    st.barbers = data || [];
    const opts = st.barbers.map((b) => `<option value="${b.id}">${esc(b.name)}${b.active ? "" : " (inativo)"}</option>`).join("");
    $("[data-barber-filter]").innerHTML = `<option value="">Todos</option>${opts}`;
    $('[data-block-form] [name="barber_id"]').innerHTML = opts;
    $('[data-access-form] [name="barber_id"]').innerHTML = `<option value="">Nenhuma</option>${opts}`;
  }

  /* ---------- abas ---------- */
  function showTab(name) {
    $$(".tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.tab === name)));
    $$(".tabpanel").forEach((p) => (p.hidden = p.dataset.panel !== name));
    enter($(`[data-panel="${name}"]`));
    ({ agenda: loadAgenda, bloqueios: loadBlocks, servicos: loadServices, equipe: loadTeam, horarios: loadHours }[name])();
  }

  /* ---------- agenda ---------- */
  async function loadAgenda(silent) {
    const box = $("[data-agenda]");
    $("[data-day-label]").textContent = fmtKey(st.day, { weekday: "long", day: "numeric", month: "long" });
    $("[data-day-input]").value = st.day;
    if (!silent) box.innerHTML = `<p class="muted">Carregando…</p>`;

    let q = sb.from("appointments").select("*").gte("starts_at", dayStart(st.day)).lt("starts_at", dayEnd(st.day)).order("starts_at");
    let qb = sb.from("schedule_blocks").select("*").lt("starts_at", dayEnd(st.day)).gt("ends_at", dayStart(st.day)).order("starts_at");
    const filter = st.isAdmin ? $("[data-barber-filter]").value : st.myBarber;
    if (filter) { q = q.eq("barber_id", filter); qb = qb.eq("barber_id", filter); }
    const [{ data, error }, blocks] = await Promise.all([q, qb]);
    if (error) { box.innerHTML = `<p class="form__error">${esc(friendlyError(error))}</p>`; return; }

    const active = data.filter((a) => a.status !== "cancelled");
    $('[data-stat="count"]').textContent = active.filter((a) => a.status !== "no_show").length;
    $('[data-stat="expected"]').textContent = money(active.filter((a) => a.status !== "no_show").reduce((s, a) => s + a.price_cents, 0));
    $('[data-stat="done"]').textContent = money(data.filter((a) => a.status === "completed").reduce((s, a) => s + a.price_cents, 0));
    $('[data-stat="noshow"]').textContent = data.filter((a) => a.status === "no_show").length;

    const items = [
      ...data.map((a) => ({ t: a.starts_at, html: apptCard(a) })),
      ...(blocks.data || []).map((b) => ({ t: b.starts_at, html: blockCard(b) })),
    ].sort((x, y) => new Date(x.t) - new Date(y.t));

    box.innerHTML = items.length ? items.map((i) => i.html).join("") :
      `<div class="empty">Nenhum agendamento ${st.day === dayKey() ? "hoje" : "neste dia"}.</div>`;
    if (!silent) {
      stagger(box);
      if (st.dir) { enter($(".daypick__label"), st.dir > 0 ? "is-entering-right" : "is-entering-left"); st.dir = 0; }
    }
  }

  function apptCard(a) {
    const wa = waLink(a.client_phone, `Olá, ${a.client_name.split(" ")[0]}! Aqui é da NOEVO STUDIO sobre seu horário de ${fmtDate(a.starts_at, { day: "2-digit", month: "2-digit" })} às ${fmtTime(a.starts_at)}.`);
    const open = a.status === "confirmed";
    return `
      <article class="slotcard slotcard--${a.status}">
        <div class="slotcard__time"><strong>${fmtTime(a.starts_at)}</strong><span>até ${fmtTime(a.ends_at)}</span></div>
        <div class="slotcard__main">
          <div class="slotcard__line"><strong class="slotcard__client">${esc(a.client_name)}</strong><span class="badge badge--${a.status}">${STATUS[a.status]}</span></div>
          <div class="slotcard__meta">${esc(a.service_name)} · ${money(a.price_cents)}${st.isAdmin ? ` · ${esc(barberName(a.barber_id))}` : ""}</div>
          ${a.client_phone ? `<div class="slotcard__meta">${wa ? `<a href="${wa}" target="_blank" rel="noopener">${esc(formatPhone(a.client_phone))}</a>` : esc(a.client_phone)}</div>` : ""}
          ${a.notes ? `<p class="slotcard__notes">“${esc(a.notes)}”</p>` : ""}
        </div>
        <div class="slotcard__actions">
          ${open ? `
            <button class="btn btn--ink btn--sm" data-status="completed" data-id="${a.id}">Concluir</button>
            <button class="btn btn--outline btn--sm" data-status="no_show" data-id="${a.id}">Faltou</button>
            <button class="btn btn--danger btn--sm" data-status="cancelled" data-id="${a.id}">Cancelar</button>` :
            `<button class="link" data-status="confirmed" data-id="${a.id}">Reabrir</button>`}
        </div>
      </article>`;
  }

  function blockCard(b) {
    return `
      <article class="slotcard slotcard--block">
        <div class="slotcard__time"><strong>${fmtTime(b.starts_at)}</strong><span>até ${fmtTime(b.ends_at)}</span></div>
        <div class="slotcard__main">
          <div class="slotcard__line"><strong>Bloqueado</strong></div>
          <div class="slotcard__meta">${esc(b.reason || "Sem motivo informado")}${st.isAdmin ? ` · ${esc(barberName(b.barber_id))}` : ""}</div>
        </div>
        <div class="slotcard__actions"><button class="link" data-unblock="${b.id}">Liberar</button></div>
      </article>`;
  }

  async function setStatus(id, status) {
    if (status === "cancelled" && !confirm("Cancelar este agendamento? O horário volta a ficar livre no site.")) return;
    const { error } = await sb.rpc("set_appointment_status", { p_id: id, p_status: status });
    if (error) return toast(friendlyError(error), "error");
    toast({ completed: "Marcado como concluído.", no_show: "Falta registrada.", cancelled: "Agendamento cancelado.", confirmed: "Agendamento reaberto." }[status], "ok");
    loadAgenda(true);
  }

  /* ---------- bloqueios ---------- */
  async function loadBlocks() {
    const box = $("[data-blocks]");
    const form = $("[data-block-form]");
    if (!form.day.value) form.day.value = st.day;
    let q = sb.from("schedule_blocks").select("*").gt("ends_at", new Date().toISOString()).order("starts_at").limit(50);
    if (!st.isAdmin && !st.myBarber) {
      box.innerHTML = `<div class="empty">Sua conta ainda não está ligada a uma agenda de barbeiro. Peça a um administrador para ligar em Equipe.</div>`;
      return;
    }
    if (!st.isAdmin) q = q.eq("barber_id", st.myBarber);
    const { data, error } = await q;
    if (error) { box.innerHTML = `<p class="form__error">${esc(friendlyError(error))}</p>`; return; }
    box.innerHTML = data.length ? data.map((b) => `
      <div class="list__item">
        <div><strong>${esc(fmtDate(b.starts_at, { weekday: "short", day: "2-digit", month: "short" }))}, ${fmtTime(b.starts_at)}–${fmtTime(b.ends_at)}</strong>
        <span class="muted">${st.isAdmin ? esc(barberName(b.barber_id)) + " · " : ""}${esc(b.reason || "Sem motivo")}</span></div>
        <button class="link" data-unblock="${b.id}">Liberar</button>
      </div>`).join("") : `<div class="empty">Nenhum bloqueio futuro.</div>`;
    stagger(box);
  }

  async function addBlock(e) {
    e.preventDefault();
    const f = e.target, err = $(".form__error", f);
    err.textContent = "";
    const barber = st.isAdmin ? f.barber_id.value : st.myBarber;
    if (!barber) { err.textContent = "Sua conta não está ligada a uma agenda de barbeiro. Peça ao administrador."; return; }
    if (!f.day.value || !f.from.value || !f.to.value || f.to.value <= f.from.value) { err.textContent = "Confira o dia e o período."; return; }
    const { error } = await sb.from("schedule_blocks").insert({
      barber_id: barber, starts_at: `${f.day.value}T${f.from.value}:00-03:00`, ends_at: `${f.day.value}T${f.to.value}:00-03:00`,
      reason: f.reason.value.trim() || null, created_by: st.profile.id,
    });
    if (error) { err.textContent = friendlyError(error); return; }
    f.reason.value = "";
    toast("Horário bloqueado.", "ok");
    loadBlocks();
  }

  async function removeBlock(id) {
    if (!confirm("Liberar este período na agenda?")) return;
    const { error } = await sb.from("schedule_blocks").delete().eq("id", id);
    if (error) return toast(friendlyError(error), "error");
    toast("Período liberado.", "ok");
    $('[data-panel="agenda"]').hidden ? loadBlocks() : loadAgenda(true);
  }

  /* ---------- serviços ---------- */
  async function loadServices() {
    const { data, error } = await sb.from("services").select("*").order("sort_order");
    if (error) return toast(friendlyError(error), "error");
    $("[data-services-table] tbody").innerHTML = data.map(serviceRow).join("");
    stagger($("[data-services-table] tbody"));
  }
  function serviceRow(s = {}) {
    return `
      <tr data-row="${s.id || ""}">
        <td><input name="name" value="${esc(s.name || "")}" maxlength="60" aria-label="Nome"></td>
        <td><input name="description" value="${esc(s.description || "")}" maxlength="140" aria-label="Descrição"></td>
        <td><input name="duration_min" type="number" min="10" max="240" step="5" value="${s.duration_min || 30}" aria-label="Duração"></td>
        <td><input name="price" inputmode="decimal" value="${s.price_cents != null ? reais(s.price_cents) : ""}" aria-label="Preço"></td>
        <td><input name="sort_order" type="number" value="${s.sort_order ?? 0}" aria-label="Ordem" class="w-xs"></td>
        <td><input name="active" type="checkbox" ${s.active !== false ? "checked" : ""} aria-label="Ativo"></td>
        <td class="table__actions"><button class="btn btn--ink btn--sm" data-save-service>Salvar</button>${s.id ? `<button class="link" data-del-service>Excluir</button>` : ""}</td>
      </tr>`;
  }
  async function saveService(tr) {
    const v = (n) => tr.querySelector(`[name="${n}"]`);
    const row = { name: v("name").value.trim(), description: v("description").value.trim() || null,
      duration_min: +v("duration_min").value, price_cents: toCents(v("price").value), sort_order: +v("sort_order").value || 0, active: v("active").checked };
    if (row.name.length < 2 || !(row.duration_min >= 10) || !(row.price_cents >= 0)) return toast("Confira nome, duração e preço.", "error");
    const id = tr.dataset.row;
    const { error } = id ? await sb.from("services").update(row).eq("id", id) : await sb.from("services").insert(row);
    if (error) return toast(friendlyError(error), "error");
    toast("Serviço salvo.", "ok");
    loadServices();
  }
  async function deleteService(tr) {
    if (!confirm("Excluir este serviço? Se ele já teve agendamentos, desative em vez de excluir.")) return;
    const { error } = await sb.from("services").delete().eq("id", tr.dataset.row);
    if (error) return toast(/foreign key|violates/i.test(error.message) ? "Esse serviço tem agendamentos. Desmarque “Ativo” para tirá-lo do site." : friendlyError(error), "error");
    toast("Serviço excluído.", "ok");
    loadServices();
  }

  /* ---------- equipe ---------- */
  async function loadTeam() {
    await loadBarbers();
    $("[data-barbers-table] tbody").innerHTML = st.barbers.map(barberRow).join("");
    stagger($("[data-barbers-table] tbody"));
    const { data, error } = await sb.rpc("list_staff");
    const box = $("[data-staff]");
    if (error) { box.innerHTML = `<p class="form__error">${esc(friendlyError(error))}</p>`; return; }
    box.innerHTML = data.map((p) => `
      <div class="list__item">
        <div><strong>${esc(p.full_name || p.email)}</strong>
        <span class="muted">${p.role === "admin" ? "Administrador" : "Barbeiro"}${p.barber_id ? " · agenda de " + esc(barberName(p.barber_id)) : ""} · ${esc(p.email || "")}${p.phone ? " · " + esc(formatPhone(p.phone)) : ""}</span></div>
      </div>`).join("");
  }
  function barberRow(b = {}) {
    return `
      <tr data-row="${b.id || ""}">
        <td><input name="name" value="${esc(b.name || "")}" maxlength="60" aria-label="Nome"></td>
        <td><input name="specialty" value="${esc(b.specialty || "")}" maxlength="60" aria-label="Especialidade"></td>
        <td><input name="bio" value="${esc(b.bio || "")}" maxlength="160" aria-label="Descrição"></td>
        <td><input name="photo_url" value="${esc(b.photo_url || "")}" placeholder="assets/img/nome.png" aria-label="Foto"></td>
        <td><input name="sort_order" type="number" value="${b.sort_order ?? 0}" aria-label="Ordem" class="w-xs"></td>
        <td><input name="active" type="checkbox" ${b.active !== false ? "checked" : ""} aria-label="Ativo"></td>
        <td class="table__actions"><button class="btn btn--ink btn--sm" data-save-barber>Salvar</button></td>
      </tr>`;
  }
  async function saveBarber(tr) {
    const v = (n) => tr.querySelector(`[name="${n}"]`);
    const row = { name: v("name").value.trim(), specialty: v("specialty").value.trim() || null, bio: v("bio").value.trim() || null,
      photo_url: v("photo_url").value.trim() || null, sort_order: +v("sort_order").value || 0, active: v("active").checked };
    if (row.name.length < 2) return toast("Digite o nome do barbeiro.", "error");
    const id = tr.dataset.row;
    const { error } = id ? await sb.from("barbers").update(row).eq("id", id) : await sb.from("barbers").insert(row);
    if (error) return toast(friendlyError(error), "error");
    toast("Barbeiro salvo.", "ok");
    loadTeam();
  }
  async function saveAccess(e) {
    e.preventDefault();
    const f = e.target, err = $(".form__error", f);
    err.textContent = "";
    if (!f.login.value.trim()) { err.textContent = "Informe o e-mail ou celular da conta."; return; }
    const { error } = await sb.rpc("set_staff_role", { p_login: f.login.value.trim(), p_role: f.role.value, p_barber: f.barber_id.value || null });
    if (error) { err.textContent = friendlyError(error); return; }
    f.reset();
    toast("Acesso atualizado.", "ok");
    loadTeam();
  }

  /* ---------- horário de funcionamento ---------- */
  async function loadHours() {
    const { data, error } = await sb.from("business_hours").select("*").order("weekday");
    if (error) return toast(friendlyError(error), "error");
    const t = (x) => (x ? x.slice(0, 5) : "");
    const order = [1, 2, 3, 4, 5, 6, 0];
    $("[data-hours-body]").innerHTML = order.map((wd) => data.find((h) => h.weekday === wd)).filter(Boolean).map((h) => `
      <tr data-wd="${h.weekday}">
        <th scope="row">${WEEKDAYS[h.weekday]}</th>
        <td><input type="checkbox" name="open" ${h.opens ? "checked" : ""} aria-label="Aberto"></td>
        <td><input type="time" name="opens" value="${t(h.opens) || "09:00"}" step="1800"></td>
        <td><input type="time" name="closes" value="${t(h.closes) || "19:00"}" step="1800"></td>
        <td><input type="time" name="break_start" value="${t(h.break_start)}" step="1800"></td>
        <td><input type="time" name="break_end" value="${t(h.break_end)}" step="1800"></td>
      </tr>`).join("");
  }
  async function saveHours(e) {
    e.preventDefault();
    const err = $(".form__error", e.target);
    err.textContent = "";
    const rows = $$("[data-hours-body] tr").map((tr) => {
      const v = (n) => tr.querySelector(`[name="${n}"]`).value || null;
      const open = tr.querySelector('[name="open"]').checked;
      return { weekday: +tr.dataset.wd, opens: open ? v("opens") : null, closes: open ? v("closes") : null,
        break_start: open && v("break_start") && v("break_end") ? v("break_start") : null,
        break_end: open && v("break_start") && v("break_end") ? v("break_end") : null };
    });
    const bad = rows.find((r) => r.opens && (!r.closes || r.closes <= r.opens || (r.break_start && (r.break_end <= r.break_start || r.break_start < r.opens || r.break_end > r.closes))));
    if (bad) { err.textContent = `Confira os horários de ${WEEKDAYS[bad.weekday].toLowerCase()}.`; return; }
    for (const r of rows) {
      const { error } = await sb.from("business_hours").update(r).eq("weekday", r.weekday);
      if (error) { err.textContent = friendlyError(error); return; }
    }
    toast("Horário da barbearia salvo.", "ok");
  }

  /* ---------- eventos ---------- */
  document.addEventListener("click", (e) => {
    const t = e.target;
    const tab = t.closest(".tab"); if (tab) return showTab(tab.dataset.tab);
    const s = t.closest("[data-status]"); if (s) return setStatus(s.dataset.id, s.dataset.status);
    const ub = t.closest("[data-unblock]"); if (ub) return removeBlock(ub.dataset.unblock);
    if (t.closest("[data-save-service]")) return saveService(t.closest("tr"));
    if (t.closest("[data-del-service]")) return deleteService(t.closest("tr"));
    if (t.closest("[data-save-barber]")) return saveBarber(t.closest("tr"));
    if (t.closest("[data-add-service]")) return $("[data-services-table] tbody").insertAdjacentHTML("beforeend", serviceRow()), $("[data-services-table] tbody tr:last-child input").focus();
    if (t.closest("[data-add-barber]")) return $("[data-barbers-table] tbody").insertAdjacentHTML("beforeend", barberRow()), $("[data-barbers-table] tbody tr:last-child input").focus();
  });

  document.addEventListener("DOMContentLoaded", async () => {
    $("[data-day-prev]").addEventListener("click", () => { st.day = addDays(st.day, -1); st.dir = -1; loadAgenda(); });
    $("[data-day-next]").addEventListener("click", () => { st.day = addDays(st.day, 1); st.dir = 1; loadAgenda(); });
    $("[data-day-today]").addEventListener("click", () => { st.day = dayKey(); loadAgenda(); });
    $("[data-day-input]").addEventListener("change", (e) => { if (e.target.value) { st.day = e.target.value; loadAgenda(); } });
    $("[data-barber-filter]").addEventListener("change", () => loadAgenda());
    $("[data-refresh]").addEventListener("click", () => loadAgenda());
    $("[data-block-form]").addEventListener("submit", addBlock);
    $("[data-access-form]").addEventListener("submit", saveAccess);
    $("[data-hours-form]").addEventListener("submit", saveHours);
    $("[data-signout]").addEventListener("click", async () => { await signOut(); location.reload(); });

    boot(await getProfile());
    onAuth(boot);
  });
})();
