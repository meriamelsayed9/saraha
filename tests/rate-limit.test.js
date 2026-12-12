// Must be set BEFORE the helpers (and the app) are loaded: limiters read env when created.
process.env.LOGIN_RATE_LIMIT_MAX = "3";
process.env.OTP_RATE_LIMIT_MAX = "2";

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");

const h = require("./helpers");

describe("rate limiting", () => {
    before(() => h.setup("ratelimit"));
    after(() => h.teardown());

    it("limits login requests per IP (429 after the limit)", async () => {
        const statuses = [];

        for (let i = 0; i < 5; i++) {
            const res = await h.request("POST", "/api/users/login", {
                body: { email: "nobody@test.com", password: "whatever1" }
            });
            statuses.push(res.status);
        }

        assert.deepEqual(statuses, [401, 401, 401, 429, 429]);
    });

    it("limits OTP endpoints per IP (429 after the limit)", async () => {
        const statuses = [];

        for (let i = 0; i < 4; i++) {
            const res = await h.request("POST", "/api/users/login/confirm", {
                body: { challengeId: "z".repeat(32), otp: "123456" }
            });
            statuses.push(res.status);
        }

        assert.deepEqual(statuses, [400, 400, 429, 429]);
    });
});
