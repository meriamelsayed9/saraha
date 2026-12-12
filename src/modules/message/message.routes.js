const express = require("express");

const messageController = require("./message.controller");
const messageValidation = require("./message.validation");

const validation = require("../../middleware/validation");
const authentication = require("../../middleware/authentication");

const router = express.Router();

router.post(
    "/",
    authentication,
    validation(messageValidation.sendMessageSchema),
    messageController.sendMessage
);

router.get(
    "/",
    authentication,
    messageController.getReceivedMessages
);

router.get(
    "/:id",
    authentication,
    messageController.getReceivedMessage
);

router.delete(
    "/:id",
    authentication,
    messageController.deleteMessage
);

module.exports = router;