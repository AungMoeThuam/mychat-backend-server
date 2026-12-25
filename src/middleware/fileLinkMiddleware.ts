import { NextFunction, Request, Response } from "express";
import { isValidFileLink } from "../utils/fileLink";
import { ErrorResponse } from "../utils/helper";

// Serves a chat file only through a signed link that has not expired
function fileLinkMiddleware(req: Request, res: Response, next: NextFunction) {
  let fileName: string;
  try {
    fileName = decodeURIComponent(req.path.slice(1));
  } catch (error) {
    return res.status(400).json(ErrorResponse("invalid file name!"));
  }

  const { expires, signature } = req.query;
  if (!isValidFileLink(fileName, expires, signature))
    return res.status(403).json(ErrorResponse("file link is invalid or expired!"));

  next();
}

export { fileLinkMiddleware };
