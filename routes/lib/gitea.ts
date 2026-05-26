/**
 * Gitea API client for Cloudflare Workers.
 * Pure fetch + WebCrypto — no external dependencies.
 */

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface GiteaConfig {
  /** e.g. "https://gitea.example.com" — no trailing slash */
  baseUrl: string;
  token: string;
  owner: string;
  repo: string;
}

// ---------------------------------------------------------------------------
// Internal fetch helper
// ---------------------------------------------------------------------------

async function giteaFetch<T>(
  config: GiteaConfig,
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const url = `${config.baseUrl}/api/v1${path}`;

  const headers = new Headers(options.headers);
  headers.set("Authorization", `token ${config.token}`);
  headers.set("Content-Type", "application/json");

  const response = await fetch(url, { ...options, headers });

  if (!response.ok) {
    let body = "";
    try {
      body = await response.text();
    } catch {
      // ignore read errors
    }
    throw new Error(
      `Gitea API error ${response.status} ${response.statusText} — ${url}: ${body}`,
    );
  }

  // 204 No Content — return undefined cast to T
  if (response.status === 204) {
    return undefined as unknown as T;
  }

  return response.json() as Promise<T>;
}

// ---------------------------------------------------------------------------
// Issue operations
// ---------------------------------------------------------------------------

export interface GiteaIssue {
  id: number;
  number: number;
  state: "open" | "closed";
  html_url: string;
  title: string;
}

/**
 * Create a new issue in the configured repository.
 */
export async function createGiteaIssue(
  config: GiteaConfig,
  opts: { title: string; body: string; labelIds?: number[] },
): Promise<{ id: number; number: number; html_url: string }> {
  return giteaFetch<{ id: number; number: number; html_url: string }>(
    config,
    `/repos/${config.owner}/${config.repo}/issues`,
    {
      method: "POST",
      body: JSON.stringify({
        title: opts.title,
        body: opts.body,
        labels: opts.labelIds ?? [],
      }),
    },
  );
}

/**
 * Update fields on an existing issue (state, title, or body).
 * Only defined fields are sent in the request body.
 */
