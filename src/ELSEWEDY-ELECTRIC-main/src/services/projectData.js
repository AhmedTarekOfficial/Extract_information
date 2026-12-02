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
    label: "TOTAL PROJECTS",
    note: "Active Pipelines",
    trend: "+12%",
    trendDirection: "up",
    icon: "folder",
    tone: "red",
  },
  {
    key: "inProgress",
    label: "IN PROGRESS",
    note: "Active Builds",
    trend: "+8%",
    trendDirection: "up",
    icon: "refresh",
    tone: "amber",
  },
  {
    key: "underReview",
    label: "NEEDS REVIEW",
    note: "Pending Validation",
    trend: "-5%",
    trendDirection: "down",
    icon: "warning",
    tone: "red",
  },
  {
    key: "completed",
    label: "COMPLETED",
    note: "Delivered / Tested",
    trend: "+10%",
    trendDirection: "up",
    icon: "checkCircle",
    tone: "green",
  },
];

// Normalized demo records. Replace these exports with API responses when the backend is ready.
const rawMockProjects = [
  {
    id: "TR-2026-045",
    projectNumber: "TR-2026-045",
    name: "Delta Power Project",
    technicalScope: "Power Transformer – 15 MVA",
    client: "Delta Energy",
    standard: "IEC 60076",
    validationPercentage: 97,
    bomDesignCost: { currency: "EGP", amount: 2400000 },
    status: "In Progress",
    statusGroup: "In Progress",
    tags: ["priority"],
    createdAt: "2026-11-28T06:00:00.000Z",
    createdAgo: "2h ago",
    updatedAt: "2026-11-28T08:30:00.000Z",
    description: "15 MVA power transformer for Delta Energy with ONAF cooling, OLTC voltage regulation, and full customer specification validation.",
    specifications: { type: "Power Transformer", voltage: "66/11 kV", phase: "3 Phase", cooling: "ONAF/ONAF" },
    powerRating: "15 MVA",
    designValidated: true,
    bomItems: 142,
    bomAutoMatch: 96,
    supplierReviewCount: 7,
    manualReviewBase: 4,
    estimatedCost: { currency: "EGP", amount: 2400000 },
    copperImpact: "+3.8% if copper +10%",
  },
  {
    id: "TR-2026-044",
    projectNumber: "TR-2026-044",
    name: "Nile Distribution Upgrade",
    technicalScope: "Distribution Transformer – 25 MVA",
    client: "Nile Electricity",
    standard: "IEC 60076",
    validationPercentage: 85,
    bomDesignCost: { currency: "EGP", amount: 4200000 },
    status: "Under Review",
    statusGroup: "Under Review",
    tags: ["client-review"],
    updatedAt: "2026-11-24T14:15:00.000Z",
    description: "Distribution transformer package awaiting final customer specification validation.",
    specifications: { type: "Distribution Transformer", voltage: "33/11 kV", phase: "3 Phase", cooling: "ONAN" },
  },
  {
    id: "TR-2026-043",
    projectNumber: "TR-2026-043",
    name: "SolarTech Generation Plant",
    technicalScope: "Solar Plant Transformer – 5 MVA",
    client: "SolarTech Global",
    standard: "IEEE C57",
    validationPercentage: 95,
    bomDesignCost: { currency: "EGP", amount: 2100000 },
    status: "On Track",
    statusGroup: "Completed",
    tags: ["approved"],
    updatedAt: "2026-11-23T11:45:00.000Z",
    description: "Solar generation transformer delivered and entering the final test review cycle.",
    specifications: { type: "Power Transformer", voltage: "22/0.4 kV", phase: "3 Phase", cooling: "ONAN" },
  },
  {
    id: "TR-2026-042",
    projectNumber: "TR-2026-042",
    name: "Smart City Commercial Hub",
    technicalScope: "Commercial Building – 2.3 MVA",
    client: "Smart Cities Co.",
    standard: "IEC 60076",
    validationPercentage: 70,
    bomDesignCost: { currency: "EGP", amount: 980000 },
    status: "On Hold",
    statusGroup: "On Hold",
    tags: [],
    updatedAt: "2026-11-22T08:20:00.000Z",
    description: "Commercial building transformer paused pending revised load and acoustic requirements.",
    specifications: { type: "Distribution Transformer", voltage: "11/0.4 kV", phase: "3 Phase", cooling: "AN" },
  },
  {
    id: "TR-2026-041",
    projectNumber: "TR-2026-041",
    name: "Cairo Metro Power Upgrade",
    technicalScope: "Metro Power Substation – 50 MVA",
    client: "Cairo Transit Authority",
    standard: "IEC 60076",
    validationPercentage: 92,
    bomDesignCost: { currency: "EGP", amount: 8900000 },
    status: "In Progress",
    statusGroup: "In Progress",
    tags: ["priority"],
    updatedAt: "2026-11-21T16:10:00.000Z",
    description: "Traction power substation transformer with short-circuit and thermal validation in progress.",
    specifications: { type: "Power Transformer", voltage: "66/22 kV", phase: "3 Phase", cooling: "ONAN/ONAF" },
  },
  {
    id: "TR-2026-040",
    projectNumber: "TR-2026-040",
    name: "Alexandria Industrial Park",
    technicalScope: "Industrial Process – 40 MVA",
    client: "Alexandria Industries",
    standard: "IEC 60076",
    validationPercentage: 88,
    bomDesignCost: { currency: "EGP", amount: 12600000 },
    status: "In Progress",
    statusGroup: "In Progress",
    tags: ["cost-optimization"],
    updatedAt: "2026-11-20T10:05:00.000Z",
    description: "Heavy industrial transformer with harmonic load profile and BOM cost optimization.",
    specifications: { type: "Power Transformer", voltage: "132/33 kV", phase: "3 Phase", cooling: "ONAN/ONAF" },
  },
  {
    id: "TR-2026-039",
    projectNumber: "TR-2026-039",
    name: "Giza Water Treatment Plant",
    technicalScope: "Water Infrastructure – 10 MVA",
    client: "Giza Utilities",
    standard: "IEEE C57",
    validationPercentage: 76,
    bomDesignCost: { currency: "EGP", amount: 3800000 },
    status: "Under Review",
    statusGroup: "Under Review",
    tags: ["client-review"],
    updatedAt: "2026-11-19T13:40:00.000Z",
    description: "Water infrastructure transformer awaiting motor-start and protection coordination review.",
    specifications: { type: "Power Transformer", voltage: "33/11 kV", phase: "3 Phase", cooling: "ONAN" },
  },
  {
    id: "TR-2026-038",
    projectNumber: "TR-2026-038",
    name: "Port Said Logistics Center",
    technicalScope: "Logistics Facility – 8 MVA",
    client: "Port Said Logistics",
    standard: "IEC 60076",
    validationPercentage: 100,
    bomDesignCost: { currency: "EGP", amount: 6400000 },
    status: "Completed",
    statusGroup: "Completed",
    tags: ["approved"],
    updatedAt: "2026-11-18T15:25:00.000Z",
    description: "Logistics facility transformer completed with factory acceptance tests approved.",
    specifications: { type: "Power Transformer", voltage: "22/11 kV", phase: "3 Phase", cooling: "ONAN" },
  },
  {
    id: "TR-2026-037",
    projectNumber: "TR-2026-037",
    name: "New Cairo Data Center",
    technicalScope: "Critical Power – 20 MVA",
    client: "New Cairo Data Systems",
    standard: "IEEE C57",
    validationPercentage: 81,
    bomDesignCost: { currency: "EGP", amount: 5700000 },
    status: "In Progress",
    statusGroup: "In Progress",
    tags: ["priority", "cost-optimization"],
    updatedAt: "2026-11-17T09:50:00.000Z",
    description: "Critical power transformer for a data center with redundancy and loss evaluation.",
    specifications: { type: "Power Transformer", voltage: "22/11 kV", phase: "3 Phase", cooling: "ONAN/ONAF" },
  },
  {
    id: "TR-2026-036",
    projectNumber: "TR-2026-036",
    name: "Mansoura Textile Facility",
    technicalScope: "Textile Manufacturing – 6 MVA",
    client: "Mansoura Textiles",
    standard: "IEC 60076",
    validationPercentage: 90,
    bomDesignCost: { currency: "EGP", amount: 1900000 },
    status: "Under Review",
    statusGroup: "Under Review",
    tags: ["client-review"],
    updatedAt: "2026-11-16T12:35:00.000Z",
    description: "Manufacturing transformer undergoing harmonic and thermal performance review.",
    specifications: { type: "Power Transformer", voltage: "22/0.4 kV", phase: "3 Phase", cooling: "ONAN" },
  },
  {
    id: "TR-2026-035",
    projectNumber: "TR-2026-035",
    name: "Red Sea Resorts",
    technicalScope: "Hospitality Complex – 4 MVA",
    client: "Red Sea Hospitality",
    standard: "IEC 60076",
    validationPercentage: 100,
    bomDesignCost: { currency: "EGP", amount: 7500000 },
    status: "In Progress",
    statusGroup: "In Progress",
    tags: ["priority"],
    updatedAt: "2026-11-15T14:00:00.000Z",
    description: "Hospitality complex transformer in final design validation with coastal protection specification.",
    specifications: { type: "Power Transformer", voltage: "22/0.4 kV", phase: "3 Phase", cooling: "ONAN" },
  },
  {
    id: "TR-2026-034",
    projectNumber: "TR-2026-034",
    name: "Suez Agricultural Complex",
    technicalScope: "Agricultural Infrastructure – 3 MVA",
    client: "Suez Agricultural Group",
    standard: "IEEE C57",
    validationPercentage: 97,
    bomDesignCost: { currency: "EGP", amount: 2900000 },
    status: "On Track",
    statusGroup: "Completed",
    tags: ["approved"],
    updatedAt: "2026-11-14T10:30:00.000Z",
    description: "Agricultural infrastructure transformer delivered and tracked through final acceptance.",
    specifications: { type: "Distribution Transformer", voltage: "11/0.4 kV", phase: "3 Phase", cooling: "ONAN" },
  },
];

