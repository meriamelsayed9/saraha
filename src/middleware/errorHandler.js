const AppError = require("../utils/AppError");

const errorHandler = (error, req, res, next) => {
    if (res.headersSent) {
        return next(error);
    }

    // Errors thrown on purpose by the services
    if (error instanceof AppError) {
        if (error.extra && error.extra.retryAfterSeconds) {
            res.set("Retry-After", String(error.extra.retryAfterSeconds));
        }

        return res.status(error.statusCode).json({
            success: false,
            message: error.message,
            ...error.extra
        });
    }

    // Malformed JSON and other 4xx errors raised by Express / body parser
    if (typeof error.status === "number" && error.status >= 400 && error.status < 500) {
        return res.status(error.status).json({
            success: false,
            message: error.type === "entity.parse.failed" ? "Invalid JSON body" : error.message
        });
    }

    // Invalid ObjectId in a route parameter
    if (error.name === "CastError") {
        return res.status(400).json({
            success: false,
            message: `Invalid ${error.path || "id"}`
        });
    }

    if (error.name === "ValidationError") {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }

    if (error.name === "MulterError") {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }

    if (error.code === 11000) {
        const isEmail = error.keyPattern && error.keyPattern.email;

        return res.status(409).json({
            success: false,
            message: isEmail ? "Email already exists" : "Duplicate value"
        });
    }

    console.log(error);

    res.status(500).json({
        success: false,
        message:
            process.env.NODE_ENV === "production"
                ? "Internal server error"
                : error.message || "Internal server error"
    });
};

module.exports = errorHandler;