export async function updateGiteaIssue(
  config: GiteaConfig,
  issueNumber: number,
  opts: { state?: "open" | "closed"; title?: string; body?: string },
): Promise<void> {
  const payload: Record<string, string> = {};
  if (opts.state !== undefined) payload.state = opts.state;
  if (opts.title !== undefined) payload.title = opts.title;
  if (opts.body !== undefined) payload.body = opts.body;

  await giteaFetch<unknown>(
    config,
    `/repos/${config.owner}/${config.repo}/issues/${issueNumber}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}

/**
 * Post a comment on an existing issue.
 */
export async function addGiteaComment(
  config: GiteaConfig,
  issueNumber: number,
  body: string,
): Promise<void> {
  await giteaFetch<unknown>(
    config,
    `/repos/${config.owner}/${config.repo}/issues/${issueNumber}/comments`,
    {
      method: "POST",
      body: JSON.stringify({ body }),
    },
  );
}

/**
 * Fetch a single issue by its number.
 */
export async function getGiteaIssue(
  config: GiteaConfig,
  issueNumber: number,
): Promise<{ number: number; state: "open" | "closed"; html_url: string; title: string }> {
  return giteaFetch<{
    number: number;
    state: "open" | "closed";
    html_url: string;
    title: string;
  }>(config, `/repos/${config.owner}/${config.repo}/issues/${issueNumber}`);
}

// ---------------------------------------------------------------------------
// Label operations
// ---------------------------------------------------------------------------

export interface GiteaLabel {
  id: number;
  name: string;
  color: string;
}

/**
 * List all labels in the repository, handling pagination automatically.
 */
export async function listGiteaLabels(config: GiteaConfig): Promise<GiteaLabel[]> {
  const pageSize = 50;
  const labels: GiteaLabel[] = [];
  let page = 1;

  while (true) {
    const batch = await giteaFetch<GiteaLabel[]>(
      config,
      `/repos/${config.owner}/${config.repo}/labels?limit=${pageSize}&page=${page}`,
    );

    labels.push(...batch);

    if (batch.length < pageSize) {
      break;
    }

    page++;
  }

  return labels;
}

/**
 * Create a new label. `color` may include or omit the leading `#`.
 */
export async function createGiteaLabel(
  config: GiteaConfig,
  name: string,
  color: string,
): Promise<GiteaLabel> {
  const normalizedColor = color.startsWith("#") ? color : `#${color}`;

  return giteaFetch<GiteaLabel>(
    config,
    `/repos/${config.owner}/${config.repo}/labels`,
    {
      method: "POST",
      body: JSON.stringify({ name, color: normalizedColor }),
    },
  );
}

/**
 * Find a label by name (case-insensitive); create it if it doesn't exist.
 * Returns the label id.
 */
export async function getOrCreateGiteaLabel(
  config: GiteaConfig,
  name: string,
  color: string,
): Promise<number> {
  const labels = await listGiteaLabels(config);
  const existing = labels.find(
    (l) => l.name.toLowerCase() === name.toLowerCase(),
  );

  if (existing) {
    return existing.id;
  }

  const created = await createGiteaLabel(config, name, color);
  return created.id;
}

/**
 * Replace all labels on an issue with the given traverse labels,
 * creating any that don't yet exist in the repository.
 */
export async function syncGiteaIssueLabels(
  config: GiteaConfig,
  issueNumber: number,
  traverseLabels: Array<{ name: string; color: string }>,
): Promise<void> {
  const labelIds = await Promise.all(
    traverseLabels.map((l) => getOrCreateGiteaLabel(config, l.name, l.color)),
  );

  await giteaFetch<unknown>(
    config,
    `/repos/${config.owner}/${config.repo}/issues/${issueNumber}/labels`,
    {
      method: "PUT",
      body: JSON.stringify({ labels: labelIds }),
    },
  );
}

// ---------------------------------------------------------------------------
// Webhook management
// ---------------------------------------------------------------------------

/**
 * Register a webhook on the repository that fires on issue + comment events.
 */
export async function createGiteaWebhook(
  config: GiteaConfig,
  targetUrl: string,
  secret: string,
): Promise<{ id: number }> {
  return giteaFetch<{ id: number }>(
    config,
    `/repos/${config.owner}/${config.repo}/hooks`,
    {
      method: "POST",
      body: JSON.stringify({
        type: "gitea",
        config: {
          url: targetUrl,
          content_type: "json",
          secret,
        },
        events: ["issues", "issue_comment"],
        active: true,
      }),
    },
  );
}

/**
 * Delete a webhook by its id.
 */
export async function deleteGiteaWebhook(
  config: GiteaConfig,
  hookId: number,
): Promise<void> {
  await giteaFetch<unknown>(
    config,
    `/repos/${config.owner}/${config.repo}/hooks/${hookId}`,
    { method: "DELETE" },
  );
}

// ---------------------------------------------------------------------------
// Signature verification
// ---------------------------------------------------------------------------

/**
 * Verify the HMAC-SHA256 signature Gitea attaches to webhook payloads.
 *
 * Gitea sends the hex digest in the `X-Gitea-Signature` header.
 * Uses WebCrypto (available globally in Cloudflare Workers) and a
 * timing-safe byte-by-byte comparison to prevent timing attacks.
 */
export async function verifyGiteaSignature(
  secret: string,
  rawBody: string,
  signatureHeader: string,
): Promise<boolean> {
  const encoder = new TextEncoder();

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(rawBody));

  const computed = Array.from(new Uint8Array(mac))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  // Timing-safe comparison
  const a = encoder.encode(computed);
  const b = encoder.encode(signatureHeader);

  if (a.length !== b.length) {
    return false;
  }

  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a[i] ^ b[i];
  }

  return mismatch === 0;
}

// ---------------------------------------------------------------------------
// Issue body builder
// ---------------------------------------------------------------------------

export interface BuildGiteaIssueBodyOpts {
  id: string | number;
  type: string;
  product: string;
  description: string;
  requestUrl: string;
  submitterName: string;
}

/**
 * Build a structured markdown body for a Gitea issue created from a
 * Traverse request.
 */
export function buildGiteaIssueBody(opts: BuildGiteaIssueBodyOpts): string {
  return [
    "| Field | Value |",
    "|-------|-------|",
    `| **Type** | ${opts.type} |`,
    `| **Product** | ${opts.product} |`,
    `| **Submitted by** | ${opts.submitterName} |`,
    "",
    "---",
    "",
    opts.description,
    "",
    "---",
    "",
    `🔗 [View in Traverse](${opts.requestUrl})`,
  ].join("\n");
}
