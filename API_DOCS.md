# API Documentation – new and modified endpoints

Base URL: `http://localhost:3000`  
All bodies are JSON. Protected endpoints (🔒) need the header `Authorization: Bearer <token>`.

**Error format (all endpoints)**

```json
{ "success": false, "message": "Human readable reason" }
```

| Status | Meaning |
|---|---|
| 400 | Validation error / invalid or expired code |
| 401 | Missing/invalid token or wrong credentials |
| 403 | Authenticated but not allowed (not the receiver / sender / participant) |
| 404 | Resource not found |
| 409 | Conflict (duplicate request, already enabled, request not pending…) |
| 423 | Account temporarily locked (`Retry-After` header + `retryAfterSeconds`) |
| 429 | Too many requests (rate limit) or too many wrong OTP attempts |
| 502 | (production only) the email could not be sent |

---

## 1. Authentication

### POST `/api/users/login`  *(modified)*

Public. Rate limited per IP.

Body: `{ "email": "a@b.com", "password": "Passw0rd!x" }`

Behaviour
* 5 consecutive wrong passwords lock the account for 5 minutes. While locked, **even the correct password is refused** and the lock is not extended.
* After the lock expires the counter restarts; a correct password resets the counter.
* Unknown email and wrong password return the *same* 401 response.
* 2FA **disabled** → token returned. 2FA **enabled** → no token; an OTP is emailed.

**200 – 2FA disabled**
```json
{ "success": true, "message": "Login successful", "token": "<jwt>",
  "user": { "_id": "…", "username": "ali", "email": "a@b.com", "confirmEmail": true, "twoFactorEnabled": false } }
```
**200 – 2FA enabled (no token yet)**
```json
{ "success": true, "message": "Verification code sent to your email. Confirm it to complete login",
  "requiresOtp": true, "challengeId": "q3x…", "expiresAt": "2026-12-08T10:05:00.000Z" }
```
Errors: `400` validation · `401` Invalid email or password · `403` Email is not confirmed · `423` locked · `429` rate limit

**423 example**
```json
{ "success": false, "message": "Account temporarily locked because of too many failed login attempts. Try again in 5 minute(s)", "retryAfterSeconds": 300 }
```

### POST `/api/users/login/confirm`  *(new)*

Public. Completes a 2FA login.

Body: `{ "challengeId": "q3x…", "otp": "123456" }`

**200**: same body as a normal successful login (`token` + `user`).  
Errors: `400` invalid/expired/already used code or validation · `423` account locked meanwhile · `429` 5 wrong codes for this challenge (a new login is required)

### POST `/api/users/2fa/enable`  *(new)*

🔒 No body. Emails a 6 digit OTP (valid 5 min). 2FA is **not** enabled yet. A new request replaces the previous code.

**200**
```json
{ "success": true, "message": "Verification code sent to your email. Verify it to enable two-step verification", "expiresAt": "2026-12-08T10:05:00.000Z" }
```
Errors: `401` · `409` already enabled

### POST `/api/users/2fa/verify`  *(new)*

🔒 Body: `{ "otp": "123456" }` — enables 2FA.

**200**
```json
{ "success": true, "message": "Two-step verification enabled successfully", "user": { "_id": "…", "twoFactorEnabled": true } }
```
Errors: `400` wrong/expired/used code · `401` · `409` already enabled · `429` too many wrong attempts (request a new code)

Notes: `enable_2fa` and `login_2fa` codes are separate purposes (a code of one flow never validates in the other). Codes are stored only as HMAC hashes and are single use.

---

## 2. Anonymous messages

### POST `/api/messages`  *(modified)*
🔒 Body `{ "content": "hi", "receiverId": "<userId>", "image": "optional" }`  
**201** → `{ "success": true, "message": "Message sent successfully", "data": { "id", "content", "image", "receiverId", "createdAt" } }` (never contains the sender)  
Errors: `400` validation / sending to yourself · `401` · `404` receiver not found

### GET `/api/messages`  *(modified)*
🔒 Messages received by the user. Each item now also has `identityRequest` (`null` or `{ id, status }`). The `sender` object (`id`, `username`, `image`) appears **only** for messages whose identity request was accepted.
```json
{ "success": true, "messages": [
  { "_id": "…", "content": "you are great", "image": null, "createdAt": "…", "updatedAt": "…",
    "identityRequest": { "id": "…", "status": "accepted" },
    "sender": { "id": "…", "username": "ali", "image": null } },
  { "_id": "…", "content": "who am I?", "identityRequest": null } ] }
```

