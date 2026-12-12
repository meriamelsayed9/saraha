/**
 * Central place for tunable security settings.
 * Values are read lazily from process.env so they can be overridden
 * (for example in tests) and always have safe defaults.
 */
const toPositiveInt = (value, fallback) => {
    const parsed = parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

module.exports = {
    get isProduction() {
        return process.env.NODE_ENV === "production";
    },

    // ---- Feature 1: account locking ----
    get maxLoginAttempts() {
        return toPositiveInt(process.env.MAX_LOGIN_ATTEMPTS, 5);
    },
    get loginLockMinutes() {
        return toPositiveInt(process.env.LOGIN_LOCK_MINUTES, 5);
    },

    // ---- Feature 2: OTP ----
    get otpExpiresMinutes() {
        return toPositiveInt(process.env.OTP_EXPIRES_MINUTES, 5);
    },
    get otpMaxAttempts() {
        return toPositiveInt(process.env.OTP_MAX_ATTEMPTS, 5);
    },
    // Secret used to HMAC OTPs before they are stored. Falls back to JWT_SECRET.
    get otpSecret() {
        const secret = process.env.OTP_SECRET || process.env.JWT_SECRET;

        if (!secret) {
            throw new Error("OTP_SECRET (or JWT_SECRET) must be set");
        }

        return secret;
    },

    // ---- Rate limiting (per IP) ----
    get loginRateLimitMax() {
        return toPositiveInt(process.env.LOGIN_RATE_LIMIT_MAX, 20);
    },
    get otpRateLimitMax() {
        return toPositiveInt(process.env.OTP_RATE_LIMIT_MAX, 10);
    },
    get rateLimitWindowMinutes() {
        return toPositiveInt(process.env.RATE_LIMIT_WINDOW_MINUTES, 15);
    }
};
