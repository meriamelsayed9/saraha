/**
 * Error with an HTTP status code. Thrown by services and
 * converted to a JSON response by middleware/errorHandler.js.
 */
class AppError extends Error {
    constructor(message, statusCode = 500, extra = {}) {
        super(message);
        this.name = "AppError";
        this.statusCode = statusCode;
        this.extra = extra;
    }
}

module.exports = AppError;
