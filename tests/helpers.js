/**
 * Shared test helpers.
 *
 * - Uses a REAL MongoDB (set MONGO_URI_TEST, default mongodb://127.0.0.1:27017).
 *   Every test file uses its own database "saraha_test_<name>", dropped before the run.
 * - The email sender is replaced by an in-memory outbox (no SMTP needed).
 */
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret";
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || "test-encryption-key";
process.env.LOGIN_RATE_LIMIT_MAX = process.env.LOGIN_RATE_LIMIT_MAX || "100000";
process.env.OTP_RATE_LIMIT_MAX = process.env.OTP_RATE_LIMIT_MAX || "100000";

// ---- replace the real email sender before anything requires it ----
const outbox = [];
const emailModulePath = require.resolve("../src/utils/sendEmail");

require.cache[emailModulePath] = {
    id: emailModulePath,
    filename: emailModulePath,
    loaded: true,
    exports: async (to, otp, options = {}) => {
        outbox.push({ to, otp, subject: options.subject || "signup" });
        return true;
    }
};

const mongoose = require("mongoose");
const app = require("../src/app");

let server;
let baseUrl;
let counter = 0;

const setup = async (name) => {
    await mongoose.connect(
        process.env.MONGO_URI_TEST || "mongodb://127.0.0.1:27017",
        { dbName: `saraha_test_${name}` }
    );
    await mongoose.connection.dropDatabase();
    await Promise.all(Object.values(mongoose.models).map((model) => model.createIndexes()));

    await new Promise((resolve) => {
        server = app.listen(0, "127.0.0.1", resolve);
    });

    baseUrl = `http://127.0.0.1:${server.address().port}`;
};

const teardown = async () => {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
};

const request = async (method, url, { token, body } = {}) => {
    const response = await fetch(baseUrl + url, {
        method,
        headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: body === undefined ? undefined : JSON.stringify(body)
    });

    let json = null;

    try {
        json = await response.json();
    } catch (error) {
        json = null;
    }

    return { status: response.status, body: json, headers: response.headers };
};

const rawPost = async (url, rawBody) => {
    const response = await fetch(baseUrl + url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: rawBody
    });

    return { status: response.status, body: await response.json().catch(() => null) };
};

// Latest email sent to `email` (optionally filtered by subject text)
const lastEmail = (email, subjectIncludes) => {
    const matches = outbox.filter(
        (mail) =>
            mail.to === email &&
            (!subjectIncludes || mail.subject.includes(subjectIncludes))
    );

    return matches[matches.length - 1];
};

const emailCount = (email) => outbox.filter((mail) => mail.to === email).length;

const DEFAULT_PASSWORD = "Passw0rd!x";

/** Signs up + confirms the email through the real endpoints. Returns credentials and a token. */
const createUser = async (label = "user") => {
    counter += 1;

    const email = `${label}-${counter}@test.com`;
    const password = DEFAULT_PASSWORD;

    const signup = await request("POST", "/api/users/signup", {
        body: {
            username: `${label}${counter}`,
            email,
            password,
            gender: "male",
            DOB: "2000-01-01"
        }
    });

    if (signup.status !== 201) {
        throw new Error(`signup failed: ${JSON.stringify(signup.body)}`);
    }

    const verify = await request("POST", "/api/users/verify-email", {
        body: { email, otp: lastEmail(email).otp }
    });

    if (verify.status !== 200) {
        throw new Error(`verify-email failed: ${JSON.stringify(verify.body)}`);
    }

    const login = await request("POST", "/api/users/login", {
        body: { email, password }
    });

    return {
        id: signup.body.user._id,
        email,
        password,
        token: login.body.token
    };
};

const login = (user, password = user.password) =>
    request("POST", "/api/users/login", {
        body: { email: user.email, password }
    });

/** Enables 2FA through the real endpoints. */
const enableTwoFactor = async (user) => {
    await request("POST", "/api/users/2fa/enable", { token: user.token });

    const response = await request("POST", "/api/users/2fa/verify", {
        token: user.token,
        body: { otp: lastEmail(user.email, "Setup").otp }
    });

    if (response.status !== 200) {
        throw new Error(`enable 2FA failed: ${JSON.stringify(response.body)}`);
    }
};

module.exports = {
    setup,
    teardown,
    request,
    rawPost,
    login,
    createUser,
    enableTwoFactor,
    lastEmail,
    emailCount,
    outbox,
    DEFAULT_PASSWORD
};
