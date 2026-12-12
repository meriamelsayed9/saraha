const Joi = require("joi");

const { STATUSES } = require("./identityRequest.model");
const { paginationQuerySchema } = require("../../utils/pagination");

const objectId = Joi.string().hex().length(24).required();

const messageIdParamSchema = Joi.object({
    messageId: objectId
});

const requestIdParamSchema = Joi.object({
    requestId: objectId
});

const listQuerySchema = Joi.object({
    ...paginationQuerySchema,
    status: Joi.string().valid(...Object.values(STATUSES))
});

module.exports = {
    messageIdParamSchema,
    requestIdParamSchema,
    listQuerySchema
};
