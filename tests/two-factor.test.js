const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");

const h = require("./helpers");
const User = require("../src/modules/user/user.model");
const Otp = require("../src/modules/otp/otp.model");
const otpService = require("../src/modules/otp/otp.service");

const expireOtp = (userId, purpose) =>
    Otp.updateOne(
        { user: userId, purpose },
        { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );

const wrongCode = (realCode) => (realCode === "000000" ? "111111" : "000000");

describe("Feature 2 - two-step verification (2FA)", () => {
    before(() => h.setup("twofactor"));
    after(() => h.teardown());

    describe("enable 2FA", () => {
        it("requires authentication", async () => {
            assert.equal((await h.request("POST", "/api/users/2fa/enable")).status, 401);
            assert.equal(
                (await h.request("POST", "/api/users/2fa/verify", { body: { otp: "123456" } })).status,
                401
            );
        });

        it("emails a 6 digit OTP, stores only its hash and does NOT enable 2FA yet", async () => {
            const user = await h.createUser("enable");
            const res = await h.request("POST", "/api/users/2fa/enable", { token: user.token });
            const mail = h.lastEmail(user.email, "Setup");

            assert.equal(res.status, 200);
            assert.match(mail.otp, /^\d{6}$/);
            assert.equal(JSON.stringify(res.body).includes(mail.otp), false, "OTP must not be in the response");

            const record = await Otp.findOne({ user: user.id, purpose: "enable_2fa" });

            assert.ok(record.codeHash);
            assert.notEqual(record.codeHash, mail.otp);
            assert.equal(JSON.stringify(record.toObject()).includes(mail.otp), false);
            assert.ok(record.expiresAt.getTime() > Date.now());
            assert.equal((await User.findById(user.id)).twoFactorEnabled, false);
        });

        it("rejects an incorrect OTP and keeps 2FA disabled", async () => {
            const user = await h.createUser("badotp");
            await h.request("POST", "/api/users/2fa/enable", { token: user.token });

            const res = await h.request("POST", "/api/users/2fa/verify", {
                token: user.token,
                body: { otp: wrongCode(h.lastEmail(user.email, "Setup").otp) }
            });

            assert.equal(res.status, 400);
            assert.equal((await User.findById(user.id)).twoFactorEnabled, false);
        });

        it("rejects malformed OTPs with 400 (validation)", async () => {
            const user = await h.createUser("malformed");
            const res = await h.request("POST", "/api/users/2fa/verify", {
                token: user.token,
                body: { otp: "12ab" }
            });

            assert.equal(res.status, 400);
        });

        it("rejects an expired OTP, and a newly requested OTP replaces the old one", async () => {
            const user = await h.createUser("expired");
            await h.request("POST", "/api/users/2fa/enable", { token: user.token });
            const oldCode = h.lastEmail(user.email, "Setup").otp;

            await expireOtp(user.id, "enable_2fa");

            const expired = await h.request("POST", "/api/users/2fa/verify", {
                token: user.token,
                body: { otp: oldCode }
            });
            assert.equal(expired.status, 400);

            await h.request("POST", "/api/users/2fa/enable", { token: user.token });
            const newCode = h.lastEmail(user.email, "Setup").otp;
            const ok = await h.request("POST", "/api/users/2fa/verify", {
                token: user.token,
                body: { otp: newCode }
            });

            assert.equal(ok.status, 200);
            assert.equal(ok.body.user.twoFactorEnabled, true);
        });

        it("enables 2FA after a successful verification, and the OTP cannot be reused", async () => {
            const user = await h.createUser("success");
            await h.request("POST", "/api/users/2fa/enable", { token: user.token });
            const code = h.lastEmail(user.email, "Setup").otp;

            const ok = await h.request("POST", "/api/users/2fa/verify", {
                token: user.token,
                body: { otp: code }
            });

            assert.equal(ok.status, 200);
            assert.equal(ok.body.user.password, undefined);
            assert.equal((await User.findById(user.id)).twoFactorEnabled, true);
            assert.equal(await Otp.countDocuments({ user: user.id, purpose: "enable_2fa" }), 0);

            // replay with 2FA still switched on
            const replay = await h.request("POST", "/api/users/2fa/verify", {
                token: user.token,
                body: { otp: code }
            });
            assert.ok([400, 409].includes(replay.status));

            // replay even after 2FA is switched off again: the code is gone
            await User.updateOne({ _id: user.id }, { $set: { twoFactorEnabled: false } });
            const replay2 = await h.request("POST", "/api/users/2fa/verify", {
                token: user.token,
                body: { otp: code }
            });
            assert.equal(replay2.status, 400);
            assert.equal((await User.findById(user.id)).twoFactorEnabled, false);
        });

        it("limits verification attempts (5), then even the right code is refused", async () => {
            const user = await h.createUser("attempts");
            await h.request("POST", "/api/users/2fa/enable", { token: user.token });
            const code = h.lastEmail(user.email, "Setup").otp;
            const bad = wrongCode(code);

            const statuses = [];
            for (let i = 0; i < 5; i++) {
                statuses.push(
                    (await h.request("POST", "/api/users/2fa/verify", { token: user.token, body: { otp: bad } })).status
                );
            }

            assert.deepEqual(statuses, [400, 400, 400, 400, 429]);

            const right = await h.request("POST", "/api/users/2fa/verify", {
                token: user.token,
                body: { otp: code }
            });

            assert.equal(right.status, 400);
            assert.equal((await User.findById(user.id)).twoFactorEnabled, false);
        });

        it("refuses to start enabling when 2FA is already enabled", async () => {
            const user = await h.createUser("already");
            await h.enableTwoFactor(user);

            const res = await h.request("POST", "/api/users/2fa/enable", { token: user.token });

            assert.equal(res.status, 409);
        });
    });

    describe("login", () => {
        it("with 2FA disabled returns the token immediately", async () => {
            const user = await h.createUser("plain");
            const res = await h.login(user);

            assert.equal(res.status, 200);
            assert.ok(res.body.token);
            assert.equal(res.body.requiresOtp, undefined);
        });

        it("with 2FA enabled returns NO token, sends a login OTP and requires confirmation", async () => {
            const user = await h.createUser("twofa");
            await h.enableTwoFactor(user);
            const mailsBefore = h.emailCount(user.email);

            const res = await h.login(user);

            assert.equal(res.status, 200);
            assert.equal(res.body.requiresOtp, true);
            assert.ok(res.body.challengeId);
            assert.equal(res.body.token, undefined);
            assert.equal(res.body.user, undefined);
            assert.equal(h.emailCount(user.email), mailsBefore + 1);

            const mail = h.lastEmail(user.email, "Login");
            assert.match(mail.otp, /^\d{6}$/);
            assert.equal(JSON.stringify(res.body).includes(mail.otp), false);
        });

        it("a wrong password with 2FA enabled sends no OTP and counts as a failed attempt", async () => {
            const user = await h.createUser("twofabad");
            await h.enableTwoFactor(user);
            const mailsBefore = h.emailCount(user.email);

            const res = await h.login(user, "bad-password");

            assert.equal(res.status, 401);
            assert.equal(h.emailCount(user.email), mailsBefore);
            assert.equal((await User.findById(user.id)).failedLoginAttempts, 1);
        });

        it("a locked account with 2FA enabled gets no OTP either", async () => {
            const user = await h.createUser("twofalock");
            await h.enableTwoFactor(user);
            for (let i = 0; i < 5; i++) await h.login(user, "bad-password");
            const mailsBefore = h.emailCount(user.email);

            const res = await h.login(user);

            assert.equal(res.status, 423);
            assert.equal(h.emailCount(user.email), mailsBefore);
        });
    });

    describe("login confirmation", () => {
        const startLogin = async (label) => {
            const user = await h.createUser(label);
            await h.enableTwoFactor(user);
            const res = await h.login(user);

            return { user, challengeId: res.body.challengeId, code: h.lastEmail(user.email, "Login").otp };
        };

        const confirm = (challengeId, otp) =>
            h.request("POST", "/api/users/login/confirm", { body: { challengeId, otp } });

        it("issues the token only after the correct OTP, and the token works", async () => {
            const { user, challengeId, code } = await startLogin("confirm");
            const res = await confirm(challengeId, code);

            assert.equal(res.status, 200);
            assert.ok(res.body.token);
            assert.equal(res.body.user.email, user.email);

            const profile = await h.request("GET", "/api/users/profile", { token: res.body.token });
            assert.equal(profile.status, 200);
            assert.equal(profile.body.user.email, user.email);
        });

        it("rejects an incorrect OTP (no token) and an unknown challenge", async () => {
            const { challengeId, code } = await startLogin("confirmbad");
            const bad = await confirm(challengeId, wrongCode(code));
            const unknown = await confirm("x".repeat(32), code);

            assert.equal(bad.status, 400);
            assert.equal(bad.body.token, undefined);
            assert.equal(unknown.status, 400);
        });

        it("rejects an expired login OTP", async () => {
            const { user, challengeId, code } = await startLogin("confirmexp");
            await expireOtp(user.id, "login_2fa");

            const res = await confirm(challengeId, code);

            assert.equal(res.status, 400);
            assert.equal(res.body.token, undefined);
        });

        it("a login OTP cannot be reused", async () => {
            const { challengeId, code } = await startLogin("confirmreuse");

            assert.equal((await confirm(challengeId, code)).status, 200);

            const replay = await confirm(challengeId, code);
            assert.equal(replay.status, 400);
            assert.equal(replay.body.token, undefined);
        });

        it("limits confirmation attempts per challenge (5)", async () => {
            const { challengeId, code } = await startLogin("confirmattempts");
            const bad = wrongCode(code);
            const statuses = [];

            for (let i = 0; i < 5; i++) statuses.push((await confirm(challengeId, bad)).status);

            assert.deepEqual(statuses, [400, 400, 400, 400, 429]);
            assert.equal((await confirm(challengeId, code)).status, 400);
        });

        it("a new login replaces the previous challenge", async () => {
            const { user, challengeId, code } = await startLogin("confirmnew");
            const second = await h.login(user);
            const newCode = h.lastEmail(user.email, "Login").otp;

            assert.notEqual(second.body.challengeId, challengeId);
            assert.equal((await confirm(challengeId, code)).status, 400);
            assert.equal((await confirm(second.body.challengeId, newCode)).status, 200);
        });

        it("validates the request body", async () => {
            assert.equal((await confirm("short", "123456")).status, 400);
            assert.equal((await confirm("y".repeat(32), "abc")).status, 400);
        });
    });

    describe("OTP purposes cannot be mixed", () => {
        it("an ENABLE code (even with its challenge id) cannot complete a login", async () => {
            const user = await h.createUser("mixa");
            await h.request("POST", "/api/users/2fa/enable", { token: user.token });
            const enableCode = h.lastEmail(user.email, "Setup").otp;
            const record = await Otp.findOne({ user: user.id, purpose: "enable_2fa" });

            const res = await h.request("POST", "/api/users/login/confirm", {
                body: { challengeId: record.challengeId, otp: enableCode }
            });

            assert.equal(res.status, 400);
            assert.equal(res.body.token, undefined);
        });

        it("a LOGIN code cannot be used to enable 2FA", async () => {
            const user = await h.createUser("mixb");
            await h.request("POST", "/api/users/2fa/enable", { token: user.token });

            // a login code exists for the same user (e.g. issued by the login flow)
            const { otp: loginCode } = await otpService.issueOtp(user.id, "login_2fa");

            const res = await h.request("POST", "/api/users/2fa/verify", {
                token: user.token,
                body: { otp: loginCode }
            });

            assert.equal(res.status, 400);
            assert.equal((await User.findById(user.id)).twoFactorEnabled, false);
        });

        it("codes are bound to the user (HMAC includes user id and purpose)", async () => {
            const { hashOtp } = require("../src/utils/hash");
            const a = hashOtp({ userId: "1", purpose: "enable_2fa", otp: "123456" });

            assert.notEqual(a, hashOtp({ userId: "2", purpose: "enable_2fa", otp: "123456" }));
            assert.notEqual(a, hashOtp({ userId: "1", purpose: "login_2fa", otp: "123456" }));
        });
    });
});