const deltaRequirementSeeds = [
  {
    id: "REQ-001",
    requirement: "Rated power",
    customerValue: "15 MVA (ONAF-2)",
    designValue: "15 MVA (ONAF-2)",
    sourcePage: 4,
    status: "Met",
    customerRequirement: "The transformer shall provide 15 MVA rated output at the specified ONAF cooling stage.",
    suggestedAction: "No action required.",
  },
  {
    id: "REQ-002",
    requirement: "HV voltage / tap changer",
    customerValue: "66 kV, ±8 × 1.25% OLTC",
    designValue: "66 kV, ±8 × 1.25% OLTC",
    sourcePage: 4,
    status: "Met",
    customerRequirement: "High-voltage winding shall operate at 66 kV with an eight-step on-load tap changer.",
    suggestedAction: "No action required.",
  },
  {
    id: "REQ-003",
    requirement: "LV voltage / vector group",
    customerValue: "11 kV, Wye (Yn)",
    designValue: "11 kV, Wye (Yn)",
    sourcePage: 4,
    status: "Met",
    customerRequirement: "Low-voltage winding shall be 11 kV with a Wye vector group.",
    suggestedAction: "No action required.",
  },
  {
    id: "REQ-014",
    requirement: "Impedance voltage",
    customerValue: "10% ±7.5%",
    designValue: "10.4%",
    sourcePage: 7,
    status: "Met",
    customerRequirement: "Rated impedance voltage shall be 10% with a tolerance of plus or minus 7.5%.",
    suggestedAction: "No action required.",
  },
  {
    id: "REQ-021",
    requirement: "Dielectric oil viscosity",
    issueTitle: "Dielectric oil viscosity not defined",
    customerValue: "≤ 12 mm²/s at 40 °C",
    designValue: "Not defined in design",
    sourcePage: 9,
    status: "Missing",
    customerRequirement: "Dielectric oil viscosity at 40 °C shall not exceed 12 mm²/s.",
    suggestedAction: "Add the oil viscosity requirement to the design specification and verify the selected oil grade.",
  },
  {
    id: "REQ-027",
    requirement: "Max. noise level",
    issueTitle: "Noise level 71 dB(A) exceeds 68 dB(A)",
    customerValue: "≤ 68 dB(A)",
    designValue: "71 dB(A)",
    sourcePage: 10,
    status: "Issue",
    customerRequirement: "Sound pressure level at rated voltage and no load must not exceed 68 dB(A).",
    suggestedAction: "Review core flux density and add sound-reduction measures, then re-run the design check.",
  },
  {
    id: "REQ-033",
    requirement: "Top-oil temperature rise",
    customerValue: "≤ 55 K",
    designValue: "53 K",
    sourcePage: 11,
    status: "Met",
    customerRequirement: "Top-oil temperature rise shall not exceed 55 K at rated load.",
    suggestedAction: "No action required.",
  },
  {
    id: "REQ-045",
    requirement: "Buchholz relay with alarm / trip contacts",
    issueTitle: "Buchholz relay absent from BOM",
    customerValue: "Required",
    designValue: "Not in BOM",
    sourcePage: 13,
    status: "Missing",
    customerRequirement: "A Buchholz relay with alarm and trip contacts shall be included in the transformer BOM.",
    suggestedAction: "Add the Buchholz relay and required contacts to the BOM, then verify supplier availability.",
  },
];

