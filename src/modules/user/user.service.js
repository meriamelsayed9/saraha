const bcrypt = require("bcrypt");

const userRepository = require("./user.repository");
const otpService = require("../otp/otp.service");

const config = require("../../config/env");
const AppError = require("../../utils/AppError");
const generateOTP = require("../../utils/otp");
const sendEmail = require("../../utils/sendEmail");
const { generateToken } = require("../../utils/token");

const otpStore = new Map();

// Used to spend the same time on unknown emails as on real ones (avoids user enumeration by timing)
const DUMMY_HASH = bcrypt.hashSync("dummy-password-for-timing", 12);

const signup = async (userData) => {
    userData.email = userData.email.toLowerCase();

    const existingUser = await userRepository.findUserByEmail(
        userData.email
    );

    if (existingUser) {
        throw new AppError("Email already exists", 409);
    }

    const hashedPassword = await bcrypt.hash(
        userData.password,
        12
    );

    const user = await userRepository.createUser({
        ...userData,
        password: hashedPassword
    });

    const otp = generateOTP();

    otpStore.set(user.email, {
        otp: otp,
        expiresAt: Date.now() + 5 * 60 * 1000
    });

    await sendEmail(user.email, otp);

    return user;
};

const verifyEmail = async (email, otp) => {
    email = email.toLowerCase();

    const savedData = otpStore.get(email);

    if (!savedData) {
        throw new AppError("OTP expired or not found", 400);
    }

    if (Date.now() > savedData.expiresAt) {
        otpStore.delete(email);

        throw new AppError("OTP expired or not found", 400);
    }

    if (savedData.otp !== otp) {
        throw new AppError("Invalid OTP", 400);
    }

    const user = await userRepository.findUserByEmail(email);

    if (!user) {
        throw new AppError("User not found", 404);
    }

    const updatedUser = await userRepository.updateUser(
        user._id,
        {
            confirmEmail: true
        }
    );

    otpStore.delete(email);

    return updatedUser;
};

const resendOTP = async (email) => {
    email = email.toLowerCase();

    const user = await userRepository.findUserByEmail(email);

    if (!user) {
        throw new AppError("User not found", 404);
    }

    if (user.confirmEmail) {
        throw new AppError("Email already confirmed", 400);
    }

    const otp = generateOTP();

    otpStore.set(email, {
        otp: otp,
        expiresAt: Date.now() + 5 * 60 * 1000
    });

    await sendEmail(email, otp);

    return true;
};

const buildLockedError = (lockUntil) => {
    const retryAfterSeconds = Math.max(
        1,
        Math.ceil((new Date(lockUntil).getTime() - Date.now()) / 1000)
    );
    const minutes = Math.ceil(retryAfterSeconds / 60);

    return new AppError(
        `Account temporarily locked because of too many failed login attempts. Try again in ${minutes} minute(s)`,
        423,
        { retryAfterSeconds }
    );
};

const invalidCredentials = () =>
    new AppError("Invalid email or password", 401);

/**
 * Sends a one-time code by email. In production a delivery failure is reported;
 * in development the code is also printed to the console by sendEmail.
 */
const sendOtpEmail = async (user, otp, subject, description) => {
    const sent = await sendEmail(user.email, otp, {
        subject,
        text: `${description}\n\nYour code is: ${otp}\nIt expires in ${config.otpExpiresMinutes} minutes. If this was not you, ignore this email.`
    });

    if (!sent && config.isProduction) {
        throw new AppError(
            "Unable to send the verification email. Please try again later",
            502
        );
    }
};

/**
 * Login with account locking and optional two-step verification.
 *
 * Returns either
 *   { token, user }                                  (2FA disabled)
 *   { requiresOtp: true, challengeId, expiresAt }    (2FA enabled - no token yet)
 */
