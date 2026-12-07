import { describe, expect, it } from "vitest";
import { allowedPobOrigins, pobCorsHeaders, pobProxyResponse } from "./pobProxy";

function request(url: string, method = "GET", origin?: string): Request {
  const headers = new Headers();
  if (origin) headers.set("origin", origin);
  return new Request(url, { method, headers });
}

describe("pob proxy", () => {
  it("allows the GitHub Pages origin and refuses a different site", async () => {
    const allowed = allowedPobOrigins(undefined);
    expect(pobCorsHeaders("https://randomse.github.io", allowed)?.["access-control-allow-origin"]).toBe(
      "https://randomse.github.io",
    );
    const refused = await pobProxyResponse(
      request("https://worker.example/api/pob?id=h39OvmQdALGP", "GET", "https://evil.example"),
      allowed,
      async () => ({ status: 200, body: "should-not-run" }),
    );
    expect(refused.status).toBe(403);
    expect(refused.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("answers a preflight and a bad id without calling pobb.in", async () => {
    const allowed = allowedPobOrigins("https://custom.example");
    const preflight = await pobProxyResponse(
      request("https://worker.example/api/pob", "OPTIONS", "https://custom.example"),
      allowed,
    );
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-origin")).toBe("https://custom.example");

    const bad = await pobProxyResponse(
      request("https://worker.example/api/pob?id=bad-id", "GET", "http://localhost:5173"),
      allowed,
    );
    expect(bad.status).toBe(400);
    expect(await bad.text()).toBe("Bad link.");
    expect(bad.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
  });

  it("returns the upstream body for an allowed origin", async () => {
    const response = await pobProxyResponse(
      request("https://worker.example/api/pob?id=h39OvmQdALGP&user=SomeUser", "GET", "https://randomse.github.io"),
      allowedPobOrigins(undefined),
      async (id, user) => ({ status: 200, body: `${user ?? ""}:${id}` }),
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("SomeUser:h39OvmQdALGP");
  });
});
