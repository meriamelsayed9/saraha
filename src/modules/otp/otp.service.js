const otpRepository = require("./otp.repository");
const { PURPOSES } = require("./otp.model");

const config = require("../../config/env");
const AppError = require("../../utils/AppError");
const generateOTP = require("../../utils/otp");
const { hashOtp, safeEqual, generateChallengeId } = require("../../utils/hash");

/**
 * Issues a new OTP for (user, purpose). Any previous code of the same
 * purpose is replaced. Returns the clear text code ONLY so it can be emailed.
 */
const issueOtp = async (userId, purpose) => {
    const otp = generateOTP();
    const expiresAt = new Date(
        Date.now() + config.otpExpiresMinutes * 60 * 1000
    );

    const buildData = () => ({
        codeHash: hashOtp({ userId, purpose, otp }),
        challengeId: generateChallengeId(),
        attempts: 0,
        expiresAt
    });

    let record;

    try {
        record = await otpRepository.upsertOtp(userId, purpose, buildData());
    } catch (error) {
        // Two simultaneous upserts can collide on the unique index - retry once
        if (error.code !== 11000) throw error;

        record = await otpRepository.upsertOtp(userId, purpose, buildData());
    }

    return {
        otp,
        challengeId: record.challengeId,
        expiresAt: record.expiresAt
    };
};

/**
 * Verifies and consumes an OTP.
 * - enable flow: identified by the authenticated userId
 * - login flow: identified by the challengeId
 * Returns the id of the user the code belongs to.
 */
const verifyOtp = async ({ purpose, otp, userId, challengeId }) => {
    const invalid = () =>
        new AppError("Invalid or expired verification code", 400);

    const filter = challengeId
        ? { challengeId, purpose }
        : { user: userId, purpose };

    // Counts the attempt first, so parallel guesses cannot exceed the limit
    const record = await otpRepository.reserveAttempt(
        filter,
        config.otpMaxAttempts
    );

    if (!record) {
        throw invalid();
    }

    const expectedHash = hashOtp({
        userId: record.user,
        purpose,
        otp
    });

    if (!safeEqual(expectedHash, record.codeHash)) {
        if (record.attempts >= config.otpMaxAttempts) {
            await otpRepository.deleteById(record._id);

            throw new AppError(
                "Too many incorrect attempts. Please request a new verification code",
                429
            );
        }

        throw new AppError("Invalid verification code", 400);
    }

    // Single use: only one concurrent request can delete the record
    const consumed = await otpRepository.consumeById(record._id);

    if (!consumed) {
        throw invalid();
    }

    return record.user;
};

module.exports = {
    PURPOSES,
    issueOtp,
    verifyOtp
};
