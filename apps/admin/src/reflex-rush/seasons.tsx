import { useState } from "react";
import { Button } from "@mzg/ui";
import { schemas, type Field, type Operation } from "@mzg/shared/reflex-rush";
import { record, records, text, type Data } from "./client";
import { DataTable, Display, Fields, MutationForm, ReadOperation, countdown, fieldValues, operation, type Localize } from "./operation";

const leagues = ["bronze", "silver", "gold", "platinum", "diamond", "master", "legend"];

function Draft({ t, season, onSaved }: { t: Localize; season?: Data; onSaved: (data: unknown) => void }) {
  const [custom, setCustom] = useState(record(season?.rules).custom === true);
  const [step, setStep] = useState(0);
  const { code, season_number, title_key, description_key, starts_at, ends_at } = schemas.SeasonDraftDto;
  const identity = { ...(season ? {} : { season_number, code }), title_key, description_key };
  const schedule = { starts_at: {...starts_at, required: !season}, ends_at };
  const steps = ["stepIdentity", "stepSchedule", "stepRules"];
  const advance = (event: { currentTarget: HTMLElement }, to: number) => {
    const current = event.currentTarget.closest("form")?.querySelector<HTMLFieldSetElement>(`[data-step="${step}"]`);
    if (to < step || !current || [...current.elements].every(item => !("reportValidity" in item) ||
      (item as HTMLInputElement).reportValidity())) setStep(to);
  };
  const currentRules = record(season?.rules);
  const currentNames = record(record(season?.theme).names);
  const localizedFields = Object.fromEntries(["en", "tr"].flatMap(language => [
    ["name_" + language, {type: "string", maxLength: 80}], ["description_" + language, {type: "string", maxLength: 400}],
  ]));
  const defaults = Object.fromEntries(["en", "tr"].flatMap(language => {
    const value = record(currentNames[language]);
    return [["name_" + language, value.title], ["description_" + language, value.description]];
  }));
  const parse = (form: FormData) => {
    const read = (key: string) => String(form.get(key) ?? "").trim();
    const names = Object.fromEntries(["en", "tr"].flatMap(language => {
      const title = read("name_" + language);
      const description = read("description_" + language);
      return title || description ? [[language, { ...(title && {title}), ...(description && {description}) }]] : [];
    }));
    const payload: Data = { ...fieldValues(form, identity), ...fieldValues(form, schedule), ...(Object.keys(names).length ? {names} : {}) };
    if (custom) {
      payload.rules = {
        min_verified_matches: Number(read("min_verified_matches")), reset_factor: Number(read("reset_factor")),
        rewards: Object.fromEntries(leagues.map(league => [league, {
          sc: Number(read(league + "_sc")), cosmetics: read(league + "_cosmetics").split(",").map(item => item.trim()).filter(Boolean),
        }])),
      };
    }
    return payload;
  };
  return <MutationForm op={season ? operation("/seasons/{id}", "PATCH") : operation("/seasons", "POST")} t={t}
    params={season ? {id: text(season.id)} : {}} title={t(season ? "editSeason" : "createSeason")}
    override={{}} onSuccess={onSaved} extraFields={{parse, render: <>
      <ol className="toolbar rr-tabs rr-steps">{steps.map((key, index) =>
        <li key={key} aria-current={index === step ? "step" : undefined}>{t(key)}</li>)}</ol>
      <fieldset data-step={0} hidden={step !== 0} className="form-grid">
        <Fields fields={identity} defaults={season} t={t}/><Fields fields={localizedFields} defaults={defaults} t={t}/>
      </fieldset>
      <fieldset data-step={1} hidden={step !== 1} className="form-grid"><Fields fields={schedule} defaults={season} t={t}/></fieldset>
      <fieldset data-step={2} hidden={step !== 2}>
      <label className="check"><input type="checkbox" checked={custom} disabled={currentRules.custom === true}
        onChange={event => setCustom(event.target.checked)}/>{t("customRules")}</label>
      {custom && <>
        <div className="form-grid"><Fields t={t} defaults={currentRules} fields={{
          min_verified_matches: {type: "integer", minimum: 1, maximum: 200, required: true},
          reset_factor: {type: "number", minimum: 0, maximum: 1, required: true},
        }}/></div>
        <div className="rr-rewards">{leagues.map(league => {
          const reward = record(record(currentRules.rewards)[league]);
          return <fieldset key={league}><legend>{t(league)}</legend>
            <label>{t("rewardSc")}<input name={league + "_sc"} type="number" min={0} max={10000} required defaultValue={text(reward.sc)}/></label>
            <label>{t("rewardCosmetics")}<input name={league + "_cosmetics"} defaultValue={Array.isArray(reward.cosmetics) ? reward.cosmetics.join(", ") : ""}/></label>
          </fieldset>;
        })}</div>
      </>}
      </fieldset>
      <div className="toolbar">
        {step > 0 && <Button type="button" onClick={event => advance(event, step - 1)}>{t("previous")}</Button>}
        {step < steps.length - 1 && <Button type="button" onClick={event => advance(event, step + 1)}>{t("next")}</Button>}
      </div>
    </>}}/>;
}

function ActiveStats({ id, t, allowed }: { id: string; t: Localize; allowed: (op: Operation) => boolean }) {
  return <div className="rr-commands">
    <ReadOperation op={operation("/seasons/{id}")} params={{id}} t={t}>{data =>
      <p><strong>{t("participants")}:</strong> {text(record(data).participants)}</p>}</ReadOperation>
    {allowed(operation("/seasons/{id}/reward-preview")) && <ReadOperation op={operation("/seasons/{id}/reward-preview")} params={{id}} t={t}>{data =>
      <><h4>{t("leagueDistribution")}</h4><DataTable items={records(record(data).tiers)} t={t}
        columns={["league", "eligible_players", "ineligible_players", "sc_each", "sc_total"]}/></>}</ReadOperation>}
  </div>;
}

