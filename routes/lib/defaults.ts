export const DEFAULT_ORG_NAME = "TIMMYG Studios";

export const DEFAULT_PRODUCTS = [
    { value: "tRadio", label: "tRadio" },
    { value: "tCAD", label: "tCAD" },
];

export const DEFAULT_REQUEST_STATUSES = [
    { value: "open", label: "Open", isResolved: false },
    { value: "accepted", label: "Accepted", isResolved: false },
    { value: "denied", label: "Denied", isResolved: true },
    { value: "already_exists", label: "Already Exists", isResolved: true },
];

export const DEFAULT_KANBAN_COLUMNS = [
    { value: "backlog", label: "Backlog", isDone: false, color: "default" },
    { value: "in_development", label: "In Development", isDone: false, color: "blue" },
    { value: "in_qa", label: "In QA", isDone: false, color: "amber" },
    { value: "done", label: "Ready for Release", isDone: false, color: "violet" },
    { value: "released", label: "Released", isDone: true, color: "primary" },
];
