const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema(
    {
        content: {
            type: String,
            required: true,
            trim: true
        },

        image: {
            type: String,
            default: null
        },

        receiverId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        senderId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        }
    },
    {
        timestamps: true
    }
);

// Inbox of a receiver, newest first
messageSchema.index({ receiverId: 1, createdAt: -1 });

// Messages sent by a user (needed for identity requests)
messageSchema.index({ senderId: 1 });

const Message = mongoose.model(
    "Message",
    messageSchema
);

module.exports = Message;