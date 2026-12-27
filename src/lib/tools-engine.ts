export type ToolConfigMap = Record<string, string | number | boolean>;

export interface ToolExecutionResult {
  ok: boolean;
  slug: string;
  output?: Record<string, unknown>;
  error?: string;
  latencyMs: number;
}

export interface PredefinedToolEngineMeta {
  slug: string;
  label: string;
  category: "math" | "business" | "developer" | "utility";
  defaultInput: string;
  schemaHint: string;
}

export const PREDEFINED_TOOL_ENGINES: PredefinedToolEngineMeta[] = [
  {
    slug: "calculator",
    label: "Calculator & Pricing Helper",
    category: "math",
    defaultInput: '{"expression": "(4250 * 0.18) + 4250"}',
    schemaHint: "expression: string",
  },
  {
    slug: "order_status",
    label: "Order Status Lookup",
    category: "business",
    defaultInput: '{"orderId": "ORD-1089"}',
    schemaHint: "orderId?: string, customerEmail?: string",
  },
  {
    slug: "ticket_lookup",
    label: "Support Ticket Lookup",
    category: "business",
    defaultInput: '{"ticketId": "TKT-501"}',
    schemaHint: "ticketId?: string, priority?: string, status?: string",
  },
  {
    slug: "datetime_sla",
    label: "Date, Timezone & SLA Calculator",
    category: "business",
    defaultInput:
      '{"date": "now", "timezone": "Asia/Kolkata", "businessDays": 3}',
    schemaHint: "date?: string, timezone?: string, businessDays?: number",
  },
  {
    slug: "web_search",
    label: "Live Web Knowledge Search",
    category: "utility",
    defaultInput: '{"query": "Mumbai"}',
    schemaHint: "query: string, limit?: number",
  },
  {
    slug: "json_validator",
    label: "JSON Schema & Payload Validator",
    category: "developer",
    defaultInput:
      '{"jsonString": "{\\"service\\": \\"billing\\", \\"amountInr\\": 4250}", "requiredKeys": ["service", "amountInr"]}',
    schemaHint: "jsonString: string, requiredKeys?: string[]",
  },
  {
    slug: "log_extractor",
    label: "Log & Error Extractor",
    category: "developer",
    defaultInput:
      '{"logText": "2026-12-27T09:12Z ERROR HTTP 502 from 10.24.8.15 for ORD-1042 user ops@aether.in"}',
    schemaHint: "logText: string",
  },
  {
    slug: "webhook_formatter",
    label: "Webhook Payload Tester",
    category: "developer",
    defaultInput:
      '{"event": "order.dispatched", "source": "aether-india-ops", "payload": {"orderId": "ORD-1089", "carrier": "Shree Tirupati Courier"}}',
    schemaHint: "event: string, source?: string, payload: object",
  },
];

// Safe recursive-descent math expression parser (no eval / Function)
function evaluateMathExpression(raw: string): number {
  const sanitized = raw.replace(/\s+/g, "");
  if (!sanitized) {
    throw new Error("Math expression cannot be empty.");
  }
  if (!/^[0-9+\-*/().%]+$/.test(sanitized)) {
    throw new Error(
      "Expression may only contain numbers and +, -, *, /, %, ( ) operators."
    );
  }

  let index = 0;

  function peek(): string {
    return sanitized[index] ?? "";
  }

  function consume(): string {
    const ch = sanitized[index] ?? "";
    index += 1;
    return ch;
  }

  function parseExpression(): number {
    let value = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = consume();
      const right = parseTerm();
      value = op === "+" ? value + right : value - right;
    }
    return value;
  }

  function parseTerm(): number {
    let value = parseFactor();
    while (peek() === "*" || peek() === "/" || peek() === "%") {
      const op = consume();
      const right = parseFactor();
      if ((op === "/" || op === "%") && right === 0) {
        throw new Error("Division by zero is not allowed.");
      }
      if (op === "*") value *= right;
      else if (op === "/") value /= right;
      else value %= right;
    }
    return value;
  }

  function parseFactor(): number {
    if (peek() === "+") {
      consume();
      return parseFactor();
    }
    if (peek() === "-") {
      consume();
      return -parseFactor();
    }
    if (peek() === "(") {
      consume();
      const value = parseExpression();
      if (peek() !== ")") {
        throw new Error("Unclosed parenthesis in expression.");
      }
      consume();
      return value;
    }

    const start = index;
    let dotCount = 0;
    while (
      index < sanitized.length &&
      (/[0-9]/.test(sanitized[index]) || sanitized[index] === ".")
    ) {
      if (sanitized[index] === ".") dotCount += 1;
      index += 1;
    }
    if (index === start || dotCount > 1) {
      throw new Error(
        `Unexpected token near "${sanitized.slice(start, start + 6)}".`
      );
    }
    const parsed = Number(sanitized.slice(start, index));
    if (!Number.isFinite(parsed)) {
      throw new Error("Expression produced a non-finite number.");
    }
    return parsed;
  }

  const result = parseExpression();
  if (index < sanitized.length) {
    throw new Error(`Unexpected character "${sanitized[index]}" in expression.`);
  }
  return result;
}

