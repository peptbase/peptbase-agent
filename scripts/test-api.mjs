import { readFile } from "node:fs/promises";

const BASE_URLS = ["http://localhost:3000", "http://127.0.0.1:3000"];

const tests = [
  {
    name: "A. Health endpoint",
    run: async () => {
      const { status, body } = await request("GET", "/api/health");
      assert(status === 200, `expected status 200, got ${status}`);
      assert(body.status === "ok", "expected body.status to be ok");
      assert(body.service === "peptbase-agent", "expected service to be peptbase-agent");
      assert(body.data_source, "expected data_source status");
    },
  },
  {
    name: "B. Peptide profile endpoint",
    run: async () => {
      const { status, body } = await request("GET", "/api/peptide/bpc-157");
      assert(status === 200, `expected status 200, got ${status}`);
      assert(body.peptide, "expected peptide object");
      assert(String(body.peptide.name).includes("BPC"), "expected peptide name to include BPC");
      assert(body.disclaimer, "expected disclaimer");
    },
  },
  {
    name: "C. Unknown peptide endpoint",
    run: async () => {
      const { status, body } = await request("GET", "/api/peptide/unknown-peptide");
      assert(status === 404 || body.error, `expected status 404 or error, got ${status}`);
      assert(body.disclaimer, "expected disclaimer");
    },
  },
  {
    name: "D. Agent local mode",
    run: async () => {
      const { status, body } = await request("POST", "/api/agent", {
        question: "What is the mechanism of BPC-157?",
        mode: "research",
        provider: "local",
      });
      assert(status === 200, `expected status 200, got ${status}`);
      assert(body.agent === "PeptBase Analyst", "expected PeptBase Analyst agent");
      assert(body.answer, "expected answer");
      assert(body.disclaimer, "expected disclaimer");
      assert(
        Array.isArray(body.matched_peptides) &&
          body.matched_peptides.some((name) => String(name).includes("BPC")),
        "expected matched_peptides to include BPC-157",
      );
    },
  },
  {
    name: "E. Agent no-match",
    run: async () => {
      const { status, body } = await request("POST", "/api/agent", {
        question: "Tell me about unknown peptide ABC",
        mode: "quick",
        provider: "local",
      });
      assert(status === 200, `expected status 200, got ${status}`);
      assert(body.answer, "expected answer");
      assert(body.disclaimer, "expected disclaimer");
      assert(Array.isArray(body.limitations), "expected limitations array");
    },
  },
  {
    name: "F. Agent invalid input",
    run: async () => {
      const { status, body } = await request("POST", "/api/agent", {
        question: "",
        provider: "local",
      });
      assert(status === 400, `expected status 400, got ${status}`);
      assert(body.error, "expected error");
      assert(body.disclaimer, "expected disclaimer");
    },
  },
  {
    name: "G. Compare local mode",
    run: async () => {
      const { status, body } = await request("POST", "/api/compare", {
        peptides: ["bpc-157", "tb-500"],
        mode: "research",
        provider: "local",
      });
      assert(status === 200, `expected status 200, got ${status}`);
      assert(body.query_type === "peptide_comparison", "expected peptide_comparison");
      assert(Array.isArray(body.comparison_table), "expected comparison_table array");
      assert(body.disclaimer, "expected disclaimer");
    },
  },
  {
    name: "H. Compare invalid input",
    run: async () => {
      const { status, body } = await request("POST", "/api/compare", {
        peptides: ["bpc-157"],
        provider: "local",
      });
      assert(status === 400, `expected status 400, got ${status}`);
      assert(body.error, "expected error");
      assert(body.disclaimer, "expected disclaimer");
    },
  },
  {
    name: "I. Protocol local mode",
    run: async () => {
      const { status, body } = await request("POST", "/api/protocol", {
        goal: "recovery",
        risk_level: "conservative",
        mode: "research",
        provider: "local",
      });
      assert(status === 200, `expected status 200, got ${status}`);
      assert(body.query_type === "protocol_builder", "expected protocol_builder");
      assert(Array.isArray(body.stack), "expected stack array");
      assert(body.disclaimer, "expected disclaimer");
    },
  },
  {
    name: "J. Protocol invalid goal",
    run: async () => {
      const { status, body } = await request("POST", "/api/protocol", {
        goal: "muscle_gain",
        risk_level: "balanced",
        provider: "local",
      });
      assert(status === 400, `expected status 400, got ${status}`);
      assert(body.error, "expected error");
      assert(body.disclaimer, "expected disclaimer");
      assert(Array.isArray(body.allowed_goals), "expected allowed_goals array");
    },
  },
  {
    name: "K. Invalid wallet challenge request",
    run: async () => {
      const { status, body } = await request("POST", "/api/auth/challenge", {
        wallet_address: "invalid",
      });
      assert(status === 400, `expected status 400, got ${status}`);
      assert(body.error, "expected error");
      assert(body.disclaimer, "expected disclaimer");
    },
  },
  {
    name: "L. Valid-looking wallet challenge request",
    run: async () => {
      const { status, body } = await request("POST", "/api/auth/challenge", {
        wallet_address: "11111111111111111111111111111111",
      });
      assert(status === 200, `expected status 200, got ${status}`);
      assert(body.nonce, "expected nonce");
      assert(
        typeof body.message === "string" && body.message.includes("Sign in to PeptBase"),
        "expected challenge message",
      );
      assert(body.expires_at, "expected expires_at");
      assert(body.disclaimer, "expected disclaimer");
    },
  },
  {
    name: "M. Verify wallet with invalid signature",
    run: async () => {
      const challenge = await request("POST", "/api/auth/challenge", {
        wallet_address: "11111111111111111111111111111111",
      });
      assert(challenge.status === 200, `expected challenge status 200, got ${challenge.status}`);

      const { status, body } = await request("POST", "/api/auth/verify-wallet", {
        wallet_address: "11111111111111111111111111111111",
        message: challenge.body.message,
        signature: "invalid_signature",
      });
      assert(status === 401, `expected status 401, got ${status}`);
      assert(body.verified === false, "expected verified false");
      assert(body.disclaimer, "expected disclaimer");
    },
  },
  {
    name: "N. Copilot provider fallback test",
    run: async () => {
      const { status, body } = await request("POST", "/api/agent", {
        question: "What is the mechanism of BPC-157?",
        mode: "research",
        provider: "copilot",
      });
      assert(status === 200, `expected status 200, got ${status}`);
      assert(body.agent === "PeptBase Analyst", "expected PeptBase Analyst agent");
      assert(body.answer, "expected answer");
      assert(body.disclaimer, "expected disclaimer");
    },
  },
  {
    name: "O. OpenClaw manifest JSON validity",
    run: async () => {
      const plugin = JSON.parse(await readFile("openclaw.plugin.json", "utf8"));
      const tool = JSON.parse(await readFile("openclaw.tool.json", "utf8"));
      assert(plugin.name, "expected plugin name");
      assert(
        Array.isArray(plugin.openclaw?.contracts?.tools),
        "expected openclaw.contracts.tools array",
      );
      assert(Array.isArray(tool.tools), "expected tool tools array");
    },
  },
];

await runTests(tests);

async function request(method, path, body, headers = {}) {
  let lastError;

  for (const baseUrl of BASE_URLS) {
    try {
      return await requestFromBaseUrl(baseUrl, method, path, body, headers);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("fetch failed");
}

async function requestFromBaseUrl(baseUrl, method, path, body, headers = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await response.text();
    const parsedBody = text ? JSON.parse(text) : {};

    return {
      status: response.status,
      body: parsedBody,
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function runTests(testCases) {
  let passed = 0;
  let failed = 0;

  for (const test of testCases) {
    try {
      await test.run();
      passed += 1;
      console.log(`PASS ${test.name}`);
    } catch (error) {
      failed += 1;
      console.error(`FAIL ${test.name}`);
      console.error(`     ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  console.log("");
  console.log(`Total passed: ${passed}`);
  console.log(`Total failed: ${failed}`);

  if (failed > 0) {
    process.exit(1);
  }
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}
