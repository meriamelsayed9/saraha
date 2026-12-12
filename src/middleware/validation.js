/**
 * Validates req[property] (body by default) with a Joi schema.
 * For "query" / "params" the converted value (numbers, defaults) is stored in
 * req.validated[property] because req.query is read-only in Express 5.
 */
const validation = (schema, property = "body") => {
    return (req, res, next) => {
        const { error, value } = schema.validate(req[property] || {});

        if (error) {
            return res.status(400).json({
                success: false,
                message: error.details[0].message
            });
        }

        if (property !== "body") {
            req.validated = {
                ...(req.validated || {}),
                [property]: value
            };
        }

        next();
    };
};

module.exports = validation;
