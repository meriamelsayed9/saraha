const messageService = require("./message.service");

const sendMessage = async (req, res, next) => {
    try {
        const message = await messageService.sendMessage(
            req.user.id,
            req.body
        );

        res.status(201).json({
            success: true,
            message: "Message sent successfully",
            data: {
                id: message._id,
                content: message.content,
                image: message.image,
                receiverId: message.receiverId,
                createdAt: message.createdAt
            }
        });
    } catch (error) {
        next(error);
    }
};

const getReceivedMessages = async (req, res, next) => {
    try {
        const messages =
            await messageService.getReceivedMessages(
                req.user.id
            );

        res.status(200).json({
            success: true,
            messages
        });
    } catch (error) {
        next(error);
    }
};

const getReceivedMessage = async (req, res, next) => {
    try {
        const message = await messageService.getReceivedMessage(
            req.params.id,
            req.user.id
        );

        res.status(200).json({
            success: true,
            message
        });
    } catch (error) {
        next(error);
    }
};

const deleteMessage = async (req, res, next) => {
    try {
        await messageService.deleteMessage(
            req.params.id,
            req.user.id
        );

        res.status(200).json({
            success: true,
            message: "Message deleted successfully"
        });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    sendMessage,
    getReceivedMessages,
    getReceivedMessage,
    deleteMessage
};