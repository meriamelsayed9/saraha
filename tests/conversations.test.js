const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");

const h = require("./helpers");
const User = require("../src/modules/user/user.model");
const ConversationMessage = require("../src/modules/conversation/conversationMessage.model");

describe("Feature 4 - conversations and messaging", () => {
    let sender;
    let receiver;
    let outsider;
    let conversationId;
    let originMessageId;

    before(async () => {
        await h.setup("conversations");
        sender = await h.createUser("alice");
        receiver = await h.createUser("bob");
        outsider = await h.createUser("mallory");

        const sent = await h.request("POST", "/api/messages", {
            token: sender.token,
            body: { content: "secret admirer", receiverId: receiver.id }
        });
        originMessageId = sent.body.data.id;

        const request = await h.request("POST", `/api/messages/${originMessageId}/identity-requests`, {
            token: receiver.token
        });
        const accepted = await h.request(
            "PATCH",
            `/api/messages/identity-requests/${request.body.request.id}/accept`,
            { token: sender.token }
        );

        conversationId = accepted.body.conversation.id;
    });

    after(() => h.teardown());

    const send = (user, content, id = conversationId) =>
        h.request("POST", `/api/conversations/${id}/messages`, { token: user.token, body: { content } });

    const read = (user, query = "", id = conversationId) =>
        h.request("GET", `/api/conversations/${id}/messages${query}`, { token: user.token });

    it("a conversation exists after acceptance and both participants can list it", async () => {
        const forSender = await h.request("GET", "/api/conversations", { token: sender.token });
        const forReceiver = await h.request("GET", "/api/conversations", { token: receiver.token });

        for (const res of [forSender, forReceiver]) {
            assert.equal(res.status, 200);
            assert.equal(res.body.conversations.length, 1);
            assert.equal(res.body.conversations[0].id, conversationId);
            assert.equal(res.body.conversations[0].messageId, originMessageId);
            assert.deepEqual(
                res.body.conversations[0].participants.map((p) => p.id).sort(),
                [sender.id, receiver.id].sort()
            );
        }
    });

    it("requires authentication", async () => {
        assert.equal((await h.request("GET", "/api/conversations")).status, 401);
        assert.equal((await h.request("GET", `/api/conversations/${conversationId}/messages`)).status, 401);
        assert.equal(
            (await h.request("POST", `/api/conversations/${conversationId}/messages`, { body: { content: "x" } })).status,
            401
        );
    });

    it("both participants can send messages (with sender info and timestamp)", async () => {
        const a = await send(sender, "hi, it was me");
        const b = await send(receiver, "I knew it!");

        assert.equal(a.status, 201);
        assert.equal(a.body.data.content, "hi, it was me");
        assert.equal(a.body.data.sender.id, sender.id);
        assert.ok(a.body.data.createdAt);
        assert.equal(b.status, 201);
        assert.equal(b.body.data.sender.id, receiver.id);
    });

    it("both participants can retrieve the messages in chronological order", async () => {
        const forSender = await read(sender);
        const forReceiver = await read(receiver);

        for (const res of [forSender, forReceiver]) {
            assert.equal(res.status, 200);
            assert.deepEqual(res.body.messages.map((m) => m.content), ["hi, it was me", "I knew it!"]);
            assert.equal(res.body.messages[0].sender.id, sender.id);
            assert.equal(res.body.messages[1].sender.id, receiver.id);
            assert.equal(res.body.messages[0].sender.email, undefined);
        }
    });

    it("unrelated users cannot read, send or see conversations", async () => {
        const readRes = await read(outsider);
        const sendRes = await send(outsider, "let me in");
        const list = await h.request("GET", "/api/conversations", { token: outsider.token });

        assert.equal(readRes.status, 403);
        assert.equal(sendRes.status, 403);
        assert.equal(readRes.body.messages, undefined);
        assert.equal(list.body.conversations.length, 0);
        assert.equal(await ConversationMessage.countDocuments({ sender: outsider.id }), 0);
    });

    it("unknown conversation -> 404, malformed id -> 400", async () => {
        assert.equal((await read(sender, "", "64b5c2d8a123456ef8901ddd")).status, 404);
        assert.equal((await send(sender, "x", "64b5c2d8a123456ef8901ddd")).status, 404);
        assert.equal((await read(sender, "", "bad-id")).status, 400);
    });

    it("validates message content (empty, whitespace only, too long, missing)", async () => {
        assert.equal((await send(sender, "")).status, 400);
        assert.equal((await send(sender, "     ")).status, 400);
        assert.equal((await send(sender, "x".repeat(2001))).status, 400);
        assert.equal(
            (await h.request("POST", `/api/conversations/${conversationId}/messages`, { token: sender.token, body: {} })).status,
            400
        );
    });

    it("pagination works (limit, pages, order, no overlap) and rejects bad parameters", async () => {
        const start = await ConversationMessage.countDocuments({ conversation: conversationId });

        for (let i = 1; i <= 23; i++) {
            const res = await send(i % 2 ? sender : receiver, `bulk-${i}`);
            assert.equal(res.status, 201);
        }

        const total = start + 23;
        const p1 = await read(sender, "?page=1&limit=10");
        const p2 = await read(receiver, "?page=2&limit=10");
        const p3 = await read(sender, "?page=3&limit=10");
        const beyond = await read(sender, "?page=9&limit=10");

        assert.equal(p1.body.messages.length, 10);
        assert.equal(p2.body.messages.length, 10);
        assert.equal(p3.body.messages.length, total - 20);
        assert.equal(beyond.body.messages.length, 0);
        assert.deepEqual(p1.body.pagination, {
            page: 1, limit: 10, total, totalPages: Math.ceil(total / 10), hasNext: true, hasPrev: false
        });
        assert.equal(p3.body.pagination.hasNext, false);

        const all = [...p1.body.messages, ...p2.body.messages, ...p3.body.messages];
        assert.equal(new Set(all.map((m) => m.id)).size, total, "no duplicates across pages");
        assert.equal(all[0].content, "hi, it was me");
        assert.equal(all[all.length - 1].content, "bulk-23");
        for (let i = 1; i < all.length; i++) {
            assert.ok(new Date(all[i].createdAt) >= new Date(all[i - 1].createdAt), "ascending order");
        }

        const desc = await read(sender, "?order=desc&limit=3");
        assert.deepEqual(desc.body.messages.map((m) => m.content), ["bulk-23", "bulk-22", "bulk-21"]);

        assert.equal((await read(sender, "?page=0")).status, 400);
        assert.equal((await read(sender, "?limit=1000")).status, 400);
        assert.equal((await read(sender, "?order=sideways")).status, 400);
    });

    it("a conversation bumps to the top of the list when new messages arrive", async () => {
        const second = await h.createUser("carol");
        const sent = await h.request("POST", "/api/messages", {
            token: second.token,
            body: { content: "hey bob", receiverId: receiver.id }
        });
        const request = await h.request("POST", `/api/messages/${sent.body.data.id}/identity-requests`, { token: receiver.token });
        const accepted = await h.request("PATCH", `/api/messages/identity-requests/${request.body.request.id}/accept`, { token: second.token });

        const before = await h.request("GET", "/api/conversations", { token: receiver.token });
        assert.equal(before.body.conversations[0].id, accepted.body.conversation.id);

        await send(sender, "bump");
        const after = await h.request("GET", "/api/conversations", { token: receiver.token });
        assert.equal(after.body.conversations[0].id, conversationId);
        assert.equal(after.body.pagination.total, 2);
    });

    it("cannot send to a conversation whose other participant deleted their account", async () => {
        await User.updateOne({ _id: receiver.id }, { $set: { deletedAt: new Date() } });

        const res = await send(sender, "anyone there?");

        assert.equal(res.status, 409);
    });
});
