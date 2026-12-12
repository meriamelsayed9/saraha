const Joi = require("joi");

const signupSchema = Joi.object({
    username: Joi.string()
        .min(3)
        .max(30)
        .required(),

    email: Joi.string()
        .email()
        .required(),

    password: Joi.string()
        .min(8)
        .required(),

    gender: Joi.string()
        .valid("male", "female")
        .required(),

    DOB: Joi.date()
        .required()
});

const loginSchema = Joi.object({
    email: Joi.string()
        .email()
        .required(),

    password: Joi.string()
        .required()
});

const verifyEmailSchema = Joi.object({
    email: Joi.string()
        .email()
        .required(),

    otp: Joi.string()
        .length(6)
        .required()
});

const resendOTPSchema = Joi.object({
    email: Joi.string()
        .email()
        .required()
});

const updateUserSchema = Joi.object({
    username: Joi.string()
        .min(3)
        .max(30),

    gender: Joi.string()
        .valid("male", "female"),

    DOB: Joi.date()
}).min(1);

const otpSchema = Joi.string()
    .pattern(/^\d{6}$/)
    .required()
    .messages({
        "string.pattern.base": "otp must be a 6 digit code"
    });

const verifyTwoFactorSchema = Joi.object({
    otp: otpSchema
});

const confirmLoginSchema = Joi.object({
    challengeId: Joi.string()
        .min(16)
        .max(64)
        .required(),

    otp: otpSchema
});

module.exports = {
    signupSchema,
    verifyTwoFactorSchema,
    confirmLoginSchema,
    loginSchema,
    verifyEmailSchema,
    resendOTPSchema,
    updateUserSchema
};