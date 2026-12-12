const userService = require("./user.service");

const signup = async (req, res, next) => {
    try {
        const user = await userService.signup(req.body);

        res.status(201).json({
            success: true,
            message: "User created successfully. OTP sent to email",
            user
        });
    } catch (error) {
        next(error);
    }
};

const verifyEmail = async (req, res, next) => {
    try {
        const { email, otp } = req.body;

        const user = await userService.verifyEmail(
            email,
            otp
        );

        res.status(200).json({
            success: true,
            message: "Email confirmed successfully",
            user
        });
    } catch (error) {
        next(error);
    }
};

const resendOTP = async (req, res, next) => {
    try {
        const { email } = req.body;

        await userService.resendOTP(email);

        res.status(200).json({
            success: true,
            message: "OTP sent successfully"
        });
    } catch (error) {
        next(error);
    }
};

const login = async (req, res, next) => {
    try {
        const { email, password } = req.body;

        const result = await userService.login(
            email,
            password
        );

        // 2FA enabled: no token until the emailed OTP is confirmed
        if (result.requiresOtp) {
            return res.status(200).json({
                success: true,
                message: "Verification code sent to your email. Confirm it to complete login",
                requiresOtp: true,
                challengeId: result.challengeId,
                expiresAt: result.expiresAt
            });
        }

        res.status(200).json({
            success: true,
            message: "Login successful",
            token: result.token,
            user: result.user
        });
    } catch (error) {
        next(error);
    }
};

const confirmLogin = async (req, res, next) => {
    try {
        const { challengeId, otp } = req.body;

        const result = await userService.confirmLogin(
            challengeId,
            otp
        );

        res.status(200).json({
            success: true,
            message: "Login successful",
            token: result.token,
            user: result.user
        });
    } catch (error) {
        next(error);
    }
};

const requestEnableTwoFactor = async (req, res, next) => {
    try {
        const { expiresAt } = await userService.requestEnableTwoFactor(
            req.user.id
        );

        res.status(200).json({
            success: true,
            message: "Verification code sent to your email. Verify it to enable two-step verification",
            expiresAt
        });
    } catch (error) {
        next(error);
    }
};

const verifyEnableTwoFactor = async (req, res, next) => {
    try {
        const user = await userService.verifyEnableTwoFactor(
            req.user.id,
            req.body.otp
        );

        res.status(200).json({
            success: true,
            message: "Two-step verification enabled successfully",
            user
        });
    } catch (error) {
        next(error);
    }
};

const getProfile = async (req, res, next) => {
    try {
        const user = await userService.getUserById(
            req.user.id
        );

        res.status(200).json({
            success: true,
            user
        });
    } catch (error) {
        next(error);
    }
};

const updateProfile = async (req, res, next) => {
    try {
        const user = await userService.updateUser(
            req.user.id,
            req.body
        );

        res.status(200).json({
            success: true,
            message: "Profile updated successfully",
            user
        });
    } catch (error) {
        next(error);
    }
};

const deleteAccount = async (req, res, next) => {
    try {
        await userService.deleteUser(req.user.id);

        res.status(200).json({
            success: true,
            message: "Account deleted successfully"
        });
    } catch (error) {
        next(error);
    }
};
const uploadImage = async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: "Image is required"
            });
        }

        const user = await userService.updateImage(
            req.user.id,
            req.file.path
        );

        res.status(200).json({
            success: true,
            message: "Profile image updated successfully",
            user
        });
    } catch (error) {
        next(error);
    }
};

const uploadCoverImage = async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: "Image is required"
            });
        }

        const user = await userService.updateCoverImage(
            req.user.id,
            req.file.path
        );

        res.status(200).json({
            success: true,
            message: "Cover image updated successfully",
            user
        });
    } catch (error) {
        next(error);
    }
};
module.exports = {
    signup,
    verifyEmail,
    resendOTP,
    login,
    confirmLogin,
    requestEnableTwoFactor,
    verifyEnableTwoFactor,
    getProfile,
    updateProfile,
    deleteAccount,
    uploadImage,
    uploadCoverImage
};