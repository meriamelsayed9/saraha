const mongoose = require("mongoose");

/**
 * Runs `work(session)` inside a MongoDB transaction when the deployment
 * supports it (replica set, Atlas, mongos). A standalone MongoDB server (for
 * example a default local install) has no transactions, so `work(null)` is
 * executed instead and the caller must stay consistent on its own
 * (idempotent steps + compensation, see identityRequest.service).
 */
let transactionsSupported = null; // null = not detected yet

const detectTransactionSupport = async () => {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });

    // replica set member -> setName, sharded cluster router -> msg "isdbgrid"
    return Boolean(hello.setName || hello.msg === "isdbgrid");
};

const runInTransaction = async (work) => {
    if (transactionsSupported === null) {
        transactionsSupported = await detectTransactionSupport();
    }

    if (!transactionsSupported) {
        return work(null);
    }

    const session = await mongoose.startSession();

    try {
        let result;

        await session.withTransaction(async () => {
            result = await work(session);
        });

        return result;
    } finally {
        await session.endSession();
    }
};

const getTransactionMode = () => {
    if (transactionsSupported === null) return "unknown";

    return transactionsSupported ? "transaction" : "fallback";
};

module.exports = {
    runInTransaction,
    getTransactionMode
};
