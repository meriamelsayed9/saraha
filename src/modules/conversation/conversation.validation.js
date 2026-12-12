const Joi = require("joi");

const { paginationQuerySchema } = require("../../utils/pagination");

const conversationIdParamSchema = Joi.object({
    conversationId: Joi.string().hex().length(24).required()
});

const listConversationsQuerySchema = Joi.object({
    ...paginationQuerySchema
});

const listMessagesQuerySchema = Joi.object({
    ...paginationQuerySchema,
    order: Joi.string().valid("asc", "desc").default("asc")
});

const sendMessageSchema = Joi.object({
    content: Joi.string().trim().min(1).max(2000).required()
});

module.exports = {
    conversationIdParamSchema,
    listConversationsQuerySchema,
    listMessagesQuerySchema,
    sendMessageSchema
};
