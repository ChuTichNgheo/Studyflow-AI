import { describe, expect, it, vi } from "vitest";
import { isResendConfigured, sendResendEmail } from "@/lib/email/resend";
import {
  escapeHtml,
  renderNotificationDigestEmail,
} from "@/lib/email/templates";

describe("Phase 9 Unit: Resend Email Digest Client & HTML Templates", () => {
  it("escapes XSS payloads in email title, body, workspaceName, and digestItems", () => {
    expect(escapeHtml(`<script>alert("xss")</script> & 'test'`)).toBe(
      "&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;test&#39;"
    );

    const rendered = renderNotificationDigestEmail({
      type: "morning_brief",
      title: `<b>Bản tin</b> <script>alert(1)</script>`,
      body: `Học bài "Giải tích" & ôn tập <img src=x onerror=alert(1)>`,
      url: "javascript:alert(1)",
      workspaceName: `WS <svg onload=alert(1)>`,
      recipientName: `Khoi <script>`,
      digestItems: [
        { label: `Task <script>bad()</script>`, meta: `09:00–10:00` },
      ],
    });

    expect(rendered.html).not.toContain("<script>");
    expect(rendered.html).not.toContain("<img src=x");
    expect(rendered.html).not.toContain("javascript:alert(1)");
    expect(rendered.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(rendered.html).toContain("&lt;script&gt;bad()&lt;/script&gt;");
    expect(rendered.text).toContain("Task <script>bad()</script>");
  });

  it("reports unconfigured gracefully without making network calls", async () => {
    expect(isResendConfigured("")).toBe(false);
    expect(isResendConfigured("short")).toBe(false);
    expect(isResendConfigured("re_test_1234567890")).toBe(true);

    const fetchSpy = vi.fn();
    const res = await sendResendEmail(
      {
        to: "student@example.com",
        subject: "Test",
        html: "<p>Hi</p>",
        text: "Hi",
      },
      { apiKey: "", fetchImpl: fetchSpy as unknown as typeof fetch }
    );

    expect(res.configured).toBe(false);
    expect(res.sent).toBe(false);
    expect(res.errorReason).toBe("RESEND_NOT_CONFIGURED");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("sends Resend REST request with Bearer token and Idempotency-Key header", async () => {
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "email_msg_123" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const res = await sendResendEmail(
      {
        to: "student@lhu.edu.vn",
        subject: "Bản tin sáng StudyFlow AI",
        html: "<p>Hello</p>",
        text: "Hello",
        idempotencyKey: "ws-1:morning:2026-12-01",
      },
      {
        apiKey: "re_live_mock_key_99999",
        fromEmail: "StudyFlow AI <noreply@studyflow.app>",
        fetchImpl: fetchSpy as unknown as typeof fetch,
      }
    );

    expect(res.configured).toBe(true);
    expect(res.sent).toBe(true);
    expect(res.providerMessageId).toBe("email_msg_123");
    expect(res.statusCode).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer re_live_mock_key_99999");
    expect(headers["Idempotency-Key"]).toBe("ws-1:morning:2026-12-01");
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.to).toEqual(["student@lhu.edu.vn"]);
    expect(body.from).toBe("StudyFlow AI <noreply@studyflow.app>");
  });

  it("handles Resend HTTP 429/500 errors without leaking API key", async () => {
    const secretKey = "re_secret_never_leak_77777";
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: "rate limited" }), { status: 429 })
    );

    const res = await sendResendEmail(
      {
        to: "student@lhu.edu.vn",
        subject: "Test",
        html: "<p>Test</p>",
        text: "Test",
      },
      {
        apiKey: secretKey,
        fetchImpl: fetchSpy as unknown as typeof fetch,
      }
    );

    expect(res.sent).toBe(false);
    expect(res.statusCode).toBe(429);
    expect(res.errorReason).toBe("RESEND_HTTP_429");
    expect(JSON.stringify(res)).not.toContain(secretKey);
  });
});
