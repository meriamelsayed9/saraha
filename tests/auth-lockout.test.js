const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");

const h = require("./helpers");
const User = require("../src/modules/user/user.model");

describe("Feature 1 - login security / account locking", () => {
    before(() => h.setup("lockout"));
    after(() => h.teardown());

    const expireLock = (userId) =>
        User.updateOne({ _id: userId }, { $set: { lockUntil: new Date(Date.now() - 1000) } });

    it("successful login returns a token and hides password / lock fields", async () => {
        const user = await h.createUser("ok");
        const res = await h.login(user);

        assert.equal(res.status, 200);
        assert.ok(res.body.token);
        assert.equal(res.body.user.email, user.email);
        assert.equal(res.body.user.password, undefined);
        assert.equal(res.body.user.failedLoginAttempts, undefined);
        assert.equal(res.body.user.lockUntil, undefined);
    });

    it("incorrect password returns 401 and an unknown email returns the same response", async () => {
        const user = await h.createUser("wrong");
        const wrong = await h.login(user, "not-the-password");
        const unknown = await h.request("POST", "/api/users/login", {
            body: { email: "nobody@test.com", password: "whatever1" }
        });

        assert.equal(wrong.status, 401);
        assert.equal(unknown.status, 401);
        assert.deepEqual(wrong.body, unknown.body);
        assert.equal(wrong.body.token, undefined);
    });

    it("locks the account for 5 minutes after 5 consecutive failures", async () => {
        const user = await h.createUser("lock");

        for (let i = 1; i <= 4; i++) {
            const res = await h.login(user, "bad-password");
            assert.equal(res.status, 401, `attempt ${i}`);
        }

        const fifth = await h.login(user, "bad-password");
        assert.equal(fifth.status, 423);
        assert.ok(fifth.body.retryAfterSeconds > 290 && fifth.body.retryAfterSeconds <= 300);
        assert.equal(fifth.headers.get("retry-after"), String(fifth.body.retryAfterSeconds));

        const stored = await User.findById(user.id);
        const lockedForMs = stored.lockUntil.getTime() - Date.now();

        assert.equal(stored.failedLoginAttempts, 5);
        assert.ok(lockedForMs > 4.9 * 60 * 1000 && lockedForMs <= 5 * 60 * 1000);
    });

    it("rejects the CORRECT password during the lock period and does not extend the lock", async () => {
        const user = await h.createUser("locked");

        for (let i = 0; i < 5; i++) await h.login(user, "bad-password");

        const before = (await User.findById(user.id)).lockUntil.getTime();

        const correct = await h.login(user);
        const wrongAgain = await h.login(user, "bad-password");
        const after = await User.findById(user.id);

        assert.equal(correct.status, 423);
        assert.equal(correct.body.token, undefined);
        assert.equal(wrongAgain.status, 423);
        assert.equal(after.lockUntil.getTime(), before, "lock must not be extended by more attempts");
        assert.equal(after.failedLoginAttempts, 5);
    });

    it("allows login again once the lock has expired and resets the counters", async () => {
        const user = await h.createUser("expire");

        for (let i = 0; i < 5; i++) await h.login(user, "bad-password");
        assert.equal((await h.login(user)).status, 423);

        await expireLock(user.id); // simulates 5 minutes passing

        const res = await h.login(user);
        const stored = await User.findById(user.id);

        assert.equal(res.status, 200);
        assert.ok(res.body.token);
        assert.equal(stored.failedLoginAttempts, 0);
        assert.equal(stored.lockUntil, null);
    });

    it("an expired lock restarts the failed-attempt counter from zero", async () => {
        const user = await h.createUser("restart");

        for (let i = 0; i < 5; i++) await h.login(user, "bad-password");
        await expireLock(user.id);

        const res = await h.login(user, "bad-password");
        const stored = await User.findById(user.id);

        assert.equal(res.status, 401);
        assert.equal(stored.failedLoginAttempts, 1);
        assert.equal(stored.lockUntil, null);
    });

    it("failed attempts are reset after a successful password validation", async () => {
        const user = await h.createUser("reset");

        for (let i = 0; i < 4; i++) await h.login(user, "bad-password");
        assert.equal((await User.findById(user.id)).failedLoginAttempts, 4);

        assert.equal((await h.login(user)).status, 200);
        assert.equal((await User.findById(user.id)).failedLoginAttempts, 0);

        // 4 more failures are NOT enough to lock (they would have been 8 in total)
        for (let i = 0; i < 4; i++) {
            assert.equal((await h.login(user, "bad-password")).status, 401);
        }

        assert.equal((await h.login(user)).status, 200);
    });

    it("cannot be bypassed with concurrent requests (only 5 guesses are ever counted)", async () => {
        const user = await h.createUser("race");

        const results = await Promise.all(
            Array.from({ length: 30 }, () => h.login(user, "bad-password"))
        );

        const unauthorized = results.filter((r) => r.status === 401).length;
        const locked = results.filter((r) => r.status === 423).length;
        const stored = await User.findById(user.id);

        assert.equal(unauthorized, 4);
        assert.equal(locked, 26);
        assert.equal(stored.failedLoginAttempts, 5);
        assert.ok(stored.lockUntil.getTime() > Date.now());
    });

    it("an unconfirmed email is still rejected after a correct password (existing behaviour)", async () => {
        const email = "unconfirmed@test.com";

        await h.request("POST", "/api/users/signup", {
            body: { username: "unconf", email, password: h.DEFAULT_PASSWORD, gender: "female", DOB: "2000-01-01" }
        });

        const res = await h.login({ email }, h.DEFAULT_PASSWORD);

        assert.equal(res.status, 403);
    });
});
