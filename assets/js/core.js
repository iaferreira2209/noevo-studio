/* NOEVO STUDIO — núcleo compartilhado: Supabase, autenticação, utilitários e UI comum */
(function () {
  const C = window.NOEVO;
  const sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });

  /* ---------- utilitários ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const money = (cents) =>
    (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: cents % 100 ? 2 : 0 });

  const duration = (min) => {
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60), m = min % 60;
    return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
  };

  const digits = (v) => String(v || "").replace(/\D/g, "");
  function normalizePhone(v) {
    const d = digits(v);
    if (d.length === 10 || d.length === 11) return "+55" + d;
    if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return "+" + d;
    return null;
  }
  function formatPhone(v) {
    let d = digits(v);
    if (d.startsWith("55") && d.length > 11) d = d.slice(2);
    d = d.slice(0, 11);
    if (d.length <= 2) return d ? `(${d}` : "";
    if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  }
  function maskCode(input) {
    input.addEventListener("input", () => { input.value = digits(input.value).slice(0, 6); });
  }
  function maskPhone(input) {
    input.addEventListener("input", () => { input.value = formatPhone(input.value); });
  }

  // Datas sempre no fuso da barbearia
  const TZ = C.timezone;
  const dayKey = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
  const addDays = (key, n) => {
    const d = new Date(key + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const keyDate = (key) => new Date(key + "T12:00:00Z");
  const weekdayOf = (key) => keyDate(key).getUTCDay();
  const fmtKey = (key, opts) => keyDate(key).toLocaleDateString("pt-BR", { timeZone: "UTC", ...opts });
  const fmtTime = (iso) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
  const fmtDate = (iso, opts = { weekday: "short", day: "2-digit", month: "short" }) =>
    new Date(iso).toLocaleDateString("pt-BR", { timeZone: TZ, ...opts });

  function waLink(phone, text) {
    const d = digits(phone);
    if (!d) return null;
    const full = d.startsWith("55") ? d : "55" + d;
    return `https://wa.me/${full}${text ? "?text=" + encodeURIComponent(text) : ""}`;
  }

  /* ---------- movimento ---------- */
  const motionOK = () => !matchMedia("(prefers-reduced-motion: reduce)").matches;
  let io = null;
  function reveal(root = document) {
    const els = $$(".reveal:not(.is-visible)", root);
    if (!("IntersectionObserver" in window) || !document.documentElement.classList.contains("js-motion")) {
      els.forEach((el) => el.classList.add("is-visible"));
      return;
    }
    if (!io) {
      io = new IntersectionObserver((entries) => {
        entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("is-visible"); io.unobserve(en.target); } });
      }, { rootMargin: "0px 0px -8% 0px", threshold: 0.12 });
    }
    els.forEach((el) => io.observe(el));
    clearTimeout(reveal.t);
    reveal.t = setTimeout(() => {
      $$(".reveal:not(.is-visible)").forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.top < innerHeight && r.bottom > 0) el.classList.add("is-visible");
      });
    }, 1500);
    if (!reveal.bound) {
      reveal.bound = true;
      addEventListener("scroll", () => {
        clearTimeout(reveal.s);
        reveal.s = setTimeout(() => $$(".reveal:not(.is-visible)").forEach((el) => {
          const r = el.getBoundingClientRect();
          if (r.top < innerHeight * 0.95 && r.bottom > 0) el.classList.add("is-visible");
        }), 250);
      }, { passive: true });
    }
  }
  function enter(el, cls = "is-entering") {
    if (!el || !motionOK()) return;
    el.classList.remove("is-entering", "is-entering-left", "is-entering-right", cls);
    void el.offsetWidth;
    el.classList.add(cls);
    el.addEventListener("animationend", () => el.classList.remove(cls), { once: true });
  }
  function stagger(container, max = 14) {
    if (!container) return;
    Array.from(container.children).forEach((c, i) => c.style.setProperty("--i", Math.min(i, max)));
    container.classList.add("stagger");
  }

  /* ---------- avisos ---------- */
  function toast(message, type = "info") {
    let host = $(".toasts");
    if (!host) {
      host = document.createElement("div");
      host.className = "toasts";
      host.setAttribute("role", "status");
      host.setAttribute("aria-live", "polite");
      document.body.appendChild(host);
    }
    const el = document.createElement("div");
    el.className = `toast toast--${type}`;
    el.textContent = message;
    host.appendChild(el);
    setTimeout(() => { el.classList.add("is-leaving"); setTimeout(() => el.remove(), 300); }, 4200);
  }

  function friendlyError(err) {
    const m = (err && (err.message || err.error_description || err.error)) || "";
    if (/Invalid login credentials/i.test(m)) return "E-mail ou senha incorretos.";
    if (/Email not confirmed/i.test(m)) return "Confirme seu e-mail pelo link que enviamos antes de entrar.";
    if (/already registered|already been registered/i.test(m)) return "Já existe uma conta com esse e-mail. Entre ou recupere a senha.";
    if (/rate limit|too many/i.test(m)) return "Muitas tentativas seguidas. Aguarde alguns minutos.";
    if (/Password should be/i.test(m)) return "A senha precisa ter pelo menos 8 caracteres, com letras e números.";
    if (/Failed to fetch|NetworkError/i.test(m)) return "Sem conexão com o servidor. Verifique sua internet.";
    if (/duplicate key.*phone|profiles_phone_unique/i.test(m)) return "Esse celular já está em outra conta.";
    if (/profiles_phone_format/i.test(m)) return "Celular inválido. Use DDD + número.";
    return m || "Algo deu errado. Tente de novo.";
  }

  /* ---------- sessão e perfil ---------- */
  let profileCache = null;
  const listeners = new Set();

  async function getUser() {
    const { data } = await sb.auth.getSession();
    return data.session ? data.session.user : null;
  }

  async function getProfile(force = false) {
    if (profileCache && !force) return profileCache;
    const user = await getUser();
    if (!user) return (profileCache = null);
    const { data } = await sb.from("profiles").select("id, email, phone, full_name, role").eq("id", user.id).maybeSingle();
    profileCache = data || { id: user.id, email: user.email, role: "client" };
    return profileCache;
  }

  sb.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
      profileCache = null;
      getProfile().then((p) => listeners.forEach((fn) => fn(p)));
    }
    if (event === "SIGNED_IN") {
      let back = false;
      try { back = sessionStorage.getItem("noevo:oauth") === "1"; sessionStorage.removeItem("noevo:oauth"); } catch {}
      if (back) setTimeout(() => afterOAuth().catch(() => {}), 0);
    }
    if (event === "PASSWORD_RECOVERY" && !location.pathname.endsWith("redefinir-senha.html")) {
      location.href = "redefinir-senha.html" + location.hash;
    }
  });
  const onAuth = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

  const strongPassword = (p) => p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);

  async function signIn(identifier, password) {
    identifier = identifier.trim();
    if (identifier.includes("@")) {
      const { error } = await sb.auth.signInWithPassword({ email: identifier.toLowerCase(), password });
      if (error) throw authError(error, identifier.toLowerCase());
      return;
    }
    const phone = normalizePhone(identifier);
    if (!phone) throw new Error("Digite um e-mail ou um celular com DDD.");
    const { data: email, error: e1 } = await sb.rpc("phone_login_email", { p_phone: phone, p_password: password });
    if (e1) throw new Error(friendlyError(e1));
    if (email === "locked") throw new Error("Muitas tentativas com esse celular. Aguarde 15 minutos ou entre com o e-mail.");
    if (!email) throw new Error("Celular ou senha incorretos.");
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw authError(error, email);
  }

  function authError(error, email) {
    const ex = new Error(friendlyError(error));
    if (/not confirmed/i.test(error.message || "")) { ex.unconfirmed = true; ex.email = email; }
    return ex;
  }

  async function verifyCode(email, code) {
    const token = digits(code);
    if (token.length < 6) throw new Error("Digite os 6 números do código.");
    let { error } = await sb.auth.verifyOtp({ email, token, type: "email" });
    if (error) ({ error } = await sb.auth.verifyOtp({ email, token, type: "signup" }));
    if (error) {
      if (/expired|invalid/i.test(error.message || "")) throw new Error("Código inválido ou vencido. Confira os números ou peça um novo.");
      throw new Error(friendlyError(error));
    }
  }

  async function resendCode(email) {
    const { error } = await sb.auth.resend({ type: "signup", email });
    if (error) throw new Error(friendlyError(error));
  }

  async function signUp({ name, email, phone, password }) {
    name = name.trim();
    email = email.trim().toLowerCase();
    const p = normalizePhone(phone);
    if (name.length < 2) throw new Error("Digite seu nome.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("E-mail inválido.");
    if (!p) throw new Error("Celular inválido. Use DDD + número.");
    if (!strongPassword(password)) throw new Error("A senha precisa ter pelo menos 8 caracteres, com letras e números.");

    const { data: free, error: e1 } = await sb.rpc("phone_available", { p_phone: p });
    if (e1) throw new Error(friendlyError(e1));
    if (!free) throw new Error("Esse celular já tem conta. Entre com ele ou recupere a senha.");

    const { data, error } = await sb.auth.signUp({
      email, password,
      options: { data: { full_name: name, phone: p }, emailRedirectTo: new URL("conta.html", location.href).href },
    });
    if (error) throw new Error(friendlyError(error));
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new Error("Já existe uma conta com esse e-mail. Entre ou recupere a senha.");
    }
    return { needsConfirmation: !data.session };
  }

  async function requestReset(email) {
    email = email.trim().toLowerCase();
    if (!email.includes("@")) throw new Error("Digite o e-mail da sua conta.");
    const { error } = await sb.auth.resetPasswordForEmail(email, {
      redirectTo: new URL("redefinir-senha.html", location.href).href,
    });
    if (error) throw new Error(friendlyError(error));
  }

  async function signOut() {
    await sb.auth.signOut();
    profileCache = null;
  }

  /* ---------- janela de acesso ---------- */
  const eye = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>`;

  async function signInWithGoogle() {
    try { sessionStorage.setItem("noevo:oauth", "1"); } catch {}
    const { error } = await sb.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: "select_account" } },
    });
    if (error) {
      try { sessionStorage.removeItem("noevo:oauth"); } catch {}
      throw error;
    }
  }

  const needsProfile = (p) => !p || !p.phone || !p.full_name;

  async function afterOAuth() {
    const profile = await getProfile(true);
    if (needsProfile(profile)) {
      openAuth({ mode: "complete" }).catch(() => {});
    } else {
      toast(`Olá, ${profile.full_name.split(" ")[0]}.`, "ok");
    }
  }

  const googleG = `<svg class="gicon" viewBox="0 0 48 48" aria-hidden="true" width="18" height="18"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.5 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>`;
  const googleBlock = `
        <div class="auth__or" aria-hidden="true"><span>ou</span></div>
        <button type="button" class="btn btn--outline btn--block btn--google" data-google>${googleG}<span>Continuar com Google</span></button>
        <p class="form__error" role="alert" data-google-error></p>`;

  function authMarkup() {
    return `
    <dialog class="auth" aria-labelledby="authTitle">
      <form method="dialog" class="auth__close-form"><button class="auth__close" aria-label="Fechar">×</button></form>
      <div class="auth__pane" data-pane="login">
        <h2 id="authTitle" class="auth__title">Entrar</h2>
        <p class="auth__lead" data-reason></p>
        <form class="form" data-form="login" novalidate>
          <label class="field"><span>E-mail ou celular</span>
            <input name="identifier" autocomplete="username" required inputmode="email" placeholder="voce@email.com ou (51) 99999-9999"></label>
          <label class="field"><span>Senha</span>
            <span class="field__pw"><input name="password" type="password" autocomplete="current-password" required>
            <button type="button" class="field__eye" aria-label="Mostrar senha">${eye}</button></span></label>
          <p class="form__error" role="alert"></p>
          <button class="btn btn--ink btn--block" type="submit">Entrar</button>
        </form>${googleBlock}
        <div class="auth__links">
          <button type="button" class="link" data-go="forgot">Esqueci minha senha</button>
          <span>Primeira vez? <button type="button" class="link" data-go="signup">Criar conta</button></span>
        </div>
      </div>

      <div class="auth__pane" data-pane="signup" hidden>
        <h2 class="auth__title">Criar conta</h2>
        <p class="auth__lead">Você entra depois com o e-mail ou com o celular.</p>
        <form class="form" data-form="signup" novalidate>
          <label class="field"><span>Nome</span><input name="name" autocomplete="name" required maxlength="60"></label>
          <label class="field"><span>Celular (WhatsApp)</span><input name="phone" type="tel" autocomplete="tel-national" inputmode="tel" required placeholder="(51) 99999-9999"></label>
          <label class="field"><span>E-mail</span><input name="email" type="email" autocomplete="email" required></label>
          <label class="field"><span>Senha</span>
            <span class="field__pw"><input name="password" type="password" autocomplete="new-password" required minlength="8">
            <button type="button" class="field__eye" aria-label="Mostrar senha">${eye}</button></span>
            <small class="field__hint">Mínimo de 8 caracteres, com letras e números.</small></label>
          <p class="form__error" role="alert"></p>
          <button class="btn btn--ink btn--block" type="submit">Criar conta</button>
        </form>${googleBlock}
        <div class="auth__links"><span>Já tem conta? <button type="button" class="link" data-go="login">Entrar</button></span></div>
      </div>

      <div class="auth__pane" data-pane="complete" hidden>
        <h2 class="auth__title">Quase lá</h2>
        <p class="auth__lead">Confirme seu nome e informe o celular. Usamos só para avisar sobre o seu horário.</p>
        <form class="form" data-form="complete" novalidate>
          <label class="field"><span>Nome</span><input name="name" autocomplete="name" required maxlength="60"></label>
          <label class="field"><span>Celular (WhatsApp)</span><input name="phone" type="tel" autocomplete="tel-national" inputmode="tel" required placeholder="(51) 99999-9999"></label>
          <p class="form__error" role="alert"></p>
          <button class="btn btn--ink btn--block" type="submit">Salvar e continuar</button>
        </form>
      </div>

      <div class="auth__pane" data-pane="verify" hidden>
        <h2 class="auth__title">Digite o código</h2>
        <p class="auth__lead">Para confirmar seu cadastro, enviamos um código de 6 números para <strong data-verify-email></strong>. Ele vale por 1 hora.</p>
        <form class="form" data-form="verify" novalidate>
          <label class="field"><span>Código</span>
            <input name="code" class="field__code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]*" required placeholder="000000"></label>
          <p class="form__error" role="alert"></p>
          <button class="btn btn--ink btn--block" type="submit">Confirmar e entrar</button>
        </form>
        <div class="auth__links">
          <button type="button" class="link" data-resend>Reenviar código</button>
          <button type="button" class="link" data-go="signup">Corrigir e-mail</button>
        </div>
        <p class="auth__hint">Não chegou? Veja também a caixa de spam ou promoções.</p>
      </div>

      <div class="auth__pane" data-pane="forgot" hidden>
        <h2 class="auth__title">Recuperar senha</h2>
        <p class="auth__lead">Enviamos um link para o e-mail da sua conta. Pelo link você cria uma senha nova.</p>
        <form class="form" data-form="forgot" novalidate>
          <label class="field"><span>E-mail</span><input name="email" type="email" autocomplete="email" required></label>
          <p class="form__error" role="alert"></p>
          <button class="btn btn--ink btn--block" type="submit">Enviar link</button>
        </form>
        <div class="auth__links"><button type="button" class="link" data-go="login">Voltar para entrar</button></div>
      </div>

      <div class="auth__pane" data-pane="sent" hidden>
        <h2 class="auth__title" data-sent-title>Verifique seu e-mail</h2>
        <p class="auth__lead" data-sent-text></p>
        <button type="button" class="btn btn--ink btn--block" data-go="login">Voltar para entrar</button>
      </div>
    </dialog>`;
  }

  let dialog = null;
  let pending = null;
  let verify = { email: "", password: "" };
  let resendTimer = null;

  function startResendCooldown(seconds = 60) {
    const btn = $("[data-resend]", dialog);
    clearInterval(resendTimer);
    let left = seconds;
    btn.disabled = true;
    btn.textContent = `Reenviar código (${left}s)`;
    resendTimer = setInterval(() => {
      left -= 1;
      if (left <= 0) { clearInterval(resendTimer); btn.disabled = false; btn.textContent = "Reenviar código"; }
      else btn.textContent = `Reenviar código (${left}s)`;
    }, 1000);
  }

  function goVerify(email, password, { sent = true } = {}) {
    verify = { email, password };
    $("[data-verify-email]", dialog).textContent = email;
    $('[data-form="verify"]', dialog).reset();
    showPane("verify");
    if (sent) startResendCooldown();
  }

  async function finishAuth(message) {
    const profile = await getProfile(true);
    const p = pending; pending = null;
    closeDialog();
    toast(message || `Olá, ${(profile && profile.full_name ? profile.full_name.split(" ")[0] : "bem-vindo")}.`, "ok");
    if (p) p.resolve(profile);
  }

  function closeDialog() {
    if (!dialog || !dialog.open) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return dialog.close();
    dialog.classList.add("is-closing");
    setTimeout(() => { dialog.classList.remove("is-closing"); dialog.close(); }, 180);
  }

  function setBusy(form, busy, label) {
    const btn = form.querySelector('[type="submit"]');
    btn.disabled = busy;
    if (busy) { btn.dataset.label = btn.textContent; btn.textContent = label; }
    else if (btn.dataset.label) btn.textContent = btn.dataset.label;
  }

  function showPane(name) {
    $$(".auth__pane", dialog).forEach((p) => {
      const on = p.dataset.pane === name;
      if (on && p.hidden) { p.classList.remove("is-entering"); void p.offsetWidth; p.classList.add("is-entering"); }
      p.hidden = !on;
    });
    $$(".form__error", dialog).forEach((e) => (e.textContent = ""));
    const first = $(`[data-pane="${name}"] input`, dialog);
    if (first) setTimeout(() => first.focus(), 30);
  }

  function ensureDialog() {
    if (dialog) return dialog;
    document.body.insertAdjacentHTML("beforeend", authMarkup());
    dialog = $("dialog.auth");
    maskPhone($('[data-form="signup"] [name="phone"]', dialog));

    dialog.addEventListener("click", (e) => {
      const go = e.target.closest("[data-go]");
      if (go) showPane(go.dataset.go);
      const eyeBtn = e.target.closest(".field__eye");
      if (eyeBtn) {
        const input = eyeBtn.previousElementSibling;
        input.type = input.type === "password" ? "text" : "password";
        eyeBtn.setAttribute("aria-label", input.type === "password" ? "Mostrar senha" : "Ocultar senha");
      }
      if (e.target === dialog) closeDialog();
      if (e.target.closest(".auth__close")) { e.preventDefault(); closeDialog(); }
    });
    dialog.addEventListener("cancel", (e) => { e.preventDefault(); closeDialog(); });
    maskPhone($('[data-form="complete"] [name="phone"]', dialog));
    $$("[data-google]", dialog).forEach((btn) => btn.addEventListener("click", async () => {
      const err = btn.parentElement.querySelector("[data-google-error]");
      err.textContent = "";
      btn.disabled = true;
      try { await signInWithGoogle(); }
      catch (ex) { err.textContent = friendlyError(ex); btn.disabled = false; }
    }));
    maskCode($('[data-form="verify"] [name="code"]', dialog));
    $("[data-resend]", dialog).addEventListener("click", async () => {
      const err = $('[data-form="verify"] .form__error', dialog);
      err.textContent = "";
      try { await resendCode(verify.email); startResendCooldown(); toast("Código reenviado.", "ok"); }
      catch (ex) { err.textContent = ex.message; }
    });
    dialog.addEventListener("close", () => {
      if (pending) { pending.reject(new Error("cancelled")); pending = null; }
    });

    const handle = (name, fn) => {
      $(`[data-form="${name}"]`, dialog).addEventListener("submit", async (e) => {
        e.preventDefault();
        const form = e.target;
        const err = $(".form__error", form);
        err.textContent = "";
        const values = Object.fromEntries(new FormData(form));
        try { await fn(values, form); }
        catch (ex) { err.textContent = ex.message; }
        finally { setBusy(form, false); }
      });
    };

    handle("login", async (v, form) => {
      if (!v.identifier || !v.password) throw new Error("Preencha e-mail ou celular e a senha.");
      setBusy(form, true, "Entrando…");
      try {
        await signIn(v.identifier, v.password);
      } catch (ex) {
        if (!ex.unconfirmed) throw ex;
        form.reset();
        await resendCode(ex.email).catch(() => {});
        goVerify(ex.email, v.password);
        return;
      }
      form.reset();
      await finishAuth();
    });

    handle("verify", async (v, form) => {
      setBusy(form, true, "Confirmando…");
      await verifyCode(verify.email, v.code);
      const { data } = await sb.auth.getSession();
      if (!data.session && verify.password) {
        const { error } = await sb.auth.signInWithPassword({ email: verify.email, password: verify.password });
        if (error) throw new Error(friendlyError(error));
      }
      verify = { email: "", password: "" };
      clearInterval(resendTimer);
      await finishAuth("E-mail confirmado. Conta pronta.");
    });

    handle("signup", async (v, form) => {
      setBusy(form, true, "Criando conta…");
      const { needsConfirmation } = await signUp(v);
      form.reset();
      if (needsConfirmation) { goVerify(v.email.trim().toLowerCase(), v.password); return; }
      await finishAuth("Conta criada.");
    });

    handle("complete", async (v, form) => {
      const name = (v.name || "").trim();
      const phone = normalizePhone(v.phone);
      if (name.length < 2) throw new Error("Informe seu nome.");
      if (!phone) throw new Error("Celular inválido. Use DDD + número.");
      setBusy(form, true, "Salvando…");
      const user = await getUser();
      if (!user) throw new Error("Sua sessão expirou. Entre de novo.");
      const { error } = await sb.from("profiles").update({ full_name: name, phone }).eq("id", user.id);
      if (error) throw new Error(friendlyError(error));
      await finishAuth();
    });

    handle("forgot", async (v, form) => {
      setBusy(form, true, "Enviando…");
      await requestReset(v.email);
      $("[data-sent-title]", dialog).textContent = "Verifique seu e-mail";
      $("[data-sent-text]", dialog).textContent = `Se existir uma conta com ${v.email.trim()}, o link para criar uma senha nova chega em alguns minutos.`;
      showPane("sent");
    });
    return dialog;
  }

  function openAuth({ mode = "login", reason = "" } = {}) {
    ensureDialog();
    $("[data-reason]", dialog).textContent = reason;
    $("[data-reason]", dialog).hidden = !reason;
    showPane(mode);
    if (mode === "complete") {
      getProfile().then((p) => {
        const f = $('[data-form="complete"]', dialog);
        if (p && p.full_name && !f.name.value) f.name.value = p.full_name;
        if (p && p.phone && !f.phone.value) f.phone.value = formatPhone(p.phone);
      });
    }
    if (!dialog.open) dialog.showModal();
    if (pending) pending.reject(new Error("cancelled"));
    return new Promise((resolve, reject) => { pending = { resolve, reject }; });
  }

  async function requireLogin(reason) {
    const p = await getProfile();
    if (p && !needsProfile(p)) return p;
    if (p) return openAuth({ mode: "complete", reason: "Falta só o seu celular para confirmar o horário." });
    return openAuth({ reason });
  }

  /* ---------- área da conta no menu ---------- */
  function renderAccountSlots(profile) {
    $$("[data-account]").forEach((slot) => {
      if (!profile) {
        slot.innerHTML = `<button type="button" class="nav__link" data-open-auth>Entrar</button>`;
      } else {
        const first = esc((profile.full_name || "Minha conta").split(" ")[0]);
        const staff = profile.role === "barber" || profile.role === "admin";
        slot.innerHTML = `${staff ? `<a class="nav__link" href="painel.html">Painel</a>` : ""}<a class="nav__link" href="conta.html">${first}</a>`;
      }
    });
  }
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-open-auth]")) { e.preventDefault(); openAuth().catch(() => {}); }
  });

  function initNav() {
    const toggle = $(".nav__toggle");
    const menu = $(".nav__menu");
    if (toggle && menu) {
      toggle.addEventListener("click", () => {
        const open = toggle.getAttribute("aria-expanded") === "true";
        toggle.setAttribute("aria-expanded", String(!open));
        menu.classList.toggle("is-open", !open);
        document.body.classList.toggle("menu-open", !open);
      });
      menu.addEventListener("click", (e) => {
        if (e.target.closest("a, button")) {
          toggle.setAttribute("aria-expanded", "false");
          menu.classList.remove("is-open");
          document.body.classList.remove("menu-open");
        }
      });
    }
    $$("[data-instagram]").forEach((a) => { a.href = C.instagram; });
    $$("[data-address]").forEach((el) => (el.textContent = C.address || ""));
    $$("[data-maps]").forEach((a) => { if (C.mapsUrl) a.href = C.mapsUrl; else a.remove(); });
    $$("[data-google-review]").forEach((a) => {
      if (/^https:\/\//.test(C.googleReviewUrl || "")) { a.href = C.googleReviewUrl; a.hidden = false; } else a.hidden = true;
    });
    $$("[data-whatsapp]").forEach((a) => {
      const link = waLink(C.whatsapp, "Olá! Vim pelo site da NOEVO.");
      if (link) a.href = link; else a.remove();
    });
    $$("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));
    getProfile().then(renderAccountSlots);
    onAuth(renderAccountSlots);
    reveal();
  }

  document.addEventListener("DOMContentLoaded", initNav);

  window.App = {
    sb, $, $$, esc, reveal, enter, stagger, motionOK, money, duration, digits, normalizePhone, formatPhone, maskPhone,
    dayKey, addDays, weekdayOf, fmtKey, fmtTime, fmtDate, waLink,
    toast, friendlyError, getUser, getProfile, onAuth, openAuth, requireLogin, signOut, strongPassword,
  };
})();