const generatedRequirementTemplates = [
  { requirement: "Insulation level", customerValue: "LI 325 kV / AC 140 kV", designValue: "LI 325 kV / AC 140 kV" },
  { requirement: "Frequency", customerValue: "50 Hz", designValue: "50 Hz" },
  { requirement: "Cooling method", customerValue: "ONAF/ONAF", designValue: "ONAF/ONAF" },
  { requirement: "Vector group", customerValue: "Dyn11", designValue: "Dyn11" },
  { requirement: "Short-circuit withstand", customerValue: "25 kA for 1 s", designValue: "25 kA for 1 s" },
  { requirement: "Partial discharge", customerValue: "≤ 10 pC", designValue: "8 pC" },
  { requirement: "No-load loss", customerValue: "≤ 28 kW", designValue: "26 kW" },
  { requirement: "Load loss", customerValue: "≤ 145 kW", designValue: "138 kW" },
  { requirement: "Total loss", customerValue: "≤ 173 kW", designValue: "164 kW" },
  { requirement: "Efficiency", customerValue: "≥ 99.2%", designValue: "99.3%" },
  { requirement: "Tank construction", customerValue: "Corrugated steel tank", designValue: "Corrugated steel tank" },
  { requirement: "Fire protection", customerValue: "Automatic fire suppression", designValue: "Automatic fire suppression" },
];

