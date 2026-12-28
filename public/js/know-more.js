// The "Know more" screen: the panel of facts and the buttons round the cut-open plane.
import { knownType } from "./aircraft.js";
import { t } from "./i18n.js";
import { createCutaway } from "./cutaway.js";
import { cabinFor, factsFor, cockpitFacts, CLASS_NAMES, CLASS_COLOURS } from "./cabin-data.js";

const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const num = (n) => n.toLocaleString("en-IN");

export function createKnowMore({ renderer, reduced, mobile, onClose }) {
  const root = $("#know"), body = $("#k-body");
  const cut = createCutaway({ renderer, stage: $("#k-stage"), labels: $("#k-labels"), reduced, mobile });
  let sections = {}, back = null, on = false;

  function mark(v) { root.querySelectorAll("[data-know]").forEach((b) => { const on = b.dataset.know === v; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); }); }
  function go(v) {
    if (!cut.debug.model) return;
    mark(v); cut.setView(v);
    if (v === "cockpit" && sections.cockpit) body.scrollTo({ top: sections.cockpit.offsetTop - body.offsetTop - 8, behavior: reduced ? "auto" : "smooth" });
    else if (v !== "cockpit") body.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  }
  root.querySelectorAll("[data-know]").forEach((b) => b.addEventListener("click", () => go(b.dataset.know)));
  $("#k-close").addEventListener("click", () => close());
  cut.onGo = go;

  function section(name, title) { const s = el("section", "k-sec"); s.append(el("h3", "", t(title))); body.append(s); sections[name] = s; return s; }
  function pair(s, title, { good, bad }) {
    s.append(el("h4", "", t(title)));
    const ul = el("ul", "k-list");
    for (const g of good) ul.append(el("li", "good", t(g)));
    for (const b of bad) ul.append(el("li", "bad", t(b)));
    s.append(ul);
  }
  function fill({ ac, airline, name, spec }) {
    const cabin = cabinFor(ac.t, airline, { freighter: !!ac.freighter, spec }), facts = factsFor(ac.t, airline, spec), ck = cockpitFacts(ac.t);
    body.replaceChildren(); sections = {};
    $("#k-title").textContent = name;
    $("#k-sub").textContent = [airline?.name, ac.r].filter(Boolean).join(" · ");
    if (facts.family === "ceo" && ["IGO", "AIC", "AXB"].includes(airline?.code)) body.append(el("p", "k-heads", t("The airport board often writes just A320 or A321 for the newer neo. If this one is a neo, it has thriftier engines and tall sharklets.")));
    const s = section("seats", cabin.kind === "cargo" ? "Inside" : "Seats");
    if (cabin.kind === "cargo") s.append(el("p", "", t(cabin.source === "special" ? "No rows of seats: the cabin is one big hold." : "No passenger seats. Containers fill the main deck, and more go under the floor.")));
    else {
      const top = el("div", "k-total"); top.append(el("b", "", num(cabin.total)), el("span", "k-tag", t(cabin.source === "airline" ? "Published layout" : cabin.source === "private" ? "Our estimate" : "Typical layout"))); s.append(top);
      const by = {}; for (const c of cabin.seats) (by[c.k] ||= { n: 0, ab: new Set() }, by[c.k].n += c.n, by[c.k].ab.add(c.ab));
      const bar = el("div", "k-bar"); bar.setAttribute("aria-hidden", "true");
      const dl = el("dl", "k-classes");
      for (const k of Object.keys(by)) {
        const i = el("i"); i.style.flexGrow = by[k].n; i.style.background = CLASS_COLOURS[k]; bar.append(i);
        const dt = el("dt", "", cabin.kind === "private" ? t("Large seats") : t(CLASS_NAMES[k])); dt.style.setProperty("--dot", CLASS_COLOURS[k]);
        dl.append(dt, el("dd", "", `${num(by[k].n)}`), el("dd", "k-ab", [...by[k].ab].join(", ")));
      }
      s.append(bar, dl);
      s.append(el("p", "k-note", cabin.source === "airline" ? t(cabin.also || "Airlines change seats now and then, so this very plane may differ.") : cabin.source === "private" ? t("Every private jet is fitted out differently, so this is only an idea.") : t("We haven't found this airline's own seat count, so this is a usual layout for the type.")));
    }
    const e = section("engine", "Engines");
    e.append(el("p", "k-lead", `${facts.engineCount} × ${facts.engines.map((q) => q.name).join(` ${t("or")} `)}`));
    if (facts.engineNote) e.append(el("p", "", t(facts.engineNote)));
    for (const q of facts.engines) {
      const size = q.prop ? t("Propeller {n} m across.", { n: q.prop.toFixed(1) }) : q.fan ? t("Fan about {n} m across.", { n: q.fan.toFixed(1) }) : "";
      const p = el("p"); if (facts.engines.length > 1) p.append(el("b", "", `${q.name}: `)); p.append(`${t(q.note)} ${size}`); e.append(p);
    }
    if (knownType(ac.t)) { const w = section("tips", "Wing tips"); w.append(el("p", "k-lead", t(facts.tip.name)), el("p", "", t(facts.tip.text)), el("p", "", t(facts.tip.cost)));
    if (facts.family === "ceo" && facts.tipKind === "fence") w.append(el("p", "k-note", t("Some later A320s have tall sharklets instead."))); }
    const c = section("cockpit", "Cockpit"); c.append(el("p", "k-lead", t(ck.label)), el("p", "", t(ck.controlText)), el("p", "", t(ck.text)));
    const g = section("good", "Good and less good");
    if (cabin.kind !== "cargo") pair(g, "For passengers", facts.pax);
    pair(g, "For the airline", facts.airline);
    const z = section("size", "Size"), d = el("dl", "k-size");
    const row = (k, v) => v && d.append(el("dt", "", t(k)), el("dd", "", v));
    row("Length", `${spec.L.toFixed(1)} m`); row("Wingspan", `${spec.span.toFixed(1)} m`); row("Cabin width", facts.cabinWidth && `${facts.cabinWidth.toFixed(2)} m`); row("Range", facts.range && t("about {n} km", { n: num(facts.range) }));
    z.append(d, el("p", "k-note", t(knownType(ac.t) ? "The plane is to scale. Seats, bags and engine insides are simplified." : "We don't have this plane's exact shape yet, so this is a stand-in and the sizes are rough.")));
    return { cabin, facts, ck };
  }
  async function open(info) {
    back = document.activeElement; on = true;
    root.hidden = false; document.body.classList.add("knowing"); root.classList.add("loading");
    const { facts, ck } = fill(info); body.scrollTop = 0; mark("open"); $("#k-close").focus({ preventScroll: true });
    const model = await cut.show(info.ac, info.airline, (m) => ({
      cls: (c) => (m.cabin.kind === "private" ? t("Large seats") : `${t(CLASS_NAMES[c.k])} · ${c.n}`),
      cargo: t("Main deck cargo"), cockpit: t("Cockpit"),
      engine: facts.engines.length === 1 ? facts.engines[0].name.replace(/^[a-z]/, (q) => q.toUpperCase()) : t("Engine"), hot: t("Fuel burns here"), tip: t(facts.tip.name),
      hold: t(m.R > 2.3 ? "Bags and cargo, in containers" : "Bags and cargo"), tail: t("Tail keeps it steady"), fuel: t("Fuel sits inside the wing"), gear: t("Wheels"),
      screens: t("Flight screens"), control: t(ck.label), thrust: t("Thrust levers"), overhead: t("Overhead switches"), seats: t("Captain's seat"), autopilot: t("Autopilot controls"),
    }));
    if (model) root.classList.remove("loading");
    return model;
  }
  function close() {
    if (!on) return;
    on = false; root.classList.remove("loading"); cut.close(); root.hidden = true; document.body.classList.remove("knowing"); back?.focus?.({ preventScroll: true }); onClose?.();
  }
  return { get on() { return on; }, open, close, go, tick: cut.tick, resize: cut.measure, get debug() { return cut.debug; } };
}
