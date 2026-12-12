const User = require("./user.model");

const createUser = async (userData) => {
    return await User.create(userData);
};

const findUserByEmail = async (email) => {
    return await User.findOne({
        email,
        deletedAt: null
    });
};

const findUserById = async (userId) => {
    return await User.findOne({
        _id: userId,
        deletedAt: null
    });
};

const updateUser = async (userId, updateData) => {
    return await User.findOneAndUpdate(
        {
            _id: userId,
            deletedAt: null
        },
        updateData,
        {
            new: true
        }
    );
};

const deleteUser = async (userId) => {
    return await User.findOneAndUpdate(
        {
            _id: userId,
            deletedAt: null
        },
        {
            deletedAt: new Date()
        },
        {
            new: true
        }
    );
};

/**
 * Atomically "reserves" one login attempt BEFORE the password is checked.
 *
 * - Only succeeds when the account is not currently locked (returns null otherwise),
 *   so concurrent requests can never get more than `maxAttempts` guesses.
 * - An expired lock automatically restarts the counter from 0.
 * - When the counter reaches `maxAttempts` the lock (`lockUntil`) is set.
 */
const reserveLoginAttempt = async (userId, { maxAttempts, lockMinutes }) => {
    const now = new Date();
    const lockUntil = new Date(now.getTime() + lockMinutes * 60 * 1000);

    const lockExpired = {
        $and: [
            { $ne: [{ $ifNull: ["$lockUntil", null] }, null] },
            { $lte: ["$lockUntil", now] }
        ]
    };

    return await User.findOneAndUpdate(
        {
            _id: userId,
            deletedAt: null,
            $or: [{ lockUntil: null }, { lockUntil: { $lte: now } }]
        },
        [
            {
                $set: {
                    failedLoginAttempts: {
                        $add: [
                            {
                                $cond: [
                                    lockExpired,
                                    0,
                                    { $ifNull: ["$failedLoginAttempts", 0] }
                                ]
                            },
                            1
                        ]
                    }
                }
            },
            {
                $set: {
                    lockUntil: {
                        $cond: [
                            { $gte: ["$failedLoginAttempts", maxAttempts] },
                            lockUntil,
                            null
                        ]
                    }
                }
            }
        ],
        {
            new: true,
            updatePipeline: true
        }
    );
};

const resetLoginAttempts = async (userId) => {
    return await User.updateOne(
        { _id: userId },
        { $set: { failedLoginAttempts: 0, lockUntil: null } }
    );
};

const findLockUntil = async (userId) => {
    const user = await User.findById(userId).select("lockUntil");

    return user ? user.lockUntil : null;
};

module.exports = {
    createUser,
    reserveLoginAttempt,
    resetLoginAttempts,
    findLockUntil,
    findUserByEmail,
    findUserById,
    updateUser,
    deleteUser
};