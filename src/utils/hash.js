const crypto = require("crypto");

const config = require("../config/env");

/**
 * OTPs are never stored in clear text. They are HMAC-SHA256 hashed with a
 * server secret and bound to the user id and the purpose, so a code issued
 * for one purpose can never validate for another one.
 */
const hashOtp = ({ userId, purpose, otp }) => {
    return crypto
        .createHmac("sha256", config.otpSecret)
        .update(`${purpose}:${userId}:${otp}`)
        .digest("hex");
};

const safeEqual = (a, b) => {
    const bufferA = Buffer.from(String(a));
    const bufferB = Buffer.from(String(b));

    return (
        bufferA.length === bufferB.length &&
        crypto.timingSafeEqual(bufferA, bufferB)
    );
};

// Random, unguessable identifier of a login challenge.
const generateChallengeId = () => {
    return crypto.randomBytes(24).toString("base64url");
};

module.exports = {
    hashOtp,
    safeEqual,
    generateChallengeId
};
