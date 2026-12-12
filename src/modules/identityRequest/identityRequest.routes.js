const express = require("express");

const identityRequestController = require("./identityRequest.controller");
const identityRequestValidation = require("./identityRequest.validation");

const validation = require("../../middleware/validation");
const authentication = require("../../middleware/authentication");

// Mounted on /api/messages (before the message router so the static paths win)
const router = express.Router();

// Sender: list identity requests for the messages I sent
router.get(
    "/identity-requests",
    authentication,
    validation(identityRequestValidation.listQuerySchema, "query"),
    identityRequestController.getMyRequests
);

// Sender: accept / reject
router.patch(
    "/identity-requests/:requestId/accept",
    authentication,
    validation(identityRequestValidation.requestIdParamSchema, "params"),
    identityRequestController.accept
);

router.patch(
    "/identity-requests/:requestId/reject",
    authentication,
    validation(identityRequestValidation.requestIdParamSchema, "params"),
    identityRequestController.reject
);

// Receiver: ask who sent a message
router.post(
    "/:messageId/identity-requests",
    authentication,
    validation(identityRequestValidation.messageIdParamSchema, "params"),
    identityRequestController.createRequest
);

module.exports = router;
