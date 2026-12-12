const jwt = require("jsonwebtoken");

// Same payload and lifetime that the login endpoint has always used.
const generateToken = (user) => {
    return jwt.sign(
        {
            id: user._id,
            email: user.email
        },
        process.env.JWT_SECRET,
        {
            expiresIn: "7d"
        }
    );
};

module.exports = {
    generateToken
};
