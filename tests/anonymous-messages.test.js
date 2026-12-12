const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");

const h = require("./helpers");
const Message = require("../src/modules/message/message.model");
const IdentityRequest = require("../src/modules/identityRequest/identityRequest.model");
const Conversation = require("../src/modules/conversation/conversation.model");
const conversationRepository = require("../src/modules/conversation/conversation.repository");
const { getTransactionMode } = require("../src/utils/transaction");

describe("Feature 3 - anonymous messaging", () => {
    let sender;
    let receiver;
    let outsider;

    before(async () => {
        await h.setup("anonymous");
        sender = await h.createUser("sender");
        receiver = await h.createUser("receiver");
        outsider = await h.createUser("outsider");
    });

    after(() => h.teardown());

    const sendAnonymous = async (content = "hello anonymous") => {
        const res = await h.request("POST", "/api/messages", {
            token: sender.token,
            body: { content, receiverId: receiver.id }
        });

        assert.equal(res.status, 201);

        return res.body.data.id;
    };

    const askIdentity = (messageId, user = receiver) =>
        h.request("POST", `/api/messages/${messageId}/identity-requests`, { token: user.token });

    const respond = (requestId, action, user = sender) =>
        h.request("PATCH", `/api/messages/identity-requests/${requestId}/${action}`, { token: user.token });

    describe("send anonymous message", () => {
        it("creates the message, stores the real sender internally, and does not expose it", async () => {
            const res = await h.request("POST", "/api/messages", {
                token: sender.token,
                body: { content: "you are great", receiverId: receiver.id }
            });

            assert.equal(res.status, 201);
            assert.equal(res.body.data.content, "you are great");
            assert.equal(res.body.data.receiverId, receiver.id);
            assert.equal(JSON.stringify(res.body).includes(sender.id), false);
            assert.equal(res.body.data.senderId, undefined);

            const stored = await Message.findById(res.body.data.id);
            assert.equal(String(stored.senderId), sender.id);
        });

        it("requires authentication", async () => {
            const res = await h.request("POST", "/api/messages", {
                body: { content: "x", receiverId: receiver.id }
            });

            assert.equal(res.status, 401);
        });

        it("rejects an unknown receiver (404), an invalid id (400), sending to yourself (400) and empty content (400)", async () => {
            const unknown = await h.request("POST", "/api/messages", {
                token: sender.token,
                body: { content: "x", receiverId: "64b5c2d8a123456ef8901aaa" }
            });
            const invalid = await h.request("POST", "/api/messages", {
                token: sender.token,
                body: { content: "x", receiverId: "not-an-id" }
            });
            const self = await h.request("POST", "/api/messages", {
                token: sender.token,
                body: { content: "x", receiverId: sender.id }
            });
            const empty = await h.request("POST", "/api/messages", {
                token: sender.token,
                body: { content: "", receiverId: receiver.id }
            });

            assert.equal(unknown.status, 404);
            assert.equal(invalid.status, 400);
            assert.equal(self.status, 400);
            assert.equal(empty.status, 400);
        });

        it("the receiver cannot discover the sender through any API response", async () => {
            const messageId = await sendAnonymous("who am I?");

            const request = await askIdentity(messageId);
            const list = await h.request("GET", "/api/messages", { token: receiver.token });
            const single = await h.request("GET", `/api/messages/${messageId}`, { token: receiver.token });

            for (const res of [list, single, request]) {
                assert.equal(res.status === 200 || res.status === 201, true);
                const text = JSON.stringify(res.body);
                assert.equal(text.includes(sender.id), false);
                assert.equal(text.includes(sender.email), false);
                assert.equal(text.includes("senderId"), false);
            }

            assert.equal(single.body.message.sender, undefined);
            assert.equal(single.body.message.identityRequest.status, "pending");
        });

        it("only the receiver can read or delete a message", async () => {
            const messageId = await sendAnonymous("private");

            assert.equal((await h.request("GET", `/api/messages/${messageId}`, { token: outsider.token })).status, 403);
            assert.equal((await h.request("DELETE", `/api/messages/${messageId}`, { token: outsider.token })).status, 403);
            assert.equal((await h.request("GET", `/api/messages/${messageId}`, { token: sender.token })).status, 403);
        });
    });

    describe("request sender identity", () => {
        it("only the message receiver can create the request (sender, outsider -> 403; unknown -> 404)", async () => {
            const messageId = await sendAnonymous();

            assert.equal((await askIdentity(messageId, outsider)).status, 403);
            assert.equal((await askIdentity(messageId, sender)).status, 403);
            assert.equal((await askIdentity("64b5c2d8a123456ef8901bbb")).status, 404);
            assert.equal((await h.request("POST", `/api/messages/bad-id/identity-requests`, { token: receiver.token })).status, 400);
            assert.equal(await IdentityRequest.countDocuments({ message: messageId }), 0);
        });

        it("requires authentication", async () => {
            const messageId = await sendAnonymous();
            const res = await h.request("POST", `/api/messages/${messageId}/identity-requests`);

            assert.equal(res.status, 401);
        });

        it("creates a pending request linked to the message without revealing the sender", async () => {
            const messageId = await sendAnonymous();
            const res = await askIdentity(messageId);

            assert.equal(res.status, 201);
            assert.equal(res.body.request.status, "pending");
            assert.equal(res.body.request.messageId, messageId);
            assert.equal(JSON.stringify(res.body).includes(sender.id), false);

            const stored = await IdentityRequest.findById(res.body.request.id);
            assert.equal(String(stored.message), messageId);
            assert.equal(String(stored.sender), sender.id);
            assert.equal(String(stored.receiver), receiver.id);
        });

        it("prevents duplicate requests for the same message (also under concurrency)", async () => {
            const messageId = await sendAnonymous();
            const results = await Promise.all(Array.from({ length: 6 }, () => askIdentity(messageId)));

            assert.equal(results.filter((r) => r.status === 201).length, 1);
            assert.equal(results.filter((r) => r.status === 409).length, 5);
            assert.equal(await IdentityRequest.countDocuments({ message: messageId }), 1);
        });
    });

    describe("get identity requests (as the original sender)", () => {
        it("returns only requests for messages the user actually sent, with message info and status", async () => {
            const messageId = await sendAnonymous("list me");
            await askIdentity(messageId);

            const mine = await h.request("GET", "/api/messages/identity-requests", { token: sender.token });
            const theirs = await h.request("GET", "/api/messages/identity-requests", { token: receiver.token });
            const others = await h.request("GET", "/api/messages/identity-requests", { token: outsider.token });

            assert.equal(mine.status, 200);
            const item = mine.body.requests.find((r) => r.message && r.message.id === messageId);
            assert.ok(item);
            assert.equal(item.status, "pending");
            assert.equal(item.message.content, "list me");
            assert.equal(item.receiver.id, receiver.id);

            // the receiver (who created the requests) and strangers never see them here
            assert.equal(theirs.body.requests.length, 0);
            assert.equal(others.body.requests.length, 0);
            assert.equal((await h.request("GET", "/api/messages/identity-requests")).status, 401);
        });

        it("supports pagination and status filtering", async () => {
            const extra = await h.createUser("pagesender");

            for (let i = 0; i < 5; i++) {
                const created = await h.request("POST", "/api/messages", {
                    token: extra.token,
                    body: { content: `m${i}`, receiverId: receiver.id }
                });
                await askIdentity(created.body.data.id);
            }

            const page1 = await h.request("GET", "/api/messages/identity-requests?page=1&limit=2", { token: extra.token });
            const page3 = await h.request("GET", "/api/messages/identity-requests?page=3&limit=2", { token: extra.token });
            const pending = await h.request("GET", "/api/messages/identity-requests?status=pending&limit=50", { token: extra.token });
            const accepted = await h.request("GET", "/api/messages/identity-requests?status=accepted", { token: extra.token });

            assert.equal(page1.body.requests.length, 2);
            assert.equal(page1.body.pagination.total, 5);
            assert.equal(page1.body.pagination.totalPages, 3);
            assert.equal(page1.body.pagination.hasNext, true);
            assert.equal(page3.body.requests.length, 1);
            assert.equal(page3.body.pagination.hasNext, false);
            assert.equal(pending.body.requests.length, 5);
            assert.equal(accepted.body.requests.length, 0);
            assert.equal((await h.request("GET", "/api/messages/identity-requests?page=0", { token: extra.token })).status, 400);
            assert.equal((await h.request("GET", "/api/messages/identity-requests?status=bogus", { token: extra.token })).status, 400);
        });
    });

    describe("reject", () => {
        it("only the original sender can reject; rejecting keeps the identity hidden and creates no conversation", async () => {
            const messageId = await sendAnonymous("reject me");
            const requestId = (await askIdentity(messageId)).body.request.id;

            // unauthorized attempts
            assert.equal((await respond(requestId, "reject", receiver)).status, 403);
            assert.equal((await respond(requestId, "reject", outsider)).status, 403);
            assert.equal((await respond(requestId, "accept", receiver)).status, 403);
            assert.equal((await IdentityRequest.findById(requestId)).status, "pending");

            const ok = await respond(requestId, "reject");

            assert.equal(ok.status, 200);
            assert.equal(ok.body.request.status, "rejected");
            assert.equal(ok.body.conversation, null);
            assert.equal(await Conversation.countDocuments({ message: messageId }), 0);

            const view = await h.request("GET", `/api/messages/${messageId}`, { token: receiver.token });
            assert.equal(view.body.message.sender, undefined);
            assert.equal(view.body.message.identityRequest.status, "rejected");
            assert.equal(JSON.stringify(view.body).includes(sender.id), false);
        });

        it("only pending requests can be processed, and a message cannot be re-requested after a rejection", async () => {
            const messageId = await sendAnonymous("final no");
            const requestId = (await askIdentity(messageId)).body.request.id;
            await respond(requestId, "reject");

            assert.equal((await respond(requestId, "reject")).status, 409);
            assert.equal((await respond(requestId, "accept")).status, 409);
            assert.equal((await askIdentity(messageId)).status, 409);
            assert.equal(await Conversation.countDocuments({ message: messageId }), 0);
        });

        it("unknown / malformed request ids", async () => {
            assert.equal((await respond("64b5c2d8a123456ef8901ccc", "accept")).status, 404);
            assert.equal((await respond("nope", "accept")).status, 400);
            assert.equal((await h.request("PATCH", "/api/messages/identity-requests/64b5c2d8a123456ef8901ccc/accept")).status, 401);
        });
    });

    describe("accept", () => {
        it("reveals the sender for THAT message only and creates one linked conversation", async () => {
            const acceptedMessage = await sendAnonymous("accept me");
            const otherMessage = await sendAnonymous("still anonymous");
            const requestId = (await askIdentity(acceptedMessage)).body.request.id;

            const ok = await respond(requestId, "accept");

            assert.equal(ok.status, 200);
            assert.equal(ok.body.request.status, "accepted");
            assert.ok(ok.body.conversation.id);
            assert.equal(ok.body.conversation.messageId, acceptedMessage);

            const conversation = await Conversation.findById(ok.body.conversation.id);
            assert.equal(conversation.participants.length, 2);
            assert.deepEqual(
                conversation.participants.map(String).sort(),
                [sender.id, receiver.id].sort()
            );
            assert.equal(String(conversation.message), acceptedMessage);
            assert.equal(String(conversation.identityRequest), requestId);

            const revealed = await h.request("GET", `/api/messages/${acceptedMessage}`, { token: receiver.token });
            const hidden = await h.request("GET", `/api/messages/${otherMessage}`, { token: receiver.token });
            const list = await h.request("GET", "/api/messages", { token: receiver.token });

            assert.equal(revealed.body.message.sender.id, sender.id);
            assert.equal(revealed.body.message.sender.username, sender.email.split("@")[0].replace("-", ""));
            assert.equal(revealed.body.message.sender.email, undefined);
            assert.equal(hidden.body.message.sender, undefined);
            assert.equal(JSON.stringify(hidden.body).includes(sender.id), false);

            const fromList = list.body.messages.find((m) => m._id === acceptedMessage);
            const hiddenFromList = list.body.messages.find((m) => m._id === otherMessage);
            assert.equal(fromList.sender.id, sender.id);
            assert.equal(hiddenFromList.sender, undefined);
        });

        it("accepting again never creates a duplicate conversation", async () => {
            const messageId = await sendAnonymous("twice");
            const requestId = (await askIdentity(messageId)).body.request.id;

            assert.equal((await respond(requestId, "accept")).status, 200);
            assert.equal((await respond(requestId, "accept")).status, 409);
            assert.equal(await Conversation.countDocuments({ message: messageId }), 1);
        });

        it("parallel accepts create exactly one conversation", async () => {
            const messageId = await sendAnonymous("parallel");
            const requestId = (await askIdentity(messageId)).body.request.id;

            const results = await Promise.all(
                Array.from({ length: 6 }, () => respond(requestId, "accept"))
            );

            assert.equal(results.filter((r) => r.status === 200).length, 1);
            assert.equal(results.filter((r) => r.status === 409).length, 5);
            assert.equal(await Conversation.countDocuments({ message: messageId }), 1);
            assert.equal((await IdentityRequest.findById(requestId)).status, "accepted");
        });

        it("is all-or-nothing: if the conversation cannot be created the request stays pending", async () => {
            const messageId = await sendAnonymous("rollback");
            const requestId = (await askIdentity(messageId)).body.request.id;

            const original = conversationRepository.createConversation;
            conversationRepository.createConversation = async () => {
                throw new Error("simulated failure");
            };

            let res;
            try {
                res = await respond(requestId, "accept");
            } finally {
                conversationRepository.createConversation = original;
            }

            assert.equal(res.status, 500);
            assert.equal((await IdentityRequest.findById(requestId)).status, "pending");
            assert.equal(await Conversation.countDocuments({ message: messageId }), 0);

            // and it can be accepted normally afterwards
            assert.equal((await respond(requestId, "accept")).status, 200);
            assert.equal(await Conversation.countDocuments({ message: messageId }), 1);

            console.log(`      (accept ran in "${getTransactionMode()}" mode)`);
        });

        it("deleting a message removes its pending identity request", async () => {
            const messageId = await sendAnonymous("delete me");
            const requestId = (await askIdentity(messageId)).body.request.id;

            assert.equal((await h.request("DELETE", `/api/messages/${messageId}`, { token: receiver.token })).status, 200);
            assert.equal(await IdentityRequest.findById(requestId), null);
        });
    });
});
