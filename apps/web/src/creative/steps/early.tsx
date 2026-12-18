import {
  DEADLINES,
  DEADLINE_LABELS,
  MISSION_BUDGETS,
  OBJECTIVES,
  OBJECTIVE_LABELS,
  RESOURCES,
  RESOURCE_LABELS,
  demoProduct,
  formatUsd,
  missionSummary,
  priceText,
  type BudgetChoice,
  type ChallengeLevel,
  type DemoProduct,
  type Mission,
} from "@jalgha/core";
import { useState } from "react";
import { AssistantNote, Choice, StatusBadge } from "../ui.js";
import type { StepProps } from "./types.js";

type BudgetId = `usd-${number}` | "other" | "unknown";

const budgetId = (budget: BudgetChoice | undefined): BudgetId | null => {
  if (!budget) return null;
  if (budget.kind === "unknown") return "unknown";
  return MISSION_BUDGETS.includes(budget.usd) ? `usd-${budget.usd}` : "other";
};

/** Sélecteur de budget de test, en dollars. Partagé par la Mission et par Budget & Portfolio. */
export function BudgetChoiceField(props: {
  readonly value: BudgetChoice | undefined;
  readonly onChange: (budget: BudgetChoice) => void;
}) {
  const { value, onChange } = props;
  const selected = budgetId(value);
  const [other, setOther] = useState(selected === "other");
  const [amount, setAmount] = useState(
    value?.kind === "amount" && selected === "other" ? String(value.usd) : "",
  );

  return (
    <>
      <Choice<BudgetId>
        label="Budget du test"
        value={other ? "other" : selected}
        options={[
          ...MISSION_BUDGETS.map((usd) => ({ id: `usd-${usd}` as const, label: formatUsd(usd) })),
          { id: "other", label: "Autre montant" },
          { id: "unknown", label: "Je ne sais pas encore" },
        ]}
        onChange={(id) => {
          setOther(id === "other");
          if (id === "unknown") onChange({ kind: "unknown" });
          else if (id !== "other") onChange({ kind: "amount", usd: Number(id.slice(4)) });
        }}
      />
      {other && (
        <div className="cs-inline-field">
          <label htmlFor="cs-budget">Montant en dollars</label>
          <input
            id="cs-budget"
            type="number"
            inputMode="decimal"
            min={1}
            value={amount}
            onChange={(event) => {
              setAmount(event.target.value);
              const usd = Number(event.target.value);
              if (Number.isFinite(usd) && usd > 0) onChange({ kind: "amount", usd });
            }}
          />
        </div>
      )}
    </>
  );
}

/** Mission : quatre choix, et l'assistant reformule tout de suite ce qu'il a compris. */
export function MissionStep({ run, dispatch }: StepProps) {
  const product = demoProduct(run.productId);
  const [draft, setDraft] = useState<Partial<Mission>>(run.mission ?? {});

  function update(patch: Partial<Mission>) {
    const next = { ...draft, ...patch };
    setDraft(next);
    const { objective, budget, deadline, resources } = next;
    if (objective && budget && deadline && resources) {
      dispatch({ type: "set_mission", mission: { objective, budget, deadline, resources } });
    }
  }

  return (
    <>
      <div className="cs-card cs-product-line">
        <ProductThumb product={product} />
        <div>
          <strong>{product.shortName}</strong>
          <p className="cs-muted">
            {product.kind} · {product.format} · {priceText(product)}
          </p>
          <p className="cs-hint">Ton entrée : {run.entry.label}</p>
        </div>
      </div>

      <div className="cs-card cs-stack">
        <Choice
          label="Objectif"
          value={draft.objective ?? null}
          options={OBJECTIVES.map((id) => ({ id, label: OBJECTIVE_LABELS[id] }))}
          onChange={(objective) => update({ objective })}
        />
        <BudgetChoiceField value={draft.budget} onChange={(budget) => update({ budget })} />
        <Choice
          label="Délai"
          value={draft.deadline ?? null}
          options={DEADLINES.map((id) => ({ id, label: DEADLINE_LABELS[id] }))}
          onChange={(deadline) => update({ deadline })}
        />
        <Choice
          label="Ressources"
          value={draft.resources ?? null}
          options={RESOURCES.map((id) => ({ id, label: RESOURCE_LABELS[id] }))}
          onChange={(resources) => update({ resources })}
        />
      </div>

      {run.mission && (
        <AssistantNote title="Ce que j'ai compris">
          <p>{missionSummary(run.mission, product)}</p>
        </AssistantNote>
      )}
    </>
  );
}

function ProductThumb({ product }: { readonly product: DemoProduct }) {
  const [broken, setBroken] = useState(false);
  if (broken) return <span className="cs-thumb cs-thumb-empty" aria-hidden="true" />;
  return (
    <img
      className="cs-thumb"
      src={product.image}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
    />
  );
}

const REMARKS: Readonly<Record<ChallengeLevel, (claims: number) => string>> = {
  soft: (claims) =>
    `Ta page donne envie, et elle promet beaucoup. Je note ${claims} promesses à prouver avant de les reprendre en pub.`,
  direct: (claims) =>
    `Ta page promet beaucoup et, dans ce que j'ai lu, ne prouve rien : ${claims} promesses, aucune preuve à côté. Je n'en reprendrai aucune telle quelle.`,
  very_direct: (claims) =>
    `${claims} promesses, aucune preuve dans ce que j'ai lu. Telle quelle, cette page ne peut pas servir de base à une pub : on repart de ce qui est vérifiable.`,
};

function frenchDate(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

/** Analyse du produit : ce que la page dit, ce qu'elle promet, ce qu'elle ne dit pas. */
export function AnalysisStep({ run }: StepProps) {
  const product = demoProduct(run.productId);
  return (
    <>
      <div className="cs-card cs-product-card">
        <ProductThumb product={product} />
        <div>
          <h2>{product.name}</h2>
          <p className="cs-price">{priceText(product)}</p>
          <p className="cs-muted">
            {product.brand} · {product.availability}
          </p>
          <p className="cs-hint">
            Page lue le {frenchDate(product.observedAt)} ·{" "}
            <a href={product.url} target="_blank" rel="noreferrer">
              voir la page
            </a>
          </p>
        </div>
      </div>

      <AssistantNote tone={run.challenge === "soft" ? "plain" : "challenge"}>
        <p>{REMARKS[run.challenge](product.pageClaims.length)}</p>
      </AssistantNote>

      <section className="cs-card">
        <h3>
          Ce que la page affiche <StatusBadge status="observed" />
        </h3>
        <ul className="cs-list">
          <li>Un {product.kind}</li>
          <li>Format : {product.format}</li>
          <li>Prix : {priceText(product)}</li>
          <li>Disponibilité : {product.availability.toLowerCase()}</li>
        </ul>
      </section>

      <section className="cs-card">
        <h3>
          Ce que la page promet <StatusBadge status="risk" />
        </h3>
        <ul className="cs-list">
          {product.pageClaims.map((claim) => (
            <li key={claim}>{claim}</li>
          ))}
        </ul>
        <p className="cs-hint">
          La page cite aussi {product.citedIngredients.join(", ")}, sans donner la liste complète
          des ingrédients.
        </p>
      </section>

      <section className="cs-card">
        <h3>
          Ce que la page ne dit pas <StatusBadge status="unknown" />
        </h3>
        <ul className="cs-list">
          {product.unknown.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
    </>
  );
}
