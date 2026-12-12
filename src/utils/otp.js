const crypto = require("crypto");

// Cryptographically secure 6 digit OTP (100000 - 999999).
const generateOTP = () => {
    return crypto.randomInt(100000, 1000000).toString();
};

module.exports = generateOTP;
