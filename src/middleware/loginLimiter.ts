import { rateLimit, ipKeyGenerator, Options } from "express-rate-limit";
import { ErrorResponse } from "../utils/helper";

// Only failed logins count. Counts are kept in memory by each server process.
const options: Partial<Options> = {
  windowMs: 15 * 60 * 1000, // 15 minutes
  skipSuccessfulRequests: true,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (req, res) =>
    res
      .status(429)
      .json(ErrorResponse("Too many failed logins! Please try again later.")),
};

const loginLimiter = [
  // stops one address from trying many accounts
  rateLimit({ ...options, identifier: "ip", limit: 100 }),
  // stops one address from guessing one account's password, without locking
  // the account for everyone else
  rateLimit({
    ...options,
    identifier: "account",
    limit: 10,
    keyGenerator: (req) =>
      `${ipKeyGenerator(req.ip)}:${String(req.body.email).trim().toLowerCase()}`,
  }),
];

export { loginLimiter };
