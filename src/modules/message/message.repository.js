const Message = require("./message.model");

const createMessage = async (messageData) => {
    return await Message.create(messageData);
};

const findMessagesByReceiver = async (receiverId) => {
    return await Message.find({
        receiverId
    }).sort({
        createdAt: -1
    });
};

const findMessageById = async (messageId) => {
    return await Message.findById(messageId);
};

const deleteMessage = async (messageId) => {
    return await Message.findByIdAndDelete(messageId);
};

module.exports = {
    createMessage,
    findMessagesByReceiver,
    findMessageById,
    deleteMessage
};