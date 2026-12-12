const IdentityRequest = require("./identityRequest.model");
const { STATUSES } = IdentityRequest;

const createRequest = async (data) => {
    return await IdentityRequest.create(data);
};

const findById = async (id) => {
    return await IdentityRequest.findById(id);
};

const findByMessage = async (messageId) => {
    return await IdentityRequest.findOne({ message: messageId });
};

// Requests of the given messages (used to enrich the receiver's message list)
const findByMessageIds = async (messageIds) => {
    return await IdentityRequest.find({
        message: { $in: messageIds }
    }).populate("sender", "username image");
};

const findBySender = async (senderId, { status, skip, limit }) => {
    const filter = { sender: senderId };

    if (status) filter.status = status;

    return await IdentityRequest.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .populate("message", "content image createdAt")
        .populate("receiver", "username");
};

const countBySender = async (senderId, status) => {
    const filter = { sender: senderId };

    if (status) filter.status = status;

    return await IdentityRequest.countDocuments(filter);
};

// Atomic state change: succeeds only for the right sender and the expected current status
const transition = async (id, senderId, from, to, options = {}) => {
    return await IdentityRequest.findOneAndUpdate(
        { _id: id, sender: senderId, status: from },
        { $set: { status: to, respondedAt: new Date() } },
        { new: true, ...options }
    );
};

const revertToPending = async (id) => {
    return await IdentityRequest.updateOne(
        { _id: id },
        { $set: { status: STATUSES.PENDING, respondedAt: null } }
    );
};

const deletePendingByMessage = async (messageId) => {
    return await IdentityRequest.deleteMany({
        message: messageId,
        status: STATUSES.PENDING
    });
};

module.exports = {
    createRequest,
    findById,
    findByMessage,
    findByMessageIds,
    findBySender,
    countBySender,
    transition,
    revertToPending,
    deletePendingByMessage
};