export function Seasons({ t, allowed, exceptional }: {
  t: Localize; allowed: (op: Operation) => boolean; exceptional: boolean;
}) {
  const [selected, setSelected] = useState("");
  const [tab, setTab] = useState("details");
  const choose = (id: string) => { setSelected(id); setTab("details"); };
  if (!allowed(operation("/seasons"))) return <p>{t("noAccess")}</p>;
  const summary = (data: unknown) => {
    const rows = records(record(data).items);
    const current = rows.find(row => row.status === "ACTIVE");
    const next = rows.filter(row => row.status === "SCHEDULED").sort((a, b) => text(a.starts_at).localeCompare(text(b.starts_at)))[0];
    return <>
      <div className="rr-current"><h3>{t("current")}</h3>{current ? <>
        <div className="toolbar"><strong>{text(current.code)}</strong><Display value={current.starts_at} t={t}/>
          <span>→</span><Display value={current.ends_at} t={t}/>
          <span className="status">{t("endsIn")} {countdown(text(current.ends_at))}</span>
          <Button onClick={() => choose(text(current.id))}>{t("open")}</Button></div>
        <ActiveStats id={text(current.id)} t={t} allowed={allowed}/>
      </> : <p>{t("noCurrent")}</p>}
      {next && <p className="toolbar"><strong>{text(next.code)}</strong><span className="status">{t("SCHEDULED")}</span>
        <span>{t("startsIn")} {countdown(text(next.starts_at))}</span></p>}</div>
      <h3>{t("seasonHistory")}</h3>
      <DataTable items={rows} columns={["season_number", "code", "status", "starts_at", "ends_at"]} t={t}
        onOpen={row => choose(text(row.id))}/>
    </>;
  };
  if (!selected) return <>
    {allowed(operation("/seasons", "POST")) && <Draft t={t} onSaved={data => choose(text(record(data).id))}/>}
    <ReadOperation op={operation("/seasons")} t={t}>{summary}</ReadOperation>
  </>;
  const panels = ["reward-preview", "reward-failures", "leaderboard"].filter(key => allowed(operation("/seasons/{id}/" + key)));
  return <>
    <div className="toolbar rr-tabs"><Button onClick={() => choose("")}>{t("back")}</Button></div>
    <ReadOperation key={selected} op={operation("/seasons/{id}")} params={{id: selected}} t={t}>{data => {
      const season = record(record(data).season);
      const code = text(season.code);
      const status = text(season.status);
      const unstarted = ["DRAFT", "SCHEDULED"].includes(status);
      const earlyStart = Date.parse(text(season.starts_at)) > Date.now();
      const earlyEnd = Date.parse(text(season.ends_at)) > Date.now();
      const actions = [
        ["duplicate", true, false],
        ["schedule", unstarted, false],
        ["start", unstarted && (!earlyStart || exceptional), true],
        ["cancel", unstarted, false],
        ["finalize", status === "ACTIVE" && (!earlyEnd || exceptional), earlyEnd],
        ["retry-finalization", status === "FINALIZING", false],
        ["retry-rewards", ["FINALIZING", "COMPLETED", "ARCHIVED"].includes(status), false],
        ["archive", status === "COMPLETED", false],
      ] as const;
      return <>
        <h3>{code} <span className="status">{t(status)}</span></h3>
        <nav className="toolbar rr-tabs" aria-label={t("details")}>
          {["details", ...panels, "ops"].map(key =>
            <Button key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>{t(key)}</Button>)}
        </nav>
        {tab === "details" && <>
          <p className="toolbar"><span>{t("participants")}: {text(record(data).participants)}</span>
            {status === "ACTIVE" && <span className="status">{t("endsIn")} {countdown(text(season.ends_at))}</span>}
            {!unstarted && <span className="rr-note">{t("rulesLocked")}</span>}</p>
          {(record(data).finalization || Object.keys(record(record(data).rewards)).length > 0) && <>
            <h4>{t("finalizationProgress")}</h4><Display value={{finalization: record(data).finalization, rewards: record(data).rewards}} t={t}/></>}
          <Display value={data} t={t}/>
        </>}
        {panels.includes(tab) && <ReadOperation key={tab} op={operation("/seasons/{id}/" + tab)} params={{id: selected}} t={t}/>}
        {tab === "ops" && <div className="rr-commands">
          {unstarted && allowed(operation("/seasons/{id}", "PATCH")) && <Draft season={season} t={t} onSaved={() => setTab("details")}/>}
          {actions.map(([action, visible, typed]) => {
            const op = operation("/seasons/{id}/" + action, "POST");
            if (!visible || !allowed(op)) return null;
            const override: Record<string, Field> | undefined = typed ? { ...schemas.ConfirmDto, confirm: {...schemas.ConfirmDto.confirm, required: true} }
              : op.body === "ConfirmDto" ? {reason: schemas.ConfirmDto.reason} : undefined;
            return <MutationForm key={action} t={t} title={t(action === "cancel" ? "cancelSeason" : action)} op={op}
              params={{id: selected}} expected={typed ? code : undefined} override={override}
              defaults={action === "schedule" ? season : action === "duplicate" ? {starts_at: season.ends_at} : undefined}
              onSuccess={action === "duplicate" ? result => choose(text(record(result).id)) : undefined}/>;
          })}
        </div>}
      </>;
    }}</ReadOperation>
  </>;
}
