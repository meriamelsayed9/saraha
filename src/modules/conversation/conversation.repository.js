const Conversation = require("./conversation.model");
const ConversationMessage = require("./conversationMessage.model");

const createConversation = async (data, options = {}) => {
    const [conversation] = await Conversation.create([data], options);

    return conversation;
};

const findById = async (id) => {
    return await Conversation.findById(id);
};

const findByParticipant = async (userId, { skip, limit }) => {
    return await Conversation.find({ participants: userId })
        .sort({ lastMessageAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .populate("participants", "username image");
};

const countByParticipant = async (userId) => {
    return await Conversation.countDocuments({ participants: userId });
};

const touchConversation = async (id, date) => {
    return await Conversation.updateOne(
        { _id: id },
        { $set: { lastMessageAt: date } }
    );
};

const createMessage = async (data) => {
    const message = await ConversationMessage.create(data);

    return await message.populate("sender", "username image");
};

const findMessages = async (conversationId, { skip, limit, order }) => {
    const direction = order === "desc" ? -1 : 1;

    return await ConversationMessage.find({ conversation: conversationId })
        .sort({ createdAt: direction, _id: direction })
        .skip(skip)
        .limit(limit)
        .populate("sender", "username image");
};

const countMessages = async (conversationId) => {
    return await ConversationMessage.countDocuments({
        conversation: conversationId
    });
};

module.exports = {
    createConversation,
    findById,
    findByParticipant,
    countByParticipant,
    touchConversation,
    createMessage,
    findMessages,
    countMessages
};
