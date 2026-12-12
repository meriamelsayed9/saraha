const mongoose = require("mongoose");

const STATUSES = Object.freeze({
    PENDING: "pending",
    ACCEPTED: "accepted",
    REJECTED: "rejected"
});

const identityRequestSchema = new mongoose.Schema(
    {
        message: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Message",
            required: true
        },

        // The user who actually sent the anonymous message (copied from the message
        // so a sender's requests can be queried and paginated efficiently)
        sender: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        // The receiver of the message, i.e. the user asking "who sent this?"
        receiver: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        status: {
            type: String,
            enum: Object.values(STATUSES),
            default: STATUSES.PENDING
        },

        respondedAt: {
            type: Date,
            default: null
        }
    },
    {
        timestamps: true
    }
);

// A message can only ever have ONE identity request (no duplicates / no re-requesting after a rejection)
identityRequestSchema.index({ message: 1 }, { unique: true });

// "Requests for messages I sent", newest first, optionally filtered by status
identityRequestSchema.index({ sender: 1, status: 1, createdAt: -1 });

const IdentityRequest = mongoose.model("IdentityRequest", identityRequestSchema);

module.exports = IdentityRequest;
module.exports.STATUSES = STATUSES;
