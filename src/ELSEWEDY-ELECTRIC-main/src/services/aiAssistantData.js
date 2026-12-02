import { formatBomCost } from "./projectData";

export const assistantSuggestedQuestions = [
  { id: "summarize", label: "Summarize my project requirements.", icon: "document" },
  { id: "discrepancies", label: "Explain unresolved design discrepancies.", icon: "warning" },
  { id: "bom", label: "Find unmatched BOM components.", icon: "cube" },
  { id: "copper", label: "Analyze the impact of copper price changes.", icon: "cost" },
];

export const assistantQuestionHistory = [
  {
    id: "history-copper-trends",
    question: "What are the current copper price trends?",
    time: "2 hours ago",
    projectId: "TR-2026-045",
  },
  {
    id: "history-supplier-quotes",
    question: "Compare supplier quotes for CRGO core.",
    time: "Yesterday",
    projectId: "TR-2026-045",
  },
  {
    id: "history-discrepancies",
    question: "List all active design discrepancies.",
    time: "3 days ago",
    projectId: "TR-2026-042",
  },
  {
    id: "history-unvalidated",
    question: "What requirements remain unvalidated for TR-2026-044?",
    time: "4 days ago",
    projectId: "TR-2026-044",
  },
  {
    id: "history-unmatched-bom",
    question: "Find unmatched BOM components for TR-2026-037.",
    time: "5 days ago",
    projectId: "TR-2026-037",
  },
  {
    id: "history-solar-summary",
    question: "Summarize the requirements for TR-2026-043.",
    time: "1 week ago",
    projectId: "TR-2026-043",
  },
  {
    id: "history-copper-scenario",
    question: "Explain the impact of a 5% copper price increase.",
    time: "1 week ago",
    projectId: "TR-2026-041",
  },
  {
    id: "history-review-queue",
    question: "Which projects are currently under review?",
    time: "2 weeks ago",
    projectId: "TR-2026-039",
  },
];

const requirementDetails = {
  "TR-2026-045": {
    sourceReference: "IEEE-C57.12.00-DRAFT-Rev4.pdf",
    ratedPower: "100 MVA",
    unresolvedDiscrepancies: 0,
    unmatchedBomItems: 1,
  },
  "TR-2026-044": {
    sourceReference: "IEC-60076-DRAFT-Rev2.pdf",
    ratedPower: "25 MVA",
    unresolvedDiscrepancies: 2,
    unmatchedBomItems: 3,
  },
  "TR-2026-043": {
    sourceReference: "IEEE-C57.12.00-Rev4.pdf",
    ratedPower: "5 MVA",
    unresolvedDiscrepancies: 0,
    unmatchedBomItems: 0,
  },
  "TR-2026-042": {
    sourceReference: "IEC-60076-DRAFT-Rev1.pdf",
    ratedPower: "2.3 MVA",
    unresolvedDiscrepancies: 4,
    unmatchedBomItems: 2,
  },
  "TR-2026-041": {
    sourceReference: "IEC-60076-DRAFT-Rev3.pdf",
    ratedPower: "50 MVA",
    unresolvedDiscrepancies: 1,
    unmatchedBomItems: 1,
  },
  "TR-2026-040": {
    sourceReference: "IEC-60076-DRAFT-Rev2.pdf",
    ratedPower: "40 MVA",
    unresolvedDiscrepancies: 2,
    unmatchedBomItems: 2,
  },
  "TR-2026-039": {
    sourceReference: "IEEE-C57.12.00-DRAFT-Rev1.pdf",
    ratedPower: "10 MVA",
    unresolvedDiscrepancies: 3,
    unmatchedBomItems: 4,
  },
  "TR-2026-038": {
    sourceReference: "IEC-60076-Rev5.pdf",
    ratedPower: "8 MVA",
    unresolvedDiscrepancies: 0,
    unmatchedBomItems: 0,
  },
  "TR-2026-037": {
    sourceReference: "IEEE-C57.12.00-DRAFT-Rev3.pdf",
    ratedPower: "20 MVA",
    unresolvedDiscrepancies: 1,
    unmatchedBomItems: 2,
  },
  "TR-2026-036": {
    sourceReference: "IEC-60076-DRAFT-Rev4.pdf",
    ratedPower: "6 MVA",
    unresolvedDiscrepancies: 2,
    unmatchedBomItems: 1,
  },
  "TR-2026-035": {
    sourceReference: "IEC-60076-DRAFT-Rev2.pdf",
    ratedPower: "4 MVA",
    unresolvedDiscrepancies: 0,
    unmatchedBomItems: 0,
  },
  "TR-2026-034": {
    sourceReference: "IEEE-C57.12.00-Rev3.pdf",
    ratedPower: "3 MVA",
    unresolvedDiscrepancies: 0,
    unmatchedBomItems: 1,
  },
};