function getProjectPowerRating(project) {
  if (project.powerRating) return project.powerRating;
  const match = project.technicalScope.match(/(\d+(?:\.\d+)?)\s*MVA/i);
  return match ? `${match[1]} MVA` : "As specified";
}

export function getRequirementCounts(requirements = []) {
  return REQUIREMENT_FILTERS.reduce((counts, filter) => {
    counts[filter] =
      filter === "All"
        ? requirements.length
        : requirements.filter((requirement) => requirement.status === filter).length;
    return counts;
  }, {});
}

function calculateValidationPercentage(requirements = []) {
  if (requirements.length === 0) return 0;
  const metCount = requirements.filter((requirement) => requirement.status === "Met").length;
  return Math.round((metCount / requirements.length) * 100);
}

function createRequirementSet(project, projectIndex) {
  if (project.id === "TR-2026-045") {
    const seedIds = new Set(deltaRequirementSeeds.map((requirement) => requirement.id));
    const generatedRequirements = Array.from({ length: 86 }, (_, index) => {
      const numericId = index + 1;
      const id = `REQ-${String(numericId).padStart(3, "0")}`;
      if (seedIds.has(id)) return null;
      const template = generatedRequirementTemplates[index % generatedRequirementTemplates.length];
      return {
        id,
        requirement: template.requirement,
        customerValue: template.customerValue,
        designValue: template.designValue,
        sourcePage: 4 + (index % 10),
        status: "Met",
        customerRequirement: `${template.customerValue} as specified in the customer document.`,
        suggestedAction: "No action required.",
      };
    }).filter(Boolean);

    return [...deltaRequirementSeeds, ...generatedRequirements]
      .map((requirement) => ({
        ...requirement,
        comments: [],
        lastCheckedAt: project.updatedAt,
      }))
      .sort((first, second) => first.id.localeCompare(second.id));
  }

  const total = 72 + (projectIndex % 5) * 4;
  const metCount = Math.min(total, Math.round((project.validationPercentage / 100) * total));
  const issueCount = metCount < total ? 1 : 0;
  const missingCount = total - metCount - issueCount;
  const issueIndex = Math.min(26, total - 1);
  const missingIndexes = new Set();

  for (let index = 0; missingIndexes.size < missingCount; index += 1) {
    const candidate = (20 + index) % total;
    if (candidate !== issueIndex) missingIndexes.add(candidate);
  }

  const templates = [
    { requirement: "Rated power", customerValue: getProjectPowerRating(project), designValue: getProjectPowerRating(project) },
    { requirement: "Voltage ratio", customerValue: project.specifications.voltage, designValue: project.specifications.voltage },
    { requirement: "Phase configuration", customerValue: project.specifications.phase, designValue: project.specifications.phase },
    ...generatedRequirementTemplates,
  ];

  return Array.from({ length: total }, (_, index) => {
    const template = templates[(index + projectIndex) % templates.length];
    const status =
      issueCount > 0 && index === issueIndex ? "Issue" : missingIndexes.has(index) ? "Missing" : "Met";
    const isNoiseIssue = index === issueIndex;
    const isOilMissing = index === 20;
    const requirement = isNoiseIssue
      ? "Max. noise level"
      : isOilMissing
        ? "Dielectric oil viscosity"
        : template.requirement;
    const customerValue = isNoiseIssue
      ? "≤ 68 dB(A)"
      : isOilMissing
        ? "≤ 12 mm²/s at 40 °C"
        : template.customerValue;
    const designValue =
      status === "Met"
        ? template.designValue
        : status === "Issue"
          ? "71 dB(A)"
          : "Not defined in design";

    return {
      id: `REQ-${String(index + 1).padStart(3, "0")}`,
      requirement,
      issueTitle:
        status === "Issue"
          ? "Noise level 71 dB(A) exceeds 68 dB(A)"
          : status === "Missing" && isOilMissing
            ? "Dielectric oil viscosity not defined"
            : "",
      customerValue,
      designValue,
      sourcePage: 4 + (index % 10),
      status,
      customerRequirement: `${customerValue} as specified in the customer document.`,
      suggestedAction:
        status === "Met"
          ? "No action required."
          : status === "Issue"
            ? "Review the design value against the customer limit and re-run the design check."
            : "Add the missing value to the design specification and verify the selected component.",
      comments: [],
      lastCheckedAt: project.updatedAt,
    };
  });
}

