const conversationRepository = require("./conversation.repository");
const userRepository = require("../user/user.repository");

const AppError = require("../../utils/AppError");
const { getPagination, buildPaginationMeta } = require("../../utils/pagination");

const sameId = (a, b) => String(a) === String(b);

const toUser = (user) =>
    user ? { id: user._id, username: user.username, image: user.image } : null;

// Loads the conversation and makes sure the user is one of its two participants
const getConversationForParticipant = async (conversationId, userId) => {
    const conversation = await conversationRepository.findById(conversationId);

    if (!conversation) {
        throw new AppError("Conversation not found", 404);
    }

    const isParticipant = conversation.participants.some((participant) =>
        sameId(participant, userId)
    );

    if (!isParticipant) {
        throw new AppError("You are not a participant of this conversation", 403);
    }

    return conversation;
};

const toMessage = (message) => ({
    id: message._id,
    conversationId: message.conversation,
    sender: toUser(message.sender),
    content: message.content,
    createdAt: message.createdAt
});

const getMyConversations = async (userId, { page, limit }) => {
    const { skip } = getPagination({ page, limit });

    const [conversations, total] = await Promise.all([
        conversationRepository.findByParticipant(userId, { skip, limit }),
        conversationRepository.countByParticipant(userId)
    ]);

    return {
        conversations: conversations.map((conversation) => ({
            id: conversation._id,
            messageId: conversation.message,
            participants: conversation.participants.map(toUser),
            createdAt: conversation.createdAt,
            lastMessageAt: conversation.lastMessageAt
        })),
        pagination: buildPaginationMeta({ page, limit, total })
    };
};

const sendMessage = async (conversationId, userId, content) => {
    const text = typeof content === "string" ? content.trim() : "";

    if (!text) {
        throw new AppError("Message content cannot be empty", 400);
    }

    const conversation = await getConversationForParticipant(
        conversationId,
        userId
    );

    const otherParticipantId = conversation.participants.find(
        (participant) => !sameId(participant, userId)
    );

    const otherParticipant = await userRepository.findUserById(otherParticipantId);

    if (!otherParticipant) {
        throw new AppError("The other participant is no longer available", 409);
    }

    const message = await conversationRepository.createMessage({
        conversation: conversation._id,
        sender: userId,
        content: text
    });

    await conversationRepository.touchConversation(
        conversation._id,
        message.createdAt
    );

    return toMessage(message);
};

const getMessages = async (conversationId, userId, { page, limit, order }) => {
    const conversation = await getConversationForParticipant(
        conversationId,
        userId
    );

    const { skip } = getPagination({ page, limit });

    const [messages, total] = await Promise.all([
        conversationRepository.findMessages(conversation._id, { skip, limit, order }),
        conversationRepository.countMessages(conversation._id)
    ]);

    return {
        messages: messages.map(toMessage),
        pagination: buildPaginationMeta({ page, limit, total })
    };
};

module.exports = {
    getMyConversations,
    sendMessage,
    getMessages
};
