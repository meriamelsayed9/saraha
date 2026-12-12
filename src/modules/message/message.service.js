const messageRepository = require("./message.repository");
const userRepository = require("../user/user.repository");
const identityRequestRepository = require("../identityRequest/identityRequest.repository");
const { STATUSES } = require("../identityRequest/identityRequest.model");

const AppError = require("../../utils/AppError");

const sendMessage = async (senderId, messageData) => {
    if (String(senderId) === String(messageData.receiverId)) {
        throw new AppError("You cannot send an anonymous message to yourself", 400);
    }

    const receiver = await userRepository.findUserById(
        messageData.receiverId
    );

    if (!receiver) {
        throw new AppError("Receiver not found", 404);
    }

    // senderId is stored internally (needed for identity requests) but is never returned
    const message = await messageRepository.createMessage({
        content: messageData.content,
        image: messageData.image || null,
        receiverId: messageData.receiverId,
        senderId
    });

    return message;
};

/**
 * Receiver's view of a message. The sender is revealed ONLY when the sender
 * accepted an identity request for this specific message.
 */
const toReceiverView = (message, identityRequest) => {
    const view = {
        _id: message._id,
        content: message.content,
        image: message.image,
        createdAt: message.createdAt,
        updatedAt: message.updatedAt,
        identityRequest: identityRequest
            ? { id: identityRequest._id, status: identityRequest.status }
            : null
    };

    if (
        identityRequest &&
        identityRequest.status === STATUSES.ACCEPTED &&
        identityRequest.sender
    ) {
        view.sender = {
            id: identityRequest.sender._id,
            username: identityRequest.sender.username,
            image: identityRequest.sender.image
        };
    }

    return view;
};

const getReceivedMessages = async (receiverId) => {
    const messages =
        await messageRepository.findMessagesByReceiver(
            receiverId
        );

    const requests = await identityRequestRepository.findByMessageIds(
        messages.map((message) => message._id)
    );

    const requestByMessage = new Map(
        requests.map((request) => [String(request.message), request])
    );

    return messages.map((message) =>
        toReceiverView(message, requestByMessage.get(String(message._id)))
    );
};

const getReceivedMessage = async (messageId, receiverId) => {
    const message = await messageRepository.findMessageById(messageId);

    if (!message) {
        throw new AppError("Message not found", 404);
    }

    if (message.receiverId.toString() !== receiverId.toString()) {
        throw new AppError("You are not authorized", 403);
    }

    const [request] = await identityRequestRepository.findByMessageIds([
        message._id
    ]);

    return toReceiverView(message, request);
};

const deleteMessage = async (messageId, receiverId) => {
    const message =
        await messageRepository.findMessageById(messageId);

    if (!message) {
        throw new AppError("Message not found", 404);
    }

    if (
        message.receiverId.toString() !==
        receiverId.toString()
    ) {
        throw new AppError("You are not authorized", 403);
    }

    await messageRepository.deleteMessage(messageId);

    // A pending identity request makes no sense without its message.
    // Accepted requests and their conversation are kept.
    await identityRequestRepository.deletePendingByMessage(messageId);

    return true;
};

module.exports = {
    sendMessage,
    getReceivedMessages,
    getReceivedMessage,
    deleteMessage
};
