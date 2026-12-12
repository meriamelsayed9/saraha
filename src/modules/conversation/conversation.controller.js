const conversationService = require("./conversation.service");

const getMyConversations = async (req, res, next) => {
    try {
        const { conversations, pagination } =
            await conversationService.getMyConversations(
                req.user.id,
                req.validated.query
            );

        res.status(200).json({
            success: true,
            conversations,
            pagination
        });
    } catch (error) {
        next(error);
    }
};

const sendMessage = async (req, res, next) => {
    try {
        const message = await conversationService.sendMessage(
            req.params.conversationId,
            req.user.id,
            req.body.content
        );

        res.status(201).json({
            success: true,
            message: "Message sent successfully",
            data: message
        });
    } catch (error) {
        next(error);
    }
};

const getMessages = async (req, res, next) => {
    try {
        const { messages, pagination } =
            await conversationService.getMessages(
                req.params.conversationId,
                req.user.id,
                req.validated.query
            );

        res.status(200).json({
            success: true,
            messages,
            pagination
        });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    getMyConversations,
    sendMessage,
    getMessages
};
