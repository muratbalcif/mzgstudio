import type { Data } from "./client";

export const destinations = ["HOME","DAILY_CHALLENGE","WEEKLY_CHALLENGE","FRIEND_REQUESTS",
  "SEASON_OVERVIEW","SEASON_REWARDS","RANKED_DASHBOARD","ACHIEVEMENTS","REWARDS","NOTIFICATION_CENTER"];
export const transitions: Record<string, string[]> = {
  DRAFT:["SCHEDULED","CANCELLED"], SCHEDULED:["ACTIVE","PAUSED","CANCELLED"],
  ACTIVE:["PAUSED","CANCELLED"], PAUSED:["ACTIVE","CANCELLED"], COMPLETED:["CANCELLED"],
};

export function campaignPayload(form: FormData) {
  const get = (key: string) => String(form.get(key) ?? "").trim();
  const titles = ["name","title_en","title_tr"];
  const bodies = ["body_en","body_tr"];
  const content = Object.fromEntries([...titles,...bodies].map(key => {
    const value = get(key);
    if (!value || value.length > (titles.includes(key) ? 80 : 240)) throw new Error("invalidCampaignText");
    if (key !== "name" && (/\{[^{}]+\}|(?:https?:\/\/|www\.|[a-z][a-z0-9+.-]*:\/\/)/i.test(value))) throw new Error("invalidCampaignText");
    return [key,value];
  }));
  const destination = get("destination");
  if (!destinations.includes(destination)) throw new Error("invalidDestination");
  const audience: Data = {};
  for (const [key, options] of [["platforms",["android","ios"]],["locales",["en","tr"]]] as const) {
    const selected = options.filter(option => form.has(`${key}_${option}`));
    if (selected.length) audience[key] = selected;
  }
  for (const key of ["inactive_days_min","active_within_days"]) {
    const value = get(key);
    if (!value) continue;
    if (!/^\d{1,3}$/.test(value) || Number(value) > 365) throw new Error("INVALID_AUDIENCE");
    audience[key] = Number(value);
  }
  if (typeof audience.inactive_days_min === "number" && typeof audience.active_within_days === "number" &&
    audience.inactive_days_min >= audience.active_within_days) throw new Error("INVALID_AUDIENCE");
  const version = get("min_app_version");
  if (version) {
    if (!/^\d+(\.\d+){0,3}$/.test(version)) throw new Error("INVALID_AUDIENCE");
    audience.min_app_version = version;
  }
  const utc = get("scheduled_at");
  if (utc && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(utc) ||
      !Number.isFinite(Date.parse(utc + "Z")) || new Date(utc + "Z").toISOString().slice(0,16) !== utc)) throw new Error("invalidSchedule");
  return {...content,destination,audience,...(utc && {scheduled_at:utc + ":00Z"})};
}

/** These definitions describe the existing OS-40 worker, independent of environment enablement. */
export const automations = [
  {id:"dailyReward", kinds:["DAILY_REWARD_AVAILABLE"]},
  {id:"dailyChallenge", kinds:["DAILY_CHALLENGE_AVAILABLE","DAILY_CHALLENGE_INCOMPLETE"]},
  {id:"weeklyChallenge", kinds:["WEEKLY_CHALLENGE_AVAILABLE","WEEKLY_CHALLENGE_EXPIRING"]},
  {id:"friendRequest", kinds:["FRIEND_REQUEST_RECEIVED","FRIEND_REQUEST_ACCEPTED"]},
  {id:"duelReminder", kinds:["DUEL_INVITE_RECEIVED","DUEL_EXPIRING"]},
  {id:"seasonStart", kinds:["SEASON_STARTED","SEASON_ENDING"]},
  {id:"seasonReward", kinds:["SEASON_REWARD_AVAILABLE"]},
  {id:"inactiveReminder", kinds:["RETENTION_DAY_2","RETENTION_DAY_5","RETENTION_DAY_10","RETENTION_DAY_30"]},
];
