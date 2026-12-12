const rateLimit = require("express-rate-limit");

const config = require("../config/env");

const createLimiter = ({ max, message }) => {
    return rateLimit({
        windowMs: config.rateLimitWindowMinutes * 60 * 1000,
        limit: max,
        standardHeaders: "draft-7",
        legacyHeaders: false,
        message: {
            success: false,
            message
        }
    });
};

// Per IP. Behind a reverse proxy set `app.set("trust proxy", 1)`.
const loginLimiter = createLimiter({
    max: config.loginRateLimitMax,
    message: "Too many login attempts from this IP. Please try again later."
});

const otpLimiter = createLimiter({
    max: config.otpRateLimitMax,
    message: "Too many verification requests from this IP. Please try again later."
});

module.exports = {
    createLimiter,
    loginLimiter,
    otpLimiter
};