const MOCK_ORDERS = [
  {
    orderId: "ORD-1042",
    customerEmail: "aarav.sharma@example.in",
    route: "Mumbai → Bengaluru",
    status: "In Transit",
    carrier: "Delhivery Express",
    trackingNumber: "DLV-9928410IN",
    eta: "2026-12-28 18:00 IST",
    amountFormatted: "₹4,250",
    amountValue: 4250,
    currency: "INR",
    items: ["Aether Edge Gateway Kit", "USB-C Telemetry Sensor"],
  },
  {
    orderId: "ORD-1089",
    customerEmail: "zara.patel@example.in",
    route: "Ahmedabad → Mumbai",
    status: "Delivered",
    carrier: "Shree Tirupati Courier",
    trackingNumber: "STC-7741209IN",
    eta: "Delivered 2026-12-26 IST",
    amountFormatted: "₹1,890",
    amountValue: 1890,
    currency: "INR",
    items: ["API Hardware Token Pack"],
  },
  {
    orderId: "ORD-2015",
    customerEmail: "tariq.almansoor@example.ae",
    route: "Dubai Logistics Hub → Abu Dhabi",
    status: "Processing",
    carrier: "Aramex Express",
    trackingNumber: "ARX-441092AE",
    eta: "2026-12-29 14:00 GST",
    amountFormatted: "AED 1,450",
    amountValue: 1450,
    currency: "AED",
    items: ["Enterprise Node License (x3)"],
  },
  {
    orderId: "ORD-3091",
    customerEmail: "rohan.verma@example.in",
    route: "New Delhi → Pune",
    status: "Out for Delivery",
    carrier: "Blue Dart Air",
    trackingNumber: "BD-8812094IN",
    eta: "Today by 20:00 IST",
    amountFormatted: "₹8,950",
    amountValue: 8950,
    currency: "INR",
    items: ["Rack Telemetry Sensor Pro"],
  },
];

const MOCK_TICKETS = [
  {
    ticketId: "TKT-501",
    customerEmail: "aarav.sharma@example.in",
    subject: "Webhook signature mismatch on staging (Mumbai region)",
    priority: "high",
    status: "investigating",
    assignedTeam: "Platform Integrations",
    slaRemainingHours: 3,
  },
  {
    ticketId: "TKT-502",
    customerEmail: "zara.patel@example.in",
    subject: "Request GST invoice PDF for December usage",
    priority: "low",
    status: "resolved",
    assignedTeam: "Billing Ops (India)",
    slaRemainingHours: 0,
  },
  {
    ticketId: "TKT-503",
    customerEmail: "tariq.almansoor@example.ae",
    subject: "Gemini 429 quota question during Dubai batch run",
    priority: "medium",
    status: "open",
    assignedTeam: "AI Runtime Support",
    slaRemainingHours: 11,
  },
  {
    ticketId: "TKT-504",
    customerEmail: "rohan.verma@example.in",
    subject: "Order ORD-3091 priority delivery slot confirmation",
    priority: "high",
    status: "open",
    assignedTeam: "Fulfillment Escalations",
    slaRemainingHours: 2,
  },
];

function computeObjectDepth(val: unknown, depth = 0): number {
  if (!val || typeof val !== "object") return depth;
  const entries = Array.isArray(val) ? val : Object.values(val);
  if (entries.length === 0) return depth + 1;
  return Math.max(
    ...entries.map((child) => computeObjectDepth(child, depth + 1))
  );
}

function addBusinessDays(start: Date, businessDays: number): Date {
  const result = new Date(start.getTime());
  let remaining = Math.max(0, Math.min(Math.floor(businessDays), 90));
  while (remaining > 0) {
    result.setUTCDate(result.getUTCDate() + 1);
    const day = result.getUTCDay();
    if (day !== 0 && day !== 6) {
      remaining -= 1;
    }
  }
  return result;
}

