export const PROJECT_PAGE_SIZE = 5;

export const PROJECT_FILTERS = ["All", "In Progress", "Under Review", "On Hold", "Completed"];

export const REQUIREMENT_FILTERS = ["All", "Met", "Missing", "Issue"];

export const PROJECT_TAG_OPTIONS = [
  { value: "priority", label: "Priority" },
  { value: "client-review", label: "Client Review" },
  { value: "cost-optimization", label: "Cost Optimization" },
  { value: "approved", label: "Approved" },
];

export const PROJECT_STAT_CARDS = [
  {
    key: "total",
    label: "Total projects",
    note: "Active Pipelines",
  },
  {
    key: "inProgress",
    label: "In progress",
    note: "Active Builds",
  },
  {
    key: "underReview",
    label: "Needs review",
    note: "Pending Validation",
  },
  {
    key: "completed",
    label: "Completed",
    note: "Delivered / Tested",
  },
];

export function formatCurrencyAmount(amount, currency = "EGP") {
  const numeric = Number(amount) || 0;
  if (numeric >= 1_000_000) {
    const millions = numeric / 1_000_000;
    return `${currency} ${Number.isInteger(millions) ? millions : millions.toFixed(1)}M`;
  }
  if (numeric >= 1_000) {
    return `${currency} ${Math.round(numeric / 1_000)}K`;
  }
  return `${currency} ${Math.round(numeric).toLocaleString()}`;
}

export function formatBomCost(project) {
  const cost = project?.bomDesignCost || project?.estimatedCost;
  if (!cost) return "EGP 0";
  return formatCurrencyAmount(cost.amount, cost.currency || "EGP");
}

export function formatEstimatedCost(project) {
  const cost = project?.estimatedCost || project?.bomDesignCost;
  if (!cost) return "EGP 0";
  const amount = Number(cost.amount) || 0;
  const currency = cost.currency || "EGP";
  if (amount >= 1_000_000) {
    return `${currency} ${(amount / 1_000_000).toFixed(2)}M`;
  }
  return formatCurrencyAmount(amount, currency);
}

export function getProjectStatusClass(status) {
  return String(status || "in-progress")
    .toLowerCase()
    .replace(/\s+/g, "-");
}

export function matchesProjectFilter(project, filter) {
  if (!filter || filter === "All") return true;
  return project.statusGroup === filter || project.status === filter;
}

export function getProjectFilterCounts(projects = []) {
  const counts = { All: projects.length };
  PROJECT_FILTERS.forEach((filter) => {
    if (filter === "All") return;
    counts[filter] = projects.filter((project) => matchesProjectFilter(project, filter)).length;
  });
  return counts;
}

export function getProjectStatistics(projects = []) {
  return {
    total: projects.length,
    inProgress: projects.filter((p) => p.statusGroup === "In Progress").length,
    underReview: projects.filter((p) => p.statusGroup === "Under Review").length,
    onHold: projects.filter((p) => p.statusGroup === "On Hold").length,
    completed: projects.filter((p) => p.statusGroup === "Completed").length,
  };
}

export function getRequirementCounts(requirements = []) {
  return {
    All: requirements.length,
    Met: requirements.filter((r) => r.status === "Met").length,
    Missing: requirements.filter((r) => r.status === "Missing").length,
    Issue: requirements.filter((r) => r.status === "Issue").length,
  };
}

export function getProjectWorkspaceStatistics(project) {
  const reqs = project?.requirements || [];
  const counts = getRequirementCounts(reqs);
  const openIssues = counts.Missing + counts.Issue;
  return {
    ...counts,
    openIssues,
    bomItems: project?.bomItems ?? 0,
    bomAutoMatch: project?.bomAutoMatch ?? 0,
    supplierReviewCount: project?.supplierReviewCount ?? 0,
    manualReviewCount: openIssues,
  };
}

export function getProjectOpenIssues(project) {
  const reqs = project?.requirements || [];
  return reqs
    .filter((r) => r.status === "Missing" || r.status === "Issue")
    .map((r) => ({
      id: r.id,
      requirementId: r.id,
      type: r.status === "Missing" ? "MISSING" : "ISSUE",
      tone: r.status === "Missing" ? "missing" : "issue",
      title: r.requirement,
      detail: `${r.designValue || "Pending"} · PDF p.${r.sourcePage || 1}`,
    }));
}
