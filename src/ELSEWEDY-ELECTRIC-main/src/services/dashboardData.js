export const dashboardStats = [
  {
    label: "TOTAL PROJECTS",
    value: "12",
    trend: "12%",
    trendDirection: "up",
    note: "vs last month",
    icon: "document",
    color: "blue",
    points: "0,27 10,25 20,26 30,20 40,22 50,15 60,18 70,10 80,13 90,6 100,8 120,2",
  },
  {
    label: "IN PROGRESS",
    value: "05",
    trend: "8%",
    trendDirection: "up",
    note: "active pace",
    icon: "settings",
    color: "purple",
    points: "0,26 12,24 24,25 36,18 48,20 60,14 72,17 84,10 96,12 108,7 120,5",
  },
  {
    label: "PENDING REVIEWS",
    value: "03",
    trend: "50%",
    trendDirection: "down",
    note: "approval queue",
    icon: "clock",
    color: "orange",
    points: "0,8 12,10 24,7 36,14 48,12 60,18 72,16 84,22 96,20 108,25 120,24",
  },
  {
    label: "EST. COST",
    value: "EGP 2.4M",
    trend: "10%",
    trendDirection: "up",
    note: "budget allocation",
    icon: "cost",
    color: "green",
    points: "0,26 12,24 24,25 36,21 48,22 60,17 72,19 84,13 96,15 108,9 120,6",
  },
  {
    label: "AI ANALYSES",
    value: "38",
    trend: "18%",
    trendDirection: "up",
    note: "runs this week",
    icon: "sparkles",
    color: "teal",
    points: "0,28 12,22 24,24 36,19 48,21 60,13 72,15 84,9 96,11 108,5 120,3",
  },
  {
    label: "COPPER INDEX",
    value: "$9.4k/t",
    trend: "2.1%",
    trendDirection: "down",
    note: "live LME feed",
    icon: "cube",
    color: "pink",
    points: "0,6 12,9 24,8 36,13 48,11 60,16 72,14 84,19 96,17 108,23 120,21",
  },
];

export const projectStatus = [
  { label: "In Progress", count: 5, capacity: "42%", color: "#3b82f6" },
  { label: "Completed", count: 3, capacity: "25%", color: "#10b981" },
  { label: "Under Review", count: 3, capacity: "25%", color: "#60a5fa" },
  { label: "On Hold", count: 1, capacity: "8%", color: "#ef4444" },
];

export const recentActivities = [
  {
    title: "New project TR-2026-045 created",
    description: "Engineering draft initiated",
    time: "2h ago",
    color: "#3b82f6",
    icon: "document",
  },
  {
    title: "Customer specification PDF uploaded",
    description: "220kV specification v2.1",
    time: "3h ago",
    color: "#10b981",
    icon: "folder",
  },
  {
    title: "Requirements validation completed",
    description: "84 parameters verified without deviations",
    time: "4h ago",
    color: "#10b981",
    icon: "checkCircle",
  },
  {
    title: "Cost estimation updated",
    description: "Copper core benchmark revision applied",
    time: "1d ago",
    color: "#29b6d1",
    icon: "cost",
  },
  {
    title: "Quotation package prepared",
    description: "Industrial Zone Project ready for review",
    time: "1d ago",
    color: "#8b5cf6",
    icon: "download",
  },
];

export const aiInsights = [
  {
    tag: "Cost",
    tone: "green",
    title: "Optimize HV winding gauge",
    detail: "Switching to a 2.24 mm conductor could cut copper cost by 4.8% on TR-2026-045.",
    to: "/user/projects/TR-2026-045",
  },
  {
    tag: "Risk",
    tone: "amber",
    title: "Missing dielectric data",
    detail: "Nile Grid spec is missing oil viscosity — request it before locking the BOM.",
    to: "/user/projects/TR-2026-044/requirements",
  },
  {
    tag: "BOM",
    tone: "blue",
    title: "Alternate suppliers in stock",
    detail: "3 qualified HV bushing suppliers can deliver for the Industrial Zone build.",
    to: "/user/projects/TR-2026-043",
  },
];

export const recentProjects = [
  {
    id: "TR-2026-045",
    name: "Delta Power Project",
    customer: "Delta Energy",
    type: "Power Transformer",
    stage: "Engineering",
    progress: 80,
    status: "In Progress",
  },
  {
    id: "TR-2026-044",
    name: "Nile Grid Upgrade",
    customer: "Nile Electricity",
    type: "Distribution Transformer",
    stage: "BOM Matching",
    progress: 60,
    status: "Under Review",
  },
  {
    id: "TR-2026-043",
    name: "Industrial Zone Project",
    customer: "Industrial Co.",
    type: "Power Transformer",
    stage: "Quotation",
    progress: 90,
    status: "On Track",
  },
  {
    id: "TR-2026-042",
    name: "Smart City Phase 1",
    customer: "Smart Cities Co.",
    type: "Distribution Transformer",
    stage: "Design",
    progress: 40,
    status: "On Hold",
  },
];

export const dashboardNotifications = [
  { title: "Specification uploaded", detail: "TR-2026-045", time: "3h ago" },
  { title: "Validation completed", detail: "TR-2026-043", time: "4h ago" },
  { title: "Quotation ready for review", detail: "TR-2026-043", time: "1d ago" },
];