async function runLiveWebSearch(
  query: string,
  limit: number
): Promise<Record<string, unknown>> {
  const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    query
  )}&srlimit=${limit}&utf8=&format=json`;

  const res = await fetch(searchUrl, {
    headers: { "User-Agent": "AetherAI-Platform/1.0" },
    signal: AbortSignal.timeout(8_000),
  });

  if (!res.ok) {
    throw new Error(`Live search request failed (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as {
    query?: {
      search?: Array<{
        title: string;
        pageid: number;
        snippet: string;
      }>;
    };
  };

  const hits = data.query?.search ?? [];
  if (hits.length === 0) {
    return {
      source: "Live Web Lookup (Wikipedia Public API)",
      query,
      found: false,
      results: [],
    };
  }

  const topTitle = hits[0].title;
  let topSummary: string | undefined;
  let topUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(
    topTitle.replace(/\s+/g, "_")
  )}`;

  try {
    const summaryRes = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
        topTitle
      )}`,
      {
        headers: { "User-Agent": "AetherAI-Platform/1.0" },
        signal: AbortSignal.timeout(6_000),
      }
    );
    if (summaryRes.ok) {
      const summaryData = (await summaryRes.json()) as {
        extract?: string;
        content_urls?: { desktop?: { page?: string } };
      };
      topSummary = summaryData.extract;
      topUrl = summaryData.content_urls?.desktop?.page ?? topUrl;
    }
  } catch {
    // Keep search snippets if summary call times out
  }

  const cleanHits = hits.map((h) => ({
    title: h.title,
    snippet: h.snippet.replace(/<[^>]+>/g, ""),
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(
      h.title.replace(/\s+/g, "_")
    )}`,
  }));

  return {
    source: "Live Web Lookup (Real Internet Request)",
    query,
    found: true,
    topResult: {
      title: topTitle,
      url: topUrl,
      summary: topSummary ?? cleanHits[0]?.snippet,
    },
    results: cleanHits,
  };
}

export async function executePlatformTool(
  slug: string,
  rawInput: Record<string, unknown>,
  config: ToolConfigMap = {}
): Promise<ToolExecutionResult> {
  const startedAt = Date.now();

  try {
    switch (slug) {
      case "calculator": {
        const expression = String(rawInput.expression ?? "").trim();
        if (!expression) {
          return {
            ok: false,
            slug,
            error: "Missing 'expression' string input.",
            latencyMs: Date.now() - startedAt,
          };
        }
        const rawResult = evaluateMathExpression(expression);
        const precision = Math.min(
          Math.max(Number(config.precision ?? 4), 0),
          10
        );
        const rounded = Number(rawResult.toFixed(precision));
        return {
          ok: true,
          slug,
          output: {
            expression,
            result: rounded,
            precision,
          },
          latencyMs: Math.max(1, Date.now() - startedAt),
        };
      }

      case "order_status": {
        const orderId = String(rawInput.orderId ?? "").trim().toUpperCase();
        const email = String(rawInput.customerEmail ?? "").trim().toLowerCase();
        const includeTracking = config.includeTracking !== false;

        let matches = MOCK_ORDERS;
        if (orderId && orderId !== "ALL") {
          matches = matches.filter((o) => o.orderId === orderId);
        } else if (email) {
          matches = matches.filter((o) => o.customerEmail === email);
        }

        const formatted = matches.map((o) => ({
          orderId: o.orderId,
          customerEmail: o.customerEmail,
          route: o.route,
          status: o.status,
          eta: o.eta,
          amount: o.amountFormatted,
          amountValue: o.amountValue,
          currency: o.currency,
          items: o.items,
          ...(includeTracking
            ? { carrier: o.carrier, trackingNumber: o.trackingNumber }
            : {}),
        }));

        if (formatted.length === 0) {
          return {
            ok: true,
            slug,
            output: {
              found: false,
              query: orderId || email,
              availableSampleIds: MOCK_ORDERS.map((o) => o.orderId),
            },
            latencyMs: Math.max(2, Date.now() - startedAt),
          };
        }

        return {
          ok: true,
          slug,
          output: {
            found: true,
            count: formatted.length,
            orders: formatted,
            source: "Demo Fulfillment Dataset (India & Dubai)",
          },
          latencyMs: Math.max(2, Date.now() - startedAt),
        };
      }

      case "ticket_lookup": {
        const ticketId = String(rawInput.ticketId ?? "").trim().toUpperCase();
        const priority = String(
          rawInput.priority ?? config.defaultPriorityFilter ?? ""
        )
          .trim()
          .toLowerCase();
        const status = String(rawInput.status ?? "").trim().toLowerCase();

        let matches = MOCK_TICKETS;
        if (ticketId) {
          matches = matches.filter((t) => t.ticketId === ticketId);
        }
        if (priority && priority !== "all") {
          matches = matches.filter((t) => t.priority === priority);
        }
        if (status && status !== "all") {
          matches = matches.filter((t) => t.status === status);
        }

        return {
          ok: true,
          slug,
          output: {
            found: matches.length > 0,
            count: matches.length,
            tickets: matches,
            source: "Demo Support Queue (India & Dubai)",
          },
          latencyMs: Math.max(2, Date.now() - startedAt),
        };
      }

      case "datetime_sla": {
        const dateStr = String(rawInput.date ?? "").trim();
        const timezone = String(
          rawInput.timezone ?? config.defaultTimezone ?? "Asia/Kolkata"
        ).trim();
        const businessDays = Number(rawInput.businessDays ?? 3);

        const baseDate =
          !dateStr || dateStr.toLowerCase() === "now"
            ? new Date()
            : new Date(dateStr);

        if (Number.isNaN(baseDate.getTime())) {
          return {
            ok: false,
            slug,
            error: `Invalid date input "${dateStr}". Use ISO format like 2026-12-27T10:00:00Z or "now".`,
            latencyMs: Date.now() - startedAt,
          };
        }

        const slaDue = addBusinessDays(baseDate, businessDays);
        let formattedLocal: string;
        let formattedDue: string;
        try {
          const fmt = new Intl.DateTimeFormat("en-IN", {
            timeZone: timezone,
            dateStyle: "medium",
            timeStyle: "short",
          });
          formattedLocal = fmt.format(baseDate);
          formattedDue = fmt.format(slaDue);
        } catch {
          return {
            ok: false,
            slug,
            error: `Unsupported timezone "${timezone}". Try Asia/Kolkata, Asia/Dubai, UTC, Europe/London, or America/New_York.`,
            latencyMs: Date.now() - startedAt,
          };
        }

        return {
          ok: true,
          slug,
          output: {
            inputUtc: baseDate.toISOString(),
            timezone,
            localFormatted: formattedLocal,
            businessDaysAdded: businessDays,
            slaDueUtc: slaDue.toISOString(),
            slaDueLocal: formattedDue,
          },
          latencyMs: Math.max(1, Date.now() - startedAt),
        };
      }

      case "web_search": {
        const query = String(rawInput.query ?? "").trim();
        if (!query) {
          return {
            ok: false,
            slug,
            error: "Provide a non-empty 'query' string to search.",
            latencyMs: Date.now() - startedAt,
          };
        }
        const limit = Math.min(
          Math.max(Number(rawInput.limit ?? config.maxResults ?? 3), 1),
          5
        );
        const output = await runLiveWebSearch(query, limit);
        return {
          ok: true,
          slug,
          output,
          latencyMs: Math.max(1, Date.now() - startedAt),
        };
      }

      case "json_validator": {
        const rawJson = rawInput.jsonString ?? rawInput.json;
        let parsed: unknown;
        if (typeof rawJson === "string") {
          try {
            parsed = JSON.parse(rawJson);
          } catch (err) {
            return {
              ok: true,
              slug,
              output: {
                valid: false,
                syntaxError:
                  err instanceof Error ? err.message : "Invalid JSON syntax.",
              },
              latencyMs: Math.max(1, Date.now() - startedAt),
            };
          }
        } else if (rawJson && typeof rawJson === "object") {
          parsed = rawJson;
        } else {
          return {
            ok: false,
            slug,
            error: "Provide 'jsonString' (string) or 'json' (object).",
            latencyMs: Date.now() - startedAt,
          };
        }

        const requiredKeysRaw = rawInput.requiredKeys;
        const requiredKeys = Array.isArray(requiredKeysRaw)
          ? requiredKeysRaw.map(String)
          : typeof requiredKeysRaw === "string"
            ? requiredKeysRaw
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean)
            : [];

        const topKeys =
          parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? Object.keys(parsed as Record<string, unknown>)
            : [];
        const missingKeys = requiredKeys.filter((k) => !topKeys.includes(k));

        return {
          ok: true,
          slug,
          output: {
            valid: missingKeys.length === 0,
            syntaxValid: true,
            type: Array.isArray(parsed) ? "array" : typeof parsed,
            topLevelKeys: topKeys,
            missingRequiredKeys: missingKeys,
            nestingDepth: computeObjectDepth(parsed),
          },
          latencyMs: Math.max(1, Date.now() - startedAt),
        };
      }

      case "log_extractor": {
        const logText = String(rawInput.logText ?? "").trim();
        if (!logText) {
          return {
            ok: false,
            slug,
            error: "Provide 'logText' string to analyze.",
            latencyMs: Date.now() - startedAt,
          };
        }

        const severities = Array.from(
          new Set(
            (
              logText.match(
                /\b(?:CRIT|CRITICAL|ERROR|ERR|WARN|WARNING|FATAL)\b|\[(?:core:)?error\]/gi
              ) ?? []
            ).map((s) => s.toUpperCase())
          )
        );
        const httpCodes = Array.from(
          new Set(
            logText.match(
              /\b(?:HTTP\s*)?[45]\d{2}\b|\b[A-Z]{2,}(?:_[A-Z0-9]{2,})+\b|\bAH\d{5}\b|\bConnectionTimedOut\b|\bTLSv1\.[0-3]\b/g
            ) ?? []
          )
        );
        const ips = Array.from(
          new Set(logText.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) ?? [])
        );
        const emails = Array.from(
          new Set(
            logText.match(
              /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g
            ) ?? []
          )
        );
        const refs = Array.from(
          new Set(
            logText.match(
              /\b(?:(?:ORD|TKT)-\d+|(?:job|tx|evt|inv|req|usr|sess)_[a-z0-9]+)\b/gi
            ) ?? []
          )
        );

        return {
          ok: true,
          slug,
          output: {
            lineCount: logText.split(/\r?\n/).length,
            severities,
            errorSignatures: httpCodes,
            ipAddresses: ips,
            emails,
            entityReferences: refs,
          },
          latencyMs: Math.max(1, Date.now() - startedAt),
        };
      }

      case "text_metrics": {
        const text = String(rawInput.text ?? "");
        if (!text.trim()) {
          return {
            ok: false,
            slug,
            error: "Provide a non-empty 'text' string.",
            latencyMs: Date.now() - startedAt,
          };
        }
        const charsPerToken = Math.min(
          Math.max(Number(config.charsPerToken ?? 4), 2),
          8
        );
        const words = text.trim().split(/\s+/).filter(Boolean).length;
        const lines = text.split(/\r?\n/).length;
        const estimatedTokens = Math.ceil(text.length / charsPerToken);
        const readingTimeSeconds = Math.max(1, Math.ceil((words / 200) * 60));

        return {
          ok: true,
          slug,
          output: {
            characters: text.length,
            words,
            lines,
            estimatedTokens,
            charsPerToken,
            readingTimeSeconds,
          },
          latencyMs: Math.max(1, Date.now() - startedAt),
        };
      }

      case "webhook_formatter": {
        const event = String(rawInput.event ?? "").trim();
        const source = String(
          rawInput.source ?? config.defaultSource ?? "aether-india-ops"
        ).trim();
        const payload = rawInput.payload;

        if (!event) {
          return {
            ok: false,
            slug,
            error: "Provide an 'event' name (e.g. order.dispatched).",
            latencyMs: Date.now() - startedAt,
          };
        }
        if (!payload || typeof payload !== "object") {
          return {
            ok: false,
            slug,
            error: "Provide a JSON object for 'payload'.",
            latencyMs: Date.now() - startedAt,
          };
        }

        const envelope = {
          id: `evt_${Date.now().toString(36)}`,
          event,
          source,
          createdAt: new Date().toISOString(),
          data: payload,
        };
        const serialized = JSON.stringify(envelope);

        return {
          ok: true,
          slug,
          output: {
            deliveryPreview:
              "Simulated Dry-Run (no external HTTP request sent)",
            headers: {
              "Content-Type": "application/json",
              "X-Aether-Event": event,
              "X-Aether-Payload-Bytes": serialized.length,
            },
            envelope,
          },
          latencyMs: Math.max(1, Date.now() - startedAt),
        };
      }

      default:
        return {
          ok: false,
          slug,
          error: `Unknown tool engine "${slug}".`,
          latencyMs: Date.now() - startedAt,
        };
    }
  } catch (err) {
    return {
      ok: false,
      slug,
      error: err instanceof Error ? err.message : "Tool execution failed.",
      latencyMs: Date.now() - startedAt,
    };
  }
}