export function getAssistantProjectContext(project) {
  const details = requirementDetails[project.id];
  const ratedPowerMatch = project.technicalScope.match(/(\d+(?:\.\d+)?)\s*MVA/i);

  return {
    ...project,
    requirements: {
      sourceReference:
        details?.sourceReference || `${project.standard.replace(/\s+/g, "-")}-DRAFT.pdf`,
      ratedPower: details?.ratedPower || `${ratedPowerMatch?.[1] || "—"} MVA`,
      unresolvedDiscrepancies:
        details?.unresolvedDiscrepancies ?? (project.validationPercentage < 90 ? 2 : 0),
      unmatchedBomItems: details?.unmatchedBomItems ?? (project.validationPercentage < 80 ? 3 : 1),
    },
  };
}

export function getMockAssistantResponse(question, project) {
  const normalizedQuestion = question.toLowerCase();
  const context = getAssistantProjectContext(project);
  const { requirements } = context;
  const projectReference = `${project.projectNumber} (${project.name})`;

  if (normalizedQuestion.includes("summar") || normalizedQuestion.includes("requirements")) {
    return `${projectReference} is a ${requirements.ratedPower} ${project.specifications.type.toLowerCase()} for ${project.client}, designed to ${project.standard}. The demo dossier shows ${project.validationPercentage}% validated requirements, ${requirements.unresolvedDiscrepancies} unresolved discrepancy${requirements.unresolvedDiscrepancies === 1 ? "" : "ies"}, and ${requirements.unmatchedBomItems} unmatched BOM item${requirements.unmatchedBomItems === 1 ? "" : "s"}. The estimated BOM design cost is ${formatBomCost(project)}.`;
  }

  if (
    normalizedQuestion.includes("discrepanc") ||
    normalizedQuestion.includes("unresolved") ||
    normalizedQuestion.includes("unvalidated")
  ) {
    if (requirements.unresolvedDiscrepancies === 0) {
      return `No unresolved design discrepancies are recorded for ${projectReference} in the demo dataset. Requirements are ${project.validationPercentage}% validated. Confirm the final dossier and approval trail before engineering release.`;
    }

    return `${projectReference} has ${requirements.unresolvedDiscrepancies} unresolved design discrepanc${requirements.unresolvedDiscrepancies === 1 ? "y" : "ies"} in the demo dataset. Review rated power, voltage ratio, cooling duty, insulation level, and short-circuit requirements first. Requirements are currently ${project.validationPercentage}% validated.`;
  }

  if (
    normalizedQuestion.includes("unmatched") ||
    normalizedQuestion.includes("bom component") ||
    normalizedQuestion.includes("bom")
  ) {
    if (requirements.unmatchedBomItems === 0) {
      return `All BOM components for ${projectReference} are matched in the demo dataset. No unmatched catalog items are currently recorded.`;
    }

    return `${projectReference} has ${requirements.unmatchedBomItems} unmatched BOM item${requirements.unmatchedBomItems === 1 ? "" : "s"} in the demo dataset. Start with catalog cross-references for bushings, tap changers, protection accessories, and cooling components, then confirm supplier part numbers.`;
  }

  if (normalizedQuestion.includes("copper") || normalizedQuestion.includes("price")) {
    const estimatedMovement = project.bomDesignCost.amount * 0.0175;
    const formattedMovement = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: project.bomDesignCost.currency,
      maximumFractionDigits: 0,
    }).format(estimatedMovement);

    return `This demo does not use live copper prices. In a local scenario where copper rises 5% and copper represents 35% of the BOM, ${projectReference} would move by approximately 1.75%, or about ${formattedMovement}. Use current LME and supplier data before making procurement decisions.`;
  }

  if (normalizedQuestion.includes("supplier") || normalizedQuestion.includes("quote")) {
    return `No supplier quotes are connected to this frontend demo. For ${projectReference}, compare normalized delivered cost, lead time, warranty, IEC/IEEE compliance, and catalog traceability for CRGO core and copper windings. The current demo BOM estimate is ${formatBomCost(project)}.`;
  }

  if (normalizedQuestion.includes("under review") || normalizedQuestion.includes("review queue")) {
    return `The selected project is ${projectReference}. Use the My Projects status filters to review the complete local queue. This assistant does not query a backend or external AI service.`;
  }

  return `For ${projectReference}, I can help summarize requirements, explain validation discrepancies, identify unmatched BOM components, or model a copper-price scenario. This is a predefined frontend demo response based on local project data, not a live AI answer.`;
}
