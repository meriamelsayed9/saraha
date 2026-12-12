const express = require("express");

const userController = require("./user.controller");
const userValidation = require("./user.validation");

const validation = require("../../middleware/validation");
const authentication = require("../../middleware/authentication");
const upload = require("../../middleware/multer");
const { loginLimiter, otpLimiter } = require("../../middleware/rateLimiter");
const router = express.Router();

router.post(
    "/signup",
    validation(userValidation.signupSchema),
    userController.signup
);

router.post(
    "/login",
    loginLimiter,
    validation(userValidation.loginSchema),
    userController.login
);

router.post(
    "/login/confirm",
    otpLimiter,
    validation(userValidation.confirmLoginSchema),
    userController.confirmLogin
);

router.post(
    "/2fa/enable",
    otpLimiter,
    authentication,
    userController.requestEnableTwoFactor
);

router.post(
    "/2fa/verify",
    otpLimiter,
    authentication,
    validation(userValidation.verifyTwoFactorSchema),
    userController.verifyEnableTwoFactor
);

router.post(
    "/verify-email",
    validation(userValidation.verifyEmailSchema),
    userController.verifyEmail
);

router.post(
    "/resend-otp",
    validation(userValidation.resendOTPSchema),
    userController.resendOTP
);

router.get(
    "/profile",
    authentication,
    userController.getProfile
);

router.patch(
    "/profile",
    authentication,
    validation(userValidation.updateUserSchema),
    userController.updateProfile
);

router.delete(
    "/profile",
    authentication,
    userController.deleteAccount
);

router.patch(
    "/profile-image",
    authentication,
    upload.single("image"),
    userController.uploadImage
);

router.patch(
    "/cover-image",
    authentication,
    upload.single("coverImage"),
    userController.uploadCoverImage
);

module.exports = router;