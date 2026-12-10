/* NOEVO STUDIO — Minha conta */
(function () {
  const { sb, $, esc, stagger, enter, money, fmtTime, fmtDate, formatPhone, maskPhone, normalizePhone, toast, friendlyError, getProfile, onAuth, signOut, strongPassword } = window.App;

  const STATUS = { confirmed: "Confirmado", completed: "Concluído", no_show: "Não compareceu", cancelled: "Cancelado" };
  let barbers = {};

  async function render(profile) {
    $("[data-gate]").hidden = !!profile;
    $("[data-account-page]").hidden = !profile;
    enter(profile ? $("[data-account-page]") : $("[data-gate]"));
    if (!profile) return;

    $("[data-hello]").textContent = profile.full_name ? `Olá, ${profile.full_name.split(" ")[0]}` : "Minha conta";
    const form = $("[data-profile-form]");
    form.full_name.value = profile.full_name || "";
    form.phone.value = profile.phone ? formatPhone(profile.phone) : "";
    form.email.value = profile.email || "";
    loadAppointments();
  }

  async function loadAppointments() {
    const up = $("[data-upcoming]"), hist = $("[data-history]");
    up.innerHTML = hist.innerHTML = `<p class="muted">Carregando…</p>`;
    const [{ data, error }, b] = await Promise.all([
      sb.from("appointments").select("*").order("starts_at", { ascending: false }).limit(60),
      sb.from("barbers").select("id, name"),
    ]);
    if (error) { up.innerHTML = `<p class="form__error">${esc(friendlyError(error))}</p>`; hist.innerHTML = ""; return; }
    barbers = Object.fromEntries((b.data || []).map((x) => [x.id, x.name]));

    const now = Date.now();
    const upcoming = data.filter((a) => a.status === "confirmed" && new Date(a.ends_at) > now).reverse();
    const past = data.filter((a) => !upcoming.includes(a));

    up.innerHTML = upcoming.length ? upcoming.map((a) => row(a, true)).join("") :
      `<div class="empty">Nenhum horário marcado.<br><a class="btn btn--ink" href="./#agendar">Agendar horário</a></div>`;
    hist.innerHTML = past.length ? past.map((a) => row(a, false)).join("") : `<p class="muted">Seus atendimentos anteriores aparecem aqui.</p>`;
    stagger(up); stagger(hist);
  }

  function row(a, upcoming) {
    const canCancel = upcoming && new Date(a.starts_at) - Date.now() > 2 * 3600e3;
    return `
      <article class="appt${upcoming ? "" : " appt--past"}">
        <div class="appt__when"><strong>${fmtTime(a.starts_at)}</strong><span>${esc(fmtDate(a.starts_at))}</span></div>
        <div class="appt__what">
          <strong>${esc(a.service_name)} · ${money(a.price_cents)}</strong>
          <span>com ${esc(barbers[a.barber_id] || "barbeiro")}</span>
          ${upcoming ? "" : ` <span class="badge badge--${a.status}">${STATUS[a.status]}</span>`}
        </div>
        <div>${canCancel ? `<button class="btn btn--danger btn--sm" data-cancel="${a.id}">Cancelar</button>` :
          upcoming ? `<span class="muted" style="font-size:.85rem">Para cancelar agora, fale com a barbearia.</span>` : ""}</div>
      </article>`;
  }

  document.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-cancel]");
    if (!btn) return;
    if (!confirm("Cancelar este horário?")) return;
    btn.disabled = true;
    const { error } = await sb.rpc("cancel_appointment", { p_id: btn.dataset.cancel });
    if (error) { toast(friendlyError(error), "error"); btn.disabled = false; return; }
    toast("Horário cancelado.", "ok");
    loadAppointments();
  });

  document.addEventListener("DOMContentLoaded", async () => {
    const pf = $("[data-profile-form]");
    maskPhone(pf.phone);
    pf.addEventListener("submit", async (e) => {
      e.preventDefault();
      const err = $(".form__error", pf); err.textContent = "";
      const name = pf.full_name.value.trim();
      const phone = normalizePhone(pf.phone.value);
      if (name.length < 2) { err.textContent = "Digite seu nome."; return; }
      if (!phone) { err.textContent = "Celular inválido. Use DDD + número."; return; }
      const profile = await getProfile();
      const { error } = await sb.from("profiles").update({ full_name: name, phone }).eq("id", profile.id);
      if (error) { err.textContent = friendlyError(error); return; }
      await getProfile(true);
      toast("Dados salvos.", "ok");
    });

    const pw = $("[data-password-form]");
    pw.addEventListener("submit", async (e) => {
      e.preventDefault();
      const err = $(".form__error", pw); err.textContent = "";
      if (!strongPassword(pw.password.value)) { err.textContent = "A senha precisa ter pelo menos 8 caracteres, com letras e números."; return; }
      if (pw.password.value !== pw.confirm.value) { err.textContent = "As senhas não são iguais."; return; }
      const { error } = await sb.auth.updateUser({ password: pw.password.value });
      if (error) { err.textContent = friendlyError(error); return; }
      pw.reset();
      toast("Senha trocada.", "ok");
    });

    $("[data-signout]").addEventListener("click", async () => { await signOut(); location.href = "./"; });

    render(await getProfile());
    onAuth(render);
  });
})();
