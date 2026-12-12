const express = require("express");

const conversationController = require("./conversation.controller");
const conversationValidation = require("./conversation.validation");

const validation = require("../../middleware/validation");
const authentication = require("../../middleware/authentication");

const router = express.Router();

// Every conversation endpoint requires a logged in user,
// and the service checks that the user is one of the two participants.
router.use(authentication);

router.get(
    "/",
    validation(conversationValidation.listConversationsQuerySchema, "query"),
    conversationController.getMyConversations
);

router.post(
    "/:conversationId/messages",
    validation(conversationValidation.conversationIdParamSchema, "params"),
    validation(conversationValidation.sendMessageSchema),
    conversationController.sendMessage
);

router.get(
    "/:conversationId/messages",
    validation(conversationValidation.conversationIdParamSchema, "params"),
    validation(conversationValidation.listMessagesQuerySchema, "query"),
    conversationController.getMessages
);

module.exports = router;
