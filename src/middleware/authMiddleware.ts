import { NextFunction, Response } from "express";
import { CustomRequest } from "../utils/types";
import { ErrorResponse } from "../utils/helper";
import { verifyToken } from "../utils/token";

const AUTH_ERROR_CODE = 444; // tells the client to log in again

function authMiddleware(req: CustomRequest, res: Response, next: NextFunction) {
  if (!req.headers.authorization)
    return res
      .status(401)
      .json(ErrorResponse("Missing Authorization header!", AUTH_ERROR_CODE));

  let accessToken = req.headers.authorization.split(" ")[1];
  if (!accessToken)
    return res
      .status(401)
      .json(ErrorResponse("Missing Auth token!", AUTH_ERROR_CODE));

  try {
    req.encodedToken = verifyToken(accessToken);
  } catch (error) {
    return res
      .status(401)
      .json(
        ErrorResponse("Login expired! Please log in again.", AUTH_ERROR_CODE)
      );
  }
  next();
}
export { authMiddleware };
