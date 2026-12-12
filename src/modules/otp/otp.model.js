const mongoose = require("mongoose");

const PURPOSES = Object.freeze({
    ENABLE_2FA: "enable_2fa",
    LOGIN_2FA: "login_2fa"
});

const otpSchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        // Separate purposes so a code for one flow can never be used in another
        purpose: {
            type: String,
            enum: Object.values(PURPOSES),
            required: true
        },

        // Identifies one login challenge (returned to the client after the password step)
        challengeId: {
            type: String,
            required: true,
            unique: true
        },

        // HMAC of the OTP - the clear text code is never stored
        codeHash: {
            type: String,
            required: true
        },

        attempts: {
            type: Number,
            default: 0
        },

        expiresAt: {
            type: Date,
            required: true
        }
    },
    {
        timestamps: true
    }
);

// One active code per user and purpose (a new code replaces the previous one)
otpSchema.index({ user: 1, purpose: 1 }, { unique: true });

// MongoDB removes expired documents automatically (the code still checks expiry itself)
otpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const Otp = mongoose.model("Otp", otpSchema);

module.exports = Otp;
module.exports.PURPOSES = PURPOSES;
