import { el } from "../../game/dom.js";
import { areasOf } from "./campaign.js";
import { plain } from "./rich.js";
import { QUEST_SKILLS, TYPES } from "./schema.js";

export const questSummary = (d, q) => q.kind === "main" ? [q.importance, q.scope, [...new Set((q.ways ?? []).flatMap(w => w.skills ?? []))].join(", ")] : [plain(q.about)];

/** Does a quest pass the filters? {importance, scope, skill, area}, each empty for all. */
export const passes = (q, f) => (!f.importance || q.importance === f.importance) && (!f.scope || q.scope === f.scope) && (!f.skill || (q.ways ?? []).some(w => w.skills?.includes(f.skill))) && (!f.area || q.area === f.area);

/** The quests of an area, or of all of them. */
export function questPage(d, area) {
  const keep = q => passes(q, d.filters), filter = (key, label, options) => {
    const s = el("select.glass" + (d.filters[key] ? "" : ".empty"), { "aria-label": label, onchange: () => { d.filters = { ...d.filters, [key]: s.value }; d.render(); } }, el("option", { value: "" }, label + ": all"), ...options.map(o => { const [v, text] = [].concat(o); return el("option", { value: v, selected: d.filters[key] === v }, text ?? v); }));
    s.dataset.at = "filter|" + key;
    return s;
  };
  const bar = el(".filters", {}, filter("importance", "Importance", ["Critical", "Major", "Minor"]), filter("scope", "Scope", ["Small", "Medium", "Large"]), filter("skill", "Skill", QUEST_SKILLS), ...(area ? [] : [filter("area", "Area", areasOf(d.state).map(a => [a.id, a.name || "Unnamed"]))]));
  return [bar, ...(area ? TYPES.quest.kinds.map(([kind, , plural]) => d.section(area, "quest", kind, plural, keep)) : d.everywhere("quest", keep))];
}