### GET `/api/messages/:id`  *(new)*
🔒 One received message (same shape, returned as `message`). Errors: `400` bad id · `403` not the receiver · `404`

### DELETE `/api/messages/:id`  *(modified)*
🔒 Receiver only. Also removes the message's *pending* identity request. Errors: `400` · `403` · `404` (previously every error was `500`).

---

## 3. Identity requests

### POST `/api/messages/:messageId/identity-requests`
🔒 **Receiver of the message only.** No body. Creates a `pending` request. One request per message, ever (also after a rejection).

**201**
```json
{ "success": true, "message": "Identity request sent",
  "request": { "id": "…", "messageId": "…", "status": "pending", "createdAt": "…" } }
```
Errors: `400` bad id · `401` · `403` not the receiver · `404` · `409` request already exists

### GET `/api/messages/identity-requests?page=1&limit=20&status=pending`
🔒 Requests for the messages **the authenticated user actually sent** (nobody else's). `status` optional: `pending|accepted|rejected`; `limit` max 100.

**200**
```json
{ "success": true,
  "requests": [ { "id": "…", "status": "pending", "createdAt": "…", "respondedAt": null,
                  "message": { "id": "…", "content": "who am I?", "image": null, "createdAt": "…" },
                  "receiver": { "id": "…", "username": "bob" } } ],
  "pagination": { "page": 1, "limit": 20, "total": 1, "totalPages": 1, "hasNext": false, "hasPrev": false } }
```

### PATCH `/api/messages/identity-requests/:requestId/accept`
### PATCH `/api/messages/identity-requests/:requestId/reject`
🔒 **Original sender only**, request must be `pending`. No body.

* **reject** → status `rejected`, identity stays hidden, no conversation.
* **accept** → status `accepted`, the receiver can now see the sender for that message, and exactly one conversation (sender + receiver, linked to the message) is created. Status change and conversation creation are one MongoDB transaction (replica set / Atlas); on a standalone server a compensating rollback is used.

**200 (accept)**
```json
{ "success": true, "message": "Identity request accepted. A conversation was created",
  "request": { "id": "…", "status": "accepted", "respondedAt": "…" },
  "conversation": { "id": "…", "participants": ["<senderId>", "<receiverId>"], "messageId": "…" } }
```
**200 (reject)** → `"request": { "status": "rejected", … }, "conversation": null`  
Errors: `400` bad id · `401` · `403` not the original sender · `404` · `409` not pending (already processed)

---

## 4. Conversations

All conversation endpoints are 🔒 and check that the user is **one of the two participants** (otherwise `403`).

### GET `/api/conversations?page=1&limit=20`
Conversations of the user, most recently active first.
```json
{ "success": true,
  "conversations": [ { "id": "…", "messageId": "…",
      "participants": [ { "id": "…", "username": "ali", "image": null }, { "id": "…", "username": "bob", "image": null } ],
      "createdAt": "…", "lastMessageAt": "…" } ],
  "pagination": { "page": 1, "limit": 20, "total": 1, "totalPages": 1, "hasNext": false, "hasPrev": false } }
```

### POST `/api/conversations/:conversationId/messages`
Body `{ "content": "hello" }` (1–2000 chars, whitespace-only is rejected).

**201**
```json
{ "success": true, "message": "Message sent successfully",
  "data": { "id": "…", "conversationId": "…", "sender": { "id": "…", "username": "ali", "image": null },
            "content": "hello", "createdAt": "…" } }
```
Errors: `400` empty/invalid · `401` · `403` not a participant · `404` · `409` the other participant deleted their account

### GET `/api/conversations/:conversationId/messages?page=1&limit=20&order=asc`
Messages in chronological order (`order=asc` default = oldest first; `desc` = newest first). Page 1 is the first page of that order.
```json
{ "success": true,
  "messages": [ { "id": "…", "conversationId": "…", "sender": { "id": "…", "username": "ali", "image": null }, "content": "hello", "createdAt": "…" } ],
  "pagination": { "page": 1, "limit": 20, "total": 1, "totalPages": 1, "hasNext": false, "hasPrev": false } }
```
Errors: `400` bad id/query · `401` · `403` · `404`
