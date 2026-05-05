const BASE_URLS = ["http://localhost:3000", "http://127.0.0.1:3000"];
const VALID_API_KEY = "test_secret_key";

const tests = [
  {
    name: "A. Health stays public",
    run: async () => {
      const { status } = await request("GET", "/api/health");
      assert(status === 200, `expected status 200, got ${status}`);
    },
  },
  {
    name: "B. Protected agent without API key",
    run: async () => {
      const { status, body } = await request("POST", "/api/agent", {
        question: "What is BPC-157?",
        provider: "local",
      });
      assert(status === 401, `expected status 401, got ${status}`);
      assert(body.error === "Unauthorized", "expected Unauthorized error");
      assert(body.disclaimer, "expected disclaimer");
    },
  },
  {
    name: "C. Protected agent with wrong API key",
    run: async () => {
      const { status, body } = await request(
        "POST",
        "/api/agent",
        {
          question: "What is BPC-157?",
          provider: "local",
        },
        {
          "x-peptbase-api-key": "wrong_key",
        },
      );
      assert(status === 401, `expected status 401, got ${status}`);
      assert(body.error === "Unauthorized", "expected Unauthorized error");
      assert(body.disclaimer, "expected disclaimer");
    },
  },
  {
    name: "D. Protected agent with valid API key",
    run: async () => {
      const { status, body } = await request(
        "POST",
        "/api/agent",
        {
          question: "What is BPC-157?",
          provider: "local",
        },
        apiKeyHeaders(),
      );
      assert(status === 200, `expected status 200, got ${status}`);
      assert(body.access_level === "admin", "expected admin access");
      assert(body.disclaimer, "expected disclaimer");
    },
  },
  {
    name: "E. Protected compare with valid API key",
    run: async () => {
      const { status, body } = await request(
        "POST",
        "/api/compare",
        {
          peptides: ["bpc-157", "tb-500"],
          provider: "local",
        },
        apiKeyHeaders(),
      );
      assert(status === 200, `expected status 200, got ${status}`);
      assert(body.access_level === "admin", "expected admin access");
      assert(body.disclaimer, "expected disclaimer");
    },
  },
  {
    name: "F. Protected protocol with valid API key",
    run: async () => {
      const { status, body } = await request(
        "POST",
        "/api/protocol",
        {
          goal: "recovery",
          risk_level: "conservative",
          provider: "local",
        },
        apiKeyHeaders(),
      );
      assert(status === 200, `expected status 200, got ${status}`);
      assert(body.access_level === "admin", "expected admin access");
      assert(body.disclaimer, "expected disclaimer");
    },
  },
  {
    name: "G. Protected peptide profile with valid API key",
    run: async () => {
      const { status, body } = await request(
        "GET",
        "/api/peptide/bpc-157",
        undefined,
        apiKeyHeaders(),
      );
      assert(status === 200, `expected status 200, got ${status}`);
      assert(body.access_level === "admin", "expected admin access");
      assert(body.peptide, "expected peptide object");
      assert(body.disclaimer, "expected disclaimer");
    },
  },
];

await runTests(tests);

function apiKeyHeaders() {
  return {
    "x-peptbase-api-key": VALID_API_KEY,
  };
}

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
