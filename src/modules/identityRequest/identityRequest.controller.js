const identityRequestService = require("./identityRequest.service");

const createRequest = async (req, res, next) => {
    try {
        const request = await identityRequestService.createRequest(
            req.params.messageId,
            req.user.id
        );

        res.status(201).json({
            success: true,
            message: "Identity request sent",
            request
        });
    } catch (error) {
        next(error);
    }
};

const getMyRequests = async (req, res, next) => {
    try {
        const { requests, pagination } =
            await identityRequestService.getRequestsForSender(
                req.user.id,
                req.validated.query
            );

        res.status(200).json({
            success: true,
            requests,
            pagination
        });
    } catch (error) {
        next(error);
    }
};

const respond = (action) => async (req, res, next) => {
    try {
        const { request, conversation } =
            await identityRequestService.respondToRequest(
                req.params.requestId,
                req.user.id,
                action
            );

        res.status(200).json({
            success: true,
            message:
                action === "accept"
                    ? "Identity request accepted. A conversation was created"
                    : "Identity request rejected",
            request,
            conversation
        });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    createRequest,
    getMyRequests,
    accept: respond("accept"),
    reject: respond("reject")
};
