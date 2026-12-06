import type { EapRepos } from "../repositories/contracts";

export type StructureUpdateKind = "fase" | "tarefa" | "marco";

/** Código estável do campo alterado (contrato de auditoria estrutural). */
export const STRUCTURE_FIELD_LABELS = {
  name: "Nome",
  title: "Título",
  description: "Descrição",
  responsibleId: "Responsável",
  assigneeId: "Responsável",
  secondaryAssigneeId: "Responsável secundário",
  completionCriteria: "Critério de conclusão",
  priority: "Prioridade",
  weight: "Peso",
  presenterId: "Apresentador",
  reviewerId: "Gestor validador",
} as const;

export type StructureFieldCode = keyof typeof STRUCTURE_FIELD_LABELS;

export type StructureFieldChange = {
  field: StructureFieldCode;
  label: string;
  previous: string;
  next: string;
};

/** Texto curto e legível para o histórico (aspas quando há conteúdo). */
export function auditText(value: string | null | undefined, emptyLabel = "vazia", max = 80) {
  const text = value?.trim() ?? "";
  if (!text) {
    return emptyLabel;
  }
  const shown = text.length > max ? `${text.slice(0, max - 1)}…` : text;
  return `"${shown}"`;
}

export async function auditPersonLabel(
  repos: Pick<EapRepos, "users">,
  userId: string | null,
  emptyLabel = "não informado",
) {
  if (!userId) {
    return emptyLabel;
  }
  const user = await repos.users.findById(userId);
  return user?.name ? auditText(user.name) : "pessoa sem cadastro";
}

/**
 * Título compacto do UPDATE estrutural.
 * Os valores anterior → novo ficam só em `fieldChanges` (expand do histórico).
 */
export function structureUpdateSummary(kind: StructureUpdateKind, name: string, changes: StructureFieldChange[]) {
  const label = kind === "fase" ? "Fase" : kind === "tarefa" ? "Tarefa" : "Marco";
  const verb = kind === "marco" ? "atualizado" : "atualizada";
  const ofKind = kind === "marco" ? "do marco" : `da ${kind}`;

  if (changes.length === 0) {
    return `${label} "${name}" ${verb}.`;
  }
  if (changes.length === 1) {
    return `${changes[0].label} ${ofKind} alterado.`;
  }
  return `${label} "${name}" ${verb} (${changes.length} campos).`;
}

export function pushChange(
  changes: StructureFieldChange[],
  field: StructureFieldCode,
  previous: string,
  next: string,
) {
  if (previous !== next) {
    changes.push({ field, label: STRUCTURE_FIELD_LABELS[field], previous, next });
  }
}

/**
 * Pessoas: a diferença efetiva é o id (dois usuários podem ter o mesmo nome).
 * O histórico guarda os rótulos de apresentação.
 */
export function pushPersonChange(
  changes: StructureFieldChange[],
  field: StructureFieldCode,
  previousId: string | null,
  nextId: string | null,
  previousLabel: string,
  nextLabel: string,
) {
  if (previousId !== nextId) {
    changes.push({ field, label: STRUCTURE_FIELD_LABELS[field], previous: previousLabel, next: nextLabel });
  }
}

/** Payload enxuto da edição estrutural: kind + fieldChanges (fonte da verdade para o DTO). */
export function structureUpdatePayload(changes: StructureFieldChange[]) {
  return {
    kind: "STRUCTURE" as const,
    fieldChanges: changes.map((change) => ({
      field: change.field,
      label: change.label,
      previous: change.previous,
      next: change.next,
    })),
  };
}
