const Joi = require("joi");

const sendMessageSchema = Joi.object({
    content: Joi.string()
        .min(1)
        .max(1000)
        .required(),

    receiverId: Joi.string()
        .hex()
        .length(24)
        .required(),

    image: Joi.string()
        .optional()
        .allow(null, "")
});

module.exports = {
    sendMessageSchema
};