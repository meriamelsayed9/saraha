const Otp = require("./otp.model");

// Creates or replaces the single active code of (user, purpose) atomically.
const upsertOtp = async (userId, purpose, data) => {
    return await Otp.findOneAndUpdate(
        { user: userId, purpose },
        { $set: data },
        { upsert: true, new: true, setDefaultsOnInsert: true }
    );
};

// Atomically counts one verification attempt. Returns null when the code does
// not exist, is expired, or has no attempts left.
const reserveAttempt = async (filter, maxAttempts) => {
    return await Otp.findOneAndUpdate(
        {
            ...filter,
            expiresAt: { $gt: new Date() },
            attempts: { $lt: maxAttempts }
        },
        { $inc: { attempts: 1 } },
        { new: true }
    );
};

const deleteById = async (id) => {
    return await Otp.deleteOne({ _id: id });
};

// Deleting is what makes a code single-use: only one caller can get the document.
const consumeById = async (id) => {
    return await Otp.findOneAndDelete({ _id: id });
};

module.exports = {
    upsertOtp,
    reserveAttempt,
    deleteById,
    consumeById
};
