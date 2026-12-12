/** Regression: the original endpoints must keep working. */
const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");

const h = require("./helpers");

describe("existing functionality still works", () => {
    before(() => h.setup("existing"));
    after(() => h.teardown());

    it("signup -> verify email -> login", async () => {
        const email = "legacy@test.com";
        const signup = await h.request("POST", "/api/users/signup", {
            body: { username: "legacy", email, password: "Passw0rd!x", gender: "male", DOB: "1999-05-05" }
        });

        assert.equal(signup.status, 201);
        assert.equal(signup.body.user.password, undefined, "password hash must not be returned");
        assert.equal(signup.body.user.confirmEmail, false);

        const dup = await h.request("POST", "/api/users/signup", {
            body: { username: "legacy", email, password: "Passw0rd!x", gender: "male", DOB: "1999-05-05" }
        });
        assert.equal(dup.status, 409);

        const wrong = await h.request("POST", "/api/users/verify-email", { body: { email, otp: "000000" } });
        assert.equal(wrong.status, 400);

        const resend = await h.request("POST", "/api/users/resend-otp", { body: { email } });
        assert.equal(resend.status, 200);

        const verify = await h.request("POST", "/api/users/verify-email", {
            body: { email, otp: h.lastEmail(email).otp }
        });
        assert.equal(verify.status, 200);
        assert.equal(verify.body.user.confirmEmail, true);

        const login = await h.request("POST", "/api/users/login", { body: { email, password: "Passw0rd!x" } });
        assert.equal(login.status, 200);
        assert.ok(login.body.token);
        assert.equal(login.body.user.twoFactorEnabled, false);
    });

    it("signup / login validation errors are 400", async () => {
        assert.equal((await h.request("POST", "/api/users/signup", { body: { email: "x" } })).status, 400);
        assert.equal((await h.request("POST", "/api/users/login", { body: {} })).status, 400);
    });

    it("profile get / update / delete, and 401 without a token", async () => {
        const user = await h.createUser("profile");

        assert.equal((await h.request("GET", "/api/users/profile")).status, 401);

        const get = await h.request("GET", "/api/users/profile", { token: user.token });
        assert.equal(get.status, 200);
        assert.equal(get.body.user.password, undefined);

        const patch = await h.request("PATCH", "/api/users/profile", { token: user.token, body: { username: "renamed" } });
        assert.equal(patch.status, 200);
        assert.equal(patch.body.user.username, "renamed");

        const del = await h.request("DELETE", "/api/users/profile", { token: user.token });
        assert.equal(del.status, 200);

        const afterDelete = await h.login(user);
        assert.equal(afterDelete.status, 401);
    });

    it("message flow: send -> list (anonymous) -> delete", async () => {
        const a = await h.createUser("msga");
        const b = await h.createUser("msgb");

        const sent = await h.request("POST", "/api/messages", {
            token: a.token,
            body: { content: "legacy message", receiverId: b.id }
        });
        assert.equal(sent.status, 201);

        const list = await h.request("GET", "/api/messages", { token: b.token });
        assert.equal(list.status, 200);
        assert.equal(list.body.messages.length, 1);
        assert.equal(list.body.messages[0].content, "legacy message");
        assert.equal(list.body.messages[0].sender, undefined);

        assert.equal((await h.request("DELETE", `/api/messages/${sent.body.data.id}`, { token: a.token })).status, 403);
        assert.equal((await h.request("DELETE", `/api/messages/${sent.body.data.id}`, { token: b.token })).status, 200);
        assert.equal((await h.request("DELETE", `/api/messages/${sent.body.data.id}`, { token: b.token })).status, 404);
        assert.equal((await h.request("DELETE", "/api/messages/not-an-id", { token: b.token })).status, 400);
    });

    it("malformed JSON returns 400", async () => {
        const res = await h.rawPost("/api/users/login", "{not json");
        assert.equal(res.status, 400);
    });
});
