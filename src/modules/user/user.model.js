const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
    {
        username: {
            type: String,
            required: true,
            trim: true
        },

        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true
        },

        password: {
            type: String,
            required: true
        },

        gender: {
            type: String,
            enum: ["male", "female"]
        },

        DOB: {
            type: Date
        },

        confirmEmail: {
            type: Boolean,
            default: false
        },

        image: {
            type: String
        },

        coverImage: {
            type: String
        },

        deletedAt: {
            type: Date,
            default: null
        },

        // Two-step verification
        twoFactorEnabled: {
            type: Boolean,
            default: false
        },

        // Account locking after consecutive failed logins
        failedLoginAttempts: {
            type: Number,
            default: 0
        },

        lockUntil: {
            type: Date,
            default: null
        }
    },
    {
        timestamps: true,
        toJSON: {
            // Never expose the password hash or internal security counters
            transform: (doc, ret) => {
                delete ret.password;
                delete ret.failedLoginAttempts;
                delete ret.lockUntil;
                delete ret.__v;

                return ret;
            }
        }
    }
);

const User = mongoose.model("User", userSchema);

module.exports = User;