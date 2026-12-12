const nodemailer = require("nodemailer");

const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASSWORD
    }
});

/**
 * Sends an OTP by email.
 * `options.subject` / `options.text` let other features (2FA) reuse this helper.
 * Returns true when the email was sent, false otherwise.
 */
const sendEmail = async (to, otp, options = {}) => {
    // Convenient while developing without SMTP credentials. Never logged in production.
    if (process.env.NODE_ENV !== "production") {
        console.log(`OTP for ${to}: ${otp}`);
    }

    try {
        await transporter.sendMail({
            from: process.env.EMAIL_USER,
            to,
            subject: options.subject || "Saraha Email Verification",
            text: options.text || `Your verification OTP is: ${otp}`
        });

        console.log("Email sent successfully");

        return true;
    } catch (error) {
        console.log("Email sending failed:", error.message);

        return false;
    }
};

module.exports = sendEmail;
