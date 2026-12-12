const mongoose = require("mongoose");

const conversationSchema = new mongoose.Schema(
    {
        // Exactly two distinct users: the original sender and the receiver
        participants: {
            type: [
                {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: "User"
                }
            ],
            validate: {
                validator: (value) =>
                    Array.isArray(value) &&
                    value.length === 2 &&
                    String(value[0]) !== String(value[1]),
                message: "A conversation must have exactly two different participants"
            }
        },

        // The anonymous message this conversation started from
        message: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Message",
            required: true
        },

        identityRequest: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "IdentityRequest",
            required: true
        },

        lastMessageAt: {
            type: Date,
            default: Date.now
        }
    },
    {
        timestamps: true
    }
);

// One conversation per anonymous message / per accepted request (prevents duplicates)
conversationSchema.index({ message: 1 }, { unique: true });
conversationSchema.index({ identityRequest: 1 }, { unique: true });

// "My conversations", most recently active first
conversationSchema.index({ participants: 1, lastMessageAt: -1 });

const Conversation = mongoose.model("Conversation", conversationSchema);

module.exports = Conversation;
