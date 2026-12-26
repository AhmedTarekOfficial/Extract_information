export const assistantSuggestedQuestions = [
  { id: "summarize", label: "Summarize my project requirements.", icon: "document" },
  { id: "discrepancies", label: "Explain unresolved design discrepancies.", icon: "warning" },
  { id: "bom", label: "Find unmatched BOM components.", icon: "cube" },
  { id: "copper", label: "Analyze the impact of copper price changes.", icon: "cost" },
];

export function getAssistantProjectContext(project) {
  if (!project) {
    return {
      sourceReference: "No document uploaded",
      ratedPower: "—",
      unresolvedDiscrepancies: 0,
      unmatchedBomItems: 0,
    };
  }

  const reqs = project.requirements || [];
  const unresolvedDiscrepancies = reqs.filter(
    (r) => r.status === "Missing" || r.status === "Issue",
  ).length;

  return {
    sourceReference: project.documents?.[0]?.name || "No document uploaded",
    ratedPower: project.powerRating || project.technicalScope || "—",
    unresolvedDiscrepancies,
    unmatchedBomItems: project.supplierReviewCount ?? 0,
  };
}
