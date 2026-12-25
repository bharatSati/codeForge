const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });

const mongoose = require("mongoose");
const express = require("express");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const ratedQuestions = require("./routes/ratedQuestions");
const topicWiseCF = require("./routes/topicWiseCF");
const topicWiseLC = require("./routes/topicWiseLC");
const { getConfiguredProviders } = require("./services/aiAnalysis");

const port = process.env.PORT || 5000;

const frontendOrigin = process.env.FRONTEND_ORIGIN || "http://localhost:5173";
const configuredAIProviders = getConfiguredProviders();
console.log(
    `AI providers configured: ${configuredAIProviders.length ? configuredAIProviders.join(", ") : "none"}`
);

mongoose.connect(process.env.DB_CONNECTION)
    .then(() => console.log("DB CONNECTED Successfully"))
    .catch((err) => console.log(err));

const app = express();

const limiter = rateLimit({
    windowMs: 1 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    ipv6Subnet: 56,
});

app.set("trust proxy", 1);

app.use(cors({
    origin: frontendOrigin,
    methods: ["GET", "POST", "PUT", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
}));

app.use(limiter);

app.use("/ratedQuestions", ratedQuestions);
app.use("/topicWiseCF", topicWiseCF);

app.get("/", (req, res) => {
    res.json({ msg: "we are in v1 testing of codeforge" });
});

app.listen(port, () => {
    console.log(`Server running on http://localhost:${port}`);
});