function createProjectDocuments(project, projectIndex, requirementTotal) {
  if (project.id === "TR-2026-045") {
    return [
      {
        id: "TR-2026-045-spec",
        name: "Delta_Power_Spec_v2.1.pdf",
        detail: "86 requirements extracted · OCR confidence 98%",
        status: "parsed",
        progress: 100,
        type: "PDF",
      },
      {
        id: "TR-2026-045-sld",
        name: "Single_Line_Diagram.dwg",
        detail: "Reading single-line diagram...",
        status: "processing",
        progress: 64,
        type: "DWG",
      },
      {
        id: "TR-2026-045-load",
        name: "Load_Profile.xlsx",
        detail: "3 cells unreadable — low confidence",
        status: "low-confidence",
        progress: 82,
        type: "XLSX",
      },
      {
        id: "TR-2026-045-annex",
        name: "Annex_B_scan.pdf",
        detail: "OCR failed on pages 3–5",
        status: "failed",
        progress: 0,
        type: "PDF",
      },
    ];
  }

  const safeName = project.name.replace(/[^a-z0-9]+/gi, "_");
  return [
    {
      id: `${project.id}-spec`,
      name: `${safeName}_Spec.pdf`,
      detail: `${requirementTotal} requirements extracted · OCR confidence 96%`,
      status: "parsed",
      progress: 100,
      type: "PDF",
    },
    {
      id: `${project.id}-sld`,
      name: "Single_Line_Diagram.dwg",
      detail: projectIndex % 2 === 0 ? "Reading single-line diagram..." : "Single-line diagram parsed",
      status: projectIndex % 2 === 0 ? "processing" : "parsed",
      progress: projectIndex % 2 === 0 ? 58 : 100,
      type: "DWG",
    },
    {
      id: `${project.id}-load`,
      name: "Load_Profile.xlsx",
      detail: projectIndex % 3 === 0 ? "2 cells unreadable — low confidence" : "Load profile parsed",
      status: projectIndex % 3 === 0 ? "low-confidence" : "parsed",
      progress: projectIndex % 3 === 0 ? 84 : 100,
      type: "XLSX",
    },
  ];
}

function createProjectReviewItems(project, projectIndex) {
  if (project.id === "TR-2026-045") {
    return [
      {
        id: "REV-001",
        title: "HV bushing: 2 supplier candidates",
        detail: "BOM · confidence 78%",
        status: "Review",
      },
    ];
  }

  return projectIndex % 2 === 0
    ? [
        {
          id: `${project.id}-review-1`,
          title: "HV bushing supplier match needs review",
          detail: "BOM · confidence 82%",
          status: "Review",
        },
      ]
    : [];
}

