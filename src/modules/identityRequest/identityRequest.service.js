const identityRequestRepository = require("./identityRequest.repository");
const messageRepository = require("../message/message.repository");
const conversationRepository = require("../conversation/conversation.repository");
const { STATUSES } = require("./identityRequest.model");

const AppError = require("../../utils/AppError");
const { runInTransaction } = require("../../utils/transaction");
const { getPagination, buildPaginationMeta } = require("../../utils/pagination");

const sameId = (a, b) => String(a) === String(b);

/**
 * Receiver of an anonymous message asks who sent it.
 * Nothing about the sender is returned.
 */
const createRequest = async (messageId, userId) => {
    const message = await messageRepository.findMessageById(messageId);

    if (!message) {
        throw new AppError("Message not found", 404);
    }

    if (!sameId(message.receiverId, userId)) {
        throw new AppError("You are not authorized to request the identity of this message's sender", 403);
    }

    const existing = await identityRequestRepository.findByMessage(messageId);

    if (existing) {
        throw new AppError(
            `An identity request already exists for this message (status: ${existing.status})`,
            409
        );
    }

    try {
        const request = await identityRequestRepository.createRequest({
            message: message._id,
            sender: message.senderId,
            receiver: message.receiverId
        });

        return {
            id: request._id,
            messageId: request.message,
            status: request.status,
            createdAt: request.createdAt
        };
    } catch (error) {
        // Two simultaneous requests: the unique index lets only one win
        if (error.code === 11000) {
            throw new AppError("An identity request already exists for this message", 409);
        }

        throw error;
    }
};

/**
 * Identity requests for the anonymous messages the user actually sent.
 */
const getRequestsForSender = async (userId, { page, limit, status }) => {
    const { skip } = getPagination({ page, limit });

    const [requests, total] = await Promise.all([
        identityRequestRepository.findBySender(userId, { status, skip, limit }),
        identityRequestRepository.countBySender(userId, status)
    ]);

    return {
        requests: requests.map((request) => ({
            id: request._id,
            status: request.status,
            createdAt: request.createdAt,
            respondedAt: request.respondedAt,
            message: request.message
                ? {
                      id: request.message._id,
                      content: request.message.content,
                      image: request.message.image,
                      createdAt: request.message.createdAt
                  }
                : null,
            receiver: request.receiver
                ? { id: request.receiver._id, username: request.receiver.username }
                : null
        })),
        pagination: buildPaginationMeta({ page, limit, total })
    };
};

/**
 * Original sender accepts or rejects a PENDING request.
 * Accepting reveals the sender to the receiver (for that message only) and
 * creates exactly one conversation, atomically.
 */
const respondToRequest = async (requestId, userId, action) => {
    const request = await identityRequestRepository.findById(requestId);

    if (!request) {
        throw new AppError("Identity request not found", 404);
    }

    if (!sameId(request.sender, userId)) {
        throw new AppError("You are not authorized to respond to this identity request", 403);
    }

    if (request.status !== STATUSES.PENDING) {
        throw new AppError(
            `Only pending requests can be processed (current status: ${request.status})`,
            409
        );
    }

    const notPending = () =>
        new AppError("Only pending requests can be processed", 409);

    if (action === "reject") {
        const rejected = await identityRequestRepository.transition(
            request._id,
            userId,
            STATUSES.PENDING,
            STATUSES.REJECTED
        );

        if (!rejected) throw notPending();

        return {
            request: { id: rejected._id, status: rejected.status, respondedAt: rejected.respondedAt },
            conversation: null
        };
    }

    // ----- accept: status change + conversation creation are one unit of work -----
    const result = await runInTransaction(async (session) => {
        const options = session ? { session } : {};

        // Atomic pending -> accepted: a second/parallel accept finds nothing to update
        const accepted = await identityRequestRepository.transition(
            request._id,
            userId,
            STATUSES.PENDING,
            STATUSES.ACCEPTED,
            options
        );

        if (!accepted) throw notPending();

        try {
            const conversation = await conversationRepository.createConversation(
                {
                    participants: [request.sender, request.receiver],
                    message: request.message,
                    identityRequest: request._id
                },
                options
            );

            return { accepted, conversation };
        } catch (error) {
            // Without transactions (standalone MongoDB) undo the status change manually
            if (!session) {
                await identityRequestRepository.revertToPending(request._id);
            }

            if (error.code === 11000) {
                throw new AppError("A conversation already exists for this message", 409);
            }

            throw error;
        }
    });

    return {
        request: {
            id: result.accepted._id,
            status: result.accepted.status,
            respondedAt: result.accepted.respondedAt
        },
        conversation: {
            id: result.conversation._id,
            participants: result.conversation.participants,
            messageId: result.conversation.message
        }
    };
};

module.exports = {
    createRequest,
    getRequestsForSender,
    respondToRequest
};
