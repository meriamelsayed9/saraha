const mongoose = require("mongoose");

const conversationMessageSchema = new mongoose.Schema(
    {
        conversation: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Conversation",
            required: true
        },

        sender: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        content: {
            type: String,
            required: true,
            trim: true,
            maxlength: 2000
        }
    },
    {
        timestamps: true
    }
);

// Chronological reading of one conversation
conversationMessageSchema.index({ conversation: 1, createdAt: 1, _id: 1 });

const ConversationMessage = mongoose.model(
    "ConversationMessage",
    conversationMessageSchema
);

module.exports = ConversationMessage;