function enrichProject(project, projectIndex) {
  const requirements = createRequirementSet(project, projectIndex);
  const documents = createProjectDocuments(project, projectIndex, requirements.length);

  return {
    ...project,
    powerRating: getProjectPowerRating(project),
    createdAt: project.createdAt || project.updatedAt,
    createdAgo: project.createdAgo || `${projectIndex + 3}h ago`,
    validationPercentage: calculateValidationPercentage(requirements),
    requirements,
    documents,
    reviewItems: createProjectReviewItems(project, projectIndex),
    bomItems: project.bomItems ?? 80 + (projectIndex % 6) * 12,
    bomAutoMatch: project.bomAutoMatch ?? 88 + (projectIndex % 5) * 2,
    supplierReviewCount: project.supplierReviewCount ?? 2 + (projectIndex % 4),
    manualReviewBase: project.manualReviewBase ?? 2 + (projectIndex % 3),
    estimatedCost: project.estimatedCost
      ? { ...project.estimatedCost }
      : { ...project.bomDesignCost },
    copperImpact: project.copperImpact || "+2.4% if copper +10%",
    designValidated: project.designValidated ?? project.validationPercentage >= 90,
    analysisRunAt: project.updatedAt,
  };
}

export const mockProjects = rawMockProjects.map(enrichProject);

function cloneProject(project) {
  return {
    ...project,
    tags: [...project.tags],
    bomDesignCost: { ...project.bomDesignCost },
    specifications: { ...project.specifications },
    estimatedCost: { ...project.estimatedCost },
    requirements: project.requirements.map((requirement) => ({
      ...requirement,
      comments: requirement.comments.map((comment) => ({ ...comment })),
    })),
    documents: project.documents.map((document) => ({ ...document })),
    reviewItems: project.reviewItems.map((item) => ({ ...item })),
  };
}

export function getMockProjects() {
  return mockProjects.map(cloneProject);
}

export function getMockProjectById(projectId) {
  return mockProjects.find((project) => project.id === projectId) || null;
}

export function matchesProjectFilter(project, filter) {
  if (filter === "All") return true;
  return project.statusGroup === filter;
}

export function getProjectFilterCounts(projects) {
  return PROJECT_FILTERS.reduce((counts, filter) => {
    counts[filter] = projects.filter((project) => matchesProjectFilter(project, filter)).length;
    return counts;
  }, {});
}

export function getProjectStatistics(projects) {
  const counts = getProjectFilterCounts(projects);

  return {
    total: projects.length,
    inProgress: counts["In Progress"],
    underReview: counts["Under Review"],
    completed: counts.Completed,
  };
}

export function getProjectWorkspaceStatistics(project) {
  const counts = getRequirementCounts(project.requirements);
  const openIssueCount = counts.Missing + counts.Issue;

  return {
    ...counts,
    openIssues: openIssueCount,
    validationPercentage: calculateValidationPercentage(project.requirements),
    bomItems: project.bomItems,
    bomAutoMatch: project.bomAutoMatch,
    manualReview: project.manualReviewBase + openIssueCount,
    supplierReviewCount: project.supplierReviewCount,
    estimatedCost: project.estimatedCost,
  };
}

export function getProjectOpenIssues(project) {
  const requirementIssues = project.requirements
    .filter((requirement) => requirement.status !== "Met")
    .map((requirement) => ({
      kind: "requirement",
      id: requirement.id,
      requirementId: requirement.id,
      title: requirement.issueTitle || requirement.requirement,
      detail: `${requirement.designValue} · PDF p.${requirement.sourcePage}`,
      status: requirement.status,
    }))
    .sort((first, second) => {
      const statusOrder = { Missing: 0, Issue: 1 };
      return statusOrder[first.status] - statusOrder[second.status];
    });

  return [
    ...requirementIssues,
    ...project.reviewItems.map((item) => ({ ...item, kind: "review" })),
  ];
}

export function applyRequirementUpdates(project, requirements) {
  return {
    ...project,
    requirements,
    validationPercentage: calculateValidationPercentage(requirements),
    updatedAt: new Date().toISOString(),
  };
}

export function formatEstimatedCost(project) {
  const { currency, amount } = project.estimatedCost;
  if (amount >= 1000000) return `${currency} ${(amount / 1000000).toFixed(2)}M`;
  if (amount >= 1000) return `${currency} ${Math.round(amount / 1000)}K`;
  return `${currency} ${amount}`;
}

export function formatBomCost(project) {
  const { currency, amount } = project.bomDesignCost;

  if (amount >= 1000000) {
    const millions = amount / 1000000;
    return `${currency} ${Number.isInteger(millions) ? millions : millions.toFixed(1)}M`;
  }

  if (amount >= 1000) return `${currency} ${amount / 1000}K`;
  return `${currency} ${amount}`;
}

export function formatProjectDate(value) {
  return new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

export function getProjectStatusClass(status) {
  return status.toLowerCase().replace(/\s+/g, "-");
}