const login = async (email, password) => {
    email = email.toLowerCase();

    const user = await userRepository.findUserByEmail(email);

    if (!user) {
        await bcrypt.compare(password, DUMMY_HASH);

        throw invalidCredentials();
    }

    // Reserve an attempt atomically BEFORE checking the password.
    // Returns null while the account is locked, even for the correct password.
    const reserved = await userRepository.reserveLoginAttempt(user._id, {
        maxAttempts: config.maxLoginAttempts,
        lockMinutes: config.loginLockMinutes
    });

    if (!reserved) {
        const lockUntil = await userRepository.findLockUntil(user._id);

        throw buildLockedError(lockUntil || new Date(Date.now() + 1000));
    }

    const passwordMatch = await bcrypt.compare(
        password,
        user.password
    );

    if (!passwordMatch) {
        // This failure was the one that reached the limit
        if (reserved.lockUntil) {
            throw buildLockedError(reserved.lockUntil);
        }

        throw invalidCredentials();
    }

    // Correct password: clear the failed attempts counter and any lock
    await userRepository.resetLoginAttempts(user._id);

    if (!user.confirmEmail) {
        throw new AppError("Email is not confirmed", 403);
    }

    if (user.twoFactorEnabled) {
        const { otp, challengeId, expiresAt } = await otpService.issueOtp(
            user._id,
            otpService.PURPOSES.LOGIN_2FA
        );

        await sendOtpEmail(
            user,
            otp,
            "Saraha Login Verification Code",
            "Use this code to complete your login."
        );

        return {
            requiresOtp: true,
            challengeId,
            expiresAt
        };
    }

    return {
        user,
        token: generateToken(user)
    };
};

/**
 * Completes a 2FA login: validates the login OTP for the given challenge
 * and only then issues the token.
 */
const confirmLogin = async (challengeId, otp) => {
    const userId = await otpService.verifyOtp({
        purpose: otpService.PURPOSES.LOGIN_2FA,
        challengeId,
        otp
    });

    const user = await userRepository.findUserById(userId);

    if (!user) {
        throw new AppError("Invalid or expired verification code", 400);
    }

    // An account locked in the meantime cannot finish a login
    if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
        throw buildLockedError(user.lockUntil);
    }

    return {
        user,
        token: generateToken(user)
    };
};

/**
 * Step 1 of enabling 2FA: email an OTP. 2FA stays disabled until it is verified.
 */
const requestEnableTwoFactor = async (userId) => {
    const user = await userRepository.findUserById(userId);

    if (!user) {
        throw new AppError("User not found", 404);
    }

    if (user.twoFactorEnabled) {
        throw new AppError("Two-step verification is already enabled", 409);
    }

    const { otp, expiresAt } = await otpService.issueOtp(
        user._id,
        otpService.PURPOSES.ENABLE_2FA
    );

    await sendOtpEmail(
        user,
        otp,
        "Saraha Two-Step Verification Setup",
        "Use this code to enable two-step verification on your account."
    );

    return { expiresAt };
};

/**
 * Step 2: verify the OTP and switch 2FA on.
 */
const verifyEnableTwoFactor = async (userId, otp) => {
    const user = await userRepository.findUserById(userId);

    if (!user) {
        throw new AppError("User not found", 404);
    }

    if (user.twoFactorEnabled) {
        throw new AppError("Two-step verification is already enabled", 409);
    }

    await otpService.verifyOtp({
        purpose: otpService.PURPOSES.ENABLE_2FA,
        userId: user._id,
        otp
    });

    return await userRepository.updateUser(user._id, {
        twoFactorEnabled: true
    });
};

const getUserById = async (userId) => {
    const user = await userRepository.findUserById(userId);

    if (!user) {
        throw new AppError("User not found", 404);
    }

    return user;
};

const updateUser = async (userId, updateData) => {
    const user = await userRepository.updateUser(
        userId,
        updateData
    );

    if (!user) {
        throw new AppError("User not found", 404);
    }

    return user;
};

const deleteUser = async (userId) => {
    const user = await userRepository.deleteUser(userId);

    if (!user) {
        throw new AppError("User not found", 404);
    }

    return user;
};

const updateImage = async (userId, imagePath) => {
    const user = await userRepository.updateUser(
        userId,
        {
            image: imagePath
        }
    );

    if (!user) {
        throw new AppError("User not found", 404);
    }

    return user;
};

const updateCoverImage = async (userId, imagePath) => {
    const user = await userRepository.updateUser(
        userId,
        {
            coverImage: imagePath
        }
    );

    if (!user) {
        throw new AppError("User not found", 404);
    }

    return user;
};

module.exports = {
    signup,
    verifyEmail,
    resendOTP,
    login,
    confirmLogin,
    requestEnableTwoFactor,
    verifyEnableTwoFactor,
    getUserById,
    updateUser,
    deleteUser,
    updateImage,
    updateCoverImage
};
