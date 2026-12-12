const express = require("express");

const userRoutes = require("./modules/user/user.routes");
const messageRoutes = require("./modules/message/message.routes");
const identityRequestRoutes = require("./modules/identityRequest/identityRequest.routes");
const conversationRoutes = require("./modules/conversation/conversation.routes");

const errorHandler = require("./middleware/errorHandler");

const app = express();

app.use(express.json());

app.use("/uploads", express.static("uploads"));

app.get("/", (req, res) => {
    res.json({
        message: "Saraha App API is running"
    });
});

app.use("/api/users", userRoutes);
// identity request routes first: their static paths must win over "/:id" in messageRoutes
app.use("/api/messages", identityRequestRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/conversations", conversationRoutes);

app.use(errorHandler);

module.exports = app;